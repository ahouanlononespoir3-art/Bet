import assert from "node:assert/strict";
import { analyze, combinations, inspectNeuralNetwork, learnedTemperature, learnedWeights, settle } from "../src/lib/money/engine";
import type { MoneyEvent, Pick, Prediction } from "../src/lib/money/types";
import { parseCsv } from "../src/lib/money/csv";
import { mergeEvents, validateFreshSnapshot } from "../src/lib/money/snapshot";
import { isAllowedPushEndpoint, isAllowedReminderMinutes, isValidPushKey } from "../src/lib/money/web-push";
import {
  buildEntry, detectDegradation, emptyLedger, ledgerMetrics, ledgerSummary, marketReport,
  modelReport, sealUpcoming, settleLedger, sportReport, type Ledger, type LedgerEntry,
} from "../src/lib/money/prediction-ledger";
const football=(id:string,home:string,away:string,date:string,score?:[number,number]):MoneyEvent=>({
  id,sport:"football",competition:"test",competitionName:"Test",home,away,startsAt:date+"T15:00:00Z",timeKnown:true,
  status:score?"finished":"scheduled",sources:["test"],...(score?{score}:{})
});
const history=[
 football("1","A","C","2024-01-01",[2,0]),football("2","B","A","2024-01-08",[1,1]),
 football("3","A","B","2024-01-15",[2,1]),football("4","C","B","2024-01-20",[0,1]),
 football("5","B","C","2024-01-25",[2,2]),football("6","C","A","2024-02-01",[1,2]),
 football("7","A","C","2024-02-08",[3,0]),football("8","B","A","2024-02-15",[0,1])
];
const event=football("future","A","B","2024-03-01");
const now=new Date("2024-02-20T12:00:00Z");
assert(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/test"));
assert(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/test"));
assert(!isAllowedPushEndpoint("http://fcm.googleapis.com/fcm/send/test"));
assert(!isAllowedPushEndpoint("https://127.0.0.1/internal"));
assert(isValidPushKey("A".repeat(40),40));
assert(!isValidPushKey("invalid key",16));
assert(isAllowedReminderMinutes(10));
assert(!isAllowedReminderMinutes(7));
const prediction=analyze(event,[...history,event],[],now);
assert.equal(prediction.eventId,event.id);
const preTrainingPrediction=analyze(event,[...history,event],[],now);
assert(!preTrainingPrediction.votes.some(v=>v.source==="Neural challenger"),"A model trained after kickoff must never influence that historical match.");
const historicalNoNeural=analyze(event,[...history,event],[],now,{}, {temperature:1,observations:0}, {disableNeural:true});
assert(!historicalNoNeural.votes.some(v=>v.source==="Neural challenger"),"Historical backtests must be able to exclude models trained on later data.");
const neuralInspection=inspectNeuralNetwork(event,[...history,event],now);
assert.equal(neuralInspection.status,"waiting","A model trained after kickoff must not expose historical neural activations.");
assert(prediction.picks.length>=3,"Football should retain the main pick and the verified goal markets.");
assert(prediction.picks.every(p=>p.probability>0.46),"Every published pick must be strictly above 46%.");
assert(prediction.confidence>=0&&prediction.confidence<=100);
assert(["low","medium","good"].includes(prediction.dataQuality??""));
assert(Array.isArray(prediction.warnings));
assert(Math.abs(prediction.outcomes!.reduce((sum,x)=>sum+x.probability,0)-1)<1e-8,"1X2 probabilities must sum to 100%.");
const noHistory=analyze({...event,id:"no-history",home:"Unknown A",away:"Unknown B"},[],[],now);
assert(noHistory.confidence<=35,"Low-data predictions must have capped confidence.");
assert((noHistory.outcomes??[]).every(p=>p.probability<=0.6),"Low-data outcome probabilities must be shrunk toward neutral.");
const externalConflict=analyze({...event,id:"external-conflict"},[],[{source:"single-external-feed",selection:"away",weight:1}],now);
assert.equal(externalConflict.outcomes?.[0]?.selection,"home","A single opposing external feed must not overturn the internal model consensus.");
assert(externalConflict.votes.filter(v=>v.source==="Poisson"||v.source==="Elo").every(v=>v.selection==="home"),"The internal model votes should remain explicit.");
assert(externalConflict.warnings?.some(w=>w.includes("contredisent le consensus")),"External disagreement must be made visible.");
for(const pick of prediction.picks) assert(pick.probability>=0&&pick.probability<=1);
const later=football("later","A","B","2030-01-01",[0,99]);
assert.deepEqual(analyze(event,[...history,event],[],now).picks,analyze(event,[...history,event,later],[],now).picks,"Future results must not influence earlier forecasts.");
const homeWinPick:Pick={market:"result",selection:"home",label:"Home",probability:.6};
assert.equal(settle(football("done","A","B","2024-03-01",[2,1]),homeWinPick),"win","A home result pick must settle as won when the home team wins.");
assert.equal(settle(football("unknown","A","B","2024-03-01"),prediction.picks[0]),"pending");
assert.equal(settle({...event,status:"postponed"},prediction.picks[0]),"void");
const basketballEvent={...event,sport:"basketball" as const,home:"Home Hoops",away:"Away Hoops",score:[102,100] as [number,number],status:"finished" as const};
assert.equal(settle(basketballEvent,{market:"handicap",selection:"away",label:"5,5 · Away Hoops +5,5",probability:.7}),"win","Basketball handicap must settle using the actual published +5.5 line.");
assert.equal(settle(basketballEvent,{market:"handicap",selection:"home",label:"Home Hoops −3,5 points",probability:.7}),"loss","A home -3.5 handicap must not be settled with a generic basketball line.");
assert.equal(settle({...basketballEvent,score:[105,100]},{market:"handicap",selection:"home",label:"Home Hoops −5 points",probability:.7}),"pending","A whole-point handicap push must not be mislabeled as a loss.");
assert.equal(settle(basketballEvent,{market:"handicap",selection:"away",label:"Away Hoops handicap",probability:.7}),"pending","A handicap without a verifiable line must remain pending.");
assert.equal(settle({...basketballEvent,score:[110,100]},{market:"total",selection:"over",label:"Plus de 205,5 points",probability:.7}),"win","Totals must settle against the line printed in the market label.");
assert.equal(settle({...basketballEvent,score:[100,100]},{market:"total",selection:"under",label:"Moins de 200 points",probability:.7}),"pending","A total-line push must remain pending until explicit settlement rules are known.");

const nba={...event,id:"nba",sport:"basketball" as const,competition:"nba",competitionName:"NBA",home:"H",away:"V"};
const nbap=analyze(nba,[],[],now);
assert(nbap.picks.length>=1,"Basketball must expose at least one qualifying winner outcome.");
assert(nbap.picks.every(p=>p.market==="result"&&p.probability>0.46),"Basketball must expose only qualifying winner outcomes until a match-specific total/handicap line is verified.");
assert(nbap.picks.every(x=>x.probability>=0&&x.probability<=1));
// Tennis uses a neutral-court Elo prior and exposes only the match-winner market
// until a verified, sport-specific set/game market settlement is available.
const tennis={...event,id:"tennis",sport:"tennis" as const,competition:"atp",competitionName:"ATP",home:"Player A",away:"Player B"};
const tennisForecast=analyze(tennis,[],[],now);
assert(tennisForecast.picks.every(p=>p.market==="result"),"Tennis must expose only qualifying match-winner outcomes, not football totals or team handicaps.");
assert.equal(tennisForecast.picks[0].market,"result");
assert(tennisForecast.picks[0].probability>=0.45&&tennisForecast.picks[0].probability<=0.55,"With no tennis history, the winner probability must remain near neutral.");
assert(tennisForecast.confidence<=35,"No-history tennis confidence must remain low.");
const hockey={...event,id:"hockey",sport:"hockey" as const,competition:"nhl",competitionName:"NHL",home:"H",away:"V"};
const hockeyp=analyze(hockey,[],[],now);
assert(hockeyp.picks.every(p=>p.market==="result"),"Hockey exposes only qualifying winner outcomes without a verified match line.");
assert(hockeyp.picks.every(x=>x.probability>=0&&x.probability<=1));
assert(hockeyp.confidence>=0&&hockeyp.confidence<=100,"A sport with no qualifying pick must still return a valid confidence score.");
const afl={...event,id:"afl",sport:"australian-football" as const,competition:"afl-1",competitionName:"AFL",home:"H",away:"V"};
const aflp=analyze(afl,[],[],now);
assert(aflp.picks.every(p=>p.market==="result"),"AFL exposes only qualifying winner outcomes without a verified match line.");
assert(aflp.picks.every(x=>x.probability>=0&&x.probability<=1));
const rugby={...event,id:"rugby",sport:"rugby" as const,competition:"rugby-4",competitionName:"Rugby",home:"H",away:"V"};
const rugbyp=analyze(rugby,[],[],now);
assert(rugbyp.picks.every(p=>p.market==="result"),"Rugby exposes only qualifying winner outcomes without a verified match line.");
assert(rugbyp.picks.every(p=>p.market==="result"),"Rugby may expose no pick when every outcome is at or below 46%.");
assert(rugbyp.picks.every(x=>x.probability>=0&&x.probability<=1));
const rugbyDrawPick:Pick={market:"result",selection:"draw",label:"Match nul",probability:.6};
const guardedSports=["basketball","baseball","hockey","american-football","australian-football","rugby","volleyball","table-tennis","handball","mma"] as const;
for(const sport of guardedSports) {
  const fixture={...event,id:`guard-${sport}`,sport,competition:`league-${sport}`,competitionName:sport,home:"Home",away:"Away"};
  const forecast=analyze(fixture,[],[],now);
  assert(forecast.picks.every(p=>p.market==="result"),`${sport} must not publish generic totals or handicaps without verified event-specific lines.`);
  assert(forecast.warnings?.some(w=>w.includes("ligne de total ou de handicap")), `${sport} should explain why unsupported markets are hidden.`);
}
assert.equal(settle({...rugby,status:"finished",score:[24,24]},rugbyDrawPick),"win","A rugby draw pick must settle as won when the match ends level.");
const drawEvent={...rugby,home:"Club",away:"Visiteur"};
const drawHistory=Array.from({length:24},(_,i)=>({...drawEvent,id:`rugby-draw-${i}`,home:i%2?"Visiteur":"Club",away:i%2?"Club":"Visiteur",startsAt:`2023-${String(Math.floor(i/20)+1).padStart(2,"0")}-${String(i%20+1).padStart(2,"0")}T15:00:00Z`,status:"finished" as const,score:[20,20] as [number,number]}));
const drawForecast=analyze(drawEvent,[...drawHistory,drawEvent],[],now);
assert.equal(drawForecast.picks[0].selection,"draw","Rugby history with frequent draws should retain a draw prediction.");
const mma={...event,id:"mma",sport:"mma" as const,competition:"mma-lightweight",competitionName:"Lightweight",home:"Fighter A",away:"Fighter B"};
const mmaForecast=analyze(mma,[],[],now);
assert(mmaForecast.picks.every(p=>p.market==="result"),"MMA exposes only qualifying winner outcomes.");
assert(mmaForecast.confidence<=35,"No-history MMA confidence must remain low.");
const items=[event,{...event,id:"second",home:"C",away:"D"},{...event,id:"third",home:"E",away:"F"}].map((e,i)=>({
  event:e,prediction:{...prediction,eventId:e.id,picks:[{...prediction.picks[0],probability:.8-i*.1}]} as Prediction
}));
const combos=combinations([...items,items[0]]);
assert.equal(combos.length,2);
assert(combos.every(c=>new Set(c.map(x=>x.event.id)).size===c.length),"A combination cannot repeat an event.");

assert.deepEqual(learnedWeights(history,[prediction],"football",now),{},"Unsettled forecasts cannot update source weights.");
for (const [sport,expectedForm,expectedElo] of [["basketball",.6,.4],["tennis",.25,.75]] as const) {
  const modelEvents=Array.from({length:20},(_,i)=>{
    const date=new Date(Date.UTC(2024,0,1+i)).toISOString().slice(0,10);
    return {...football(`weights-${sport}-${i}`,"A","B",date,i%2===0?[2,0]:[0,2]),sport,competition:`weights-${sport}`};
  });
  const modelForecasts:Prediction[]=modelEvents.map((e,i)=>({
    eventId:e.id,generatedAt:new Date(Date.parse(e.startsAt)-3600000).toISOString(),
    picks:[{market:"result",selection:"home",label:"A",probability:.5}],
    outcomes:[{selection:"home",label:"A",probability:.5},{selection:"away",label:"B",probability:.5}],
    confidence:50,sample:10,agreement:null,
    votes:[{source:"Forme",selection:"home",weight:expectedForm},{source:"Elo",selection:"away",weight:expectedElo}],
    explanation:"test"
  }));
  const learned=learnedWeights(modelEvents,modelForecasts,sport,new Date("2025-01-01T00:00:00Z"));
  assert(Math.abs(learned.Forme-expectedForm)<1e-9,`${sport} must learn using its configured form prior.`);
  assert(Math.abs(learned.Elo-expectedElo)<1e-9,`${sport} must learn using its configured Elo prior.`);
}
const calibrationEvents=Array.from({length:90},(_,i)=>{
  const date=new Date(Date.UTC(2024,0,1+i)).toISOString().slice(0,10);
  const score:[number,number]=i%3===0?[2,0]:i%3===1?[1,1]:[0,2];
  return football("calibration-"+i,"A","B",date,score);
});
const calibrationForecasts:Prediction[]=calibrationEvents.map(e=>({
  eventId:e.id,generatedAt:new Date(Date.parse(e.startsAt)-3600000).toISOString(),
  picks:[{market:"result",selection:"home",label:"A",probability:.7}],
  outcomes:[{selection:"home",label:"A",probability:.7},{selection:"draw",label:"Match nul",probability:.15},{selection:"away",label:"B",probability:.15}],
  confidence:50,sample:10,agreement:null,votes:[],explanation:"test"
}));
const learnedCalibration=learnedTemperature(calibrationEvents,calibrationForecasts,"football",new Date("2025-01-01T00:00:00Z"));
assert.equal(learnedCalibration.observations,90,"Only forecasts published before settled matches should train calibration.");
assert.equal(learnedTemperature(calibrationEvents,calibrationForecasts,"football",new Date(Date.parse(calibrationEvents[60].startsAt))).observations,60,
  "A rolling backtest must not train on matches that start after its target kickoff.");
assert(learnedCalibration.temperature>1,"Overconfident historical probabilities should be softened.");
const leakedForecasts=calibrationForecasts.map(forecast=>({...forecast,generatedAt:"2025-01-02T00:00:00Z"}));
assert.equal(learnedTemperature(calibrationEvents,leakedForecasts,"football",new Date("2025-01-03T00:00:00Z")).observations,0,
  "Forecasts generated after kickoff must never train calibration.");
const csv=parseCsv("sport,competition,home,away,startsAt,status,homeScore,awayScore\nfootball,Premier League,Arsenal FC,Leeds United FC,2027-01-10T15:00:00Z,scheduled,,");
assert.equal(csv.length,1);assert.equal(csv[0].competition,"epl");assert(csv[0].sources.includes("csv-import"));
assert.throws(()=>parseCsv("sport,home\nfootball,Arsenal"),/manquantes/);
const priorFinal={...history[0],homeLogo:"https://example.test/home.png"};
const partialRefresh={...history[0],status:"scheduled" as const,score:undefined,timeKnown:false,sources:["new-provider"]};
const mergedSnapshot=mergeEvents([priorFinal],[partialRefresh])[0];
assert.equal(mergedSnapshot.status,"finished","An incomplete refresh must not erase a verified final result.");
assert.deepEqual(mergedSnapshot.score,[2,0]);
assert.equal(mergedSnapshot.timeKnown,true,"A refresh without a precise kickoff must preserve the known kickoff.");
assert.equal(mergedSnapshot.homeLogo,"https://example.test/home.png","A refresh must preserve existing team logos.");
assert.deepEqual(mergedSnapshot.sources,["test","new-provider"]);
assert.throws(()=>validateFreshSnapshot({events:[{id:"bad",status:"finished"}],providers:[{}]}),/mal formée/);
assert.throws(()=>validateFreshSnapshot({events:[],providers:[]}),/incomplet/);
// Handicap settlement must respect the sign of the selected side's handicap.
const basketball={...event,id:"basketball-settle",sport:"basketball" as const,competition:"nba",competitionName:"NBA",home:"Home",away:"Away"};
const homeMinus:Pick={market:"handicap",selection:"home",label:"Home -5.5",probability:.6};
const awayPlus:Pick={market:"handicap",selection:"away",label:"Away +5.5",probability:.6};
assert.equal(settle({...basketball,status:"finished",score:[106,100]},homeMinus),"win","Home -5.5 should win when home leads by six.");
assert.equal(settle({...basketball,status:"finished",score:[106,100]},awayPlus),"loss","Away +5.5 should lose when home leads by six.");
assert.equal(settle({...basketball,status:"finished",score:[100,106]},homeMinus),"loss","Home -5.5 should lose when away wins.");
assert.equal(settle({...basketball,status:"finished",score:[100,106]},awayPlus),"win","Away +5.5 should win when away wins.");
assert.equal(settle({...basketball,status:"finished",score:[104,100]},awayPlus),"win","Away +5.5 should cover when home wins by fewer than 5.5.");
// ---- Immutable prediction ledger ----
{
  const now = new Date("2026-03-01T10:00:00Z");
  const kickoffSoon = new Date("2026-03-01T18:00:00Z");   // within 12h seal window
  const kickoffLater = new Date("2026-03-05T18:00:00Z");  // outside seal window
  const kickoffPast = new Date("2026-03-01T08:00:00Z");
  const evSoon: MoneyEvent = {...football("ledger-soon","A","B","2026-03-01"), startsAt: kickoffSoon.toISOString(), status:"scheduled"};
  const evLater: MoneyEvent = {...football("ledger-later","C","D","2026-03-05"), startsAt: kickoffLater.toISOString(), status:"scheduled"};
  const evPast: MoneyEvent = {...football("ledger-past","E","F","2026-03-01"), startsAt: kickoffPast.toISOString(), status:"scheduled"};
  const evFinished: MoneyEvent = {...football("ledger-done","G","H","2026-03-01",[2,0]), startsAt: kickoffPast.toISOString()};
  const pSoon = analyze(evSoon, [...history, evSoon], [], new Date("2026-03-01T09:00:00Z"));
  const pLater = analyze(evLater, [...history, evLater], [], new Date("2026-03-01T09:00:00Z"));
  assert(pSoon.components && pSoon.components.length >= 2, "Prediction must publish raw per-model component distributions.");
  assert.equal(buildEntry(evPast, pSoon, now), null, "A past event must never be sealed.");
  assert.equal(buildEntry(evFinished, pSoon, now), null, "A finished event must never be sealed.");
  assert.equal(buildEntry({...evSoon, status:"postponed"}, pSoon, now), null, "A postponed event must never be sealed.");
  assert.equal(buildEntry(evSoon, {...pSoon, picks: []}, now), null, "A forecast without any pick must not be sealed.");

  const sealed = sealUpcoming(emptyLedger(), [evSoon, evLater, evPast], [pSoon, pLater], now, {sealWindowHours: 12});
  assert.equal(sealed.added, 1, "Only the event inside the seal window may be sealed.");
  assert.equal(sealed.ledger.entries.length, 1);
  const entry = sealed.ledger.entries[0];
  assert.equal(entry.eventId, "ledger-soon");
  assert.equal(entry.status, "sealed");
  assert(entry.outcomes.length >= 2, "Sealed entry must hold the outcome distribution.");
  assert(Math.abs(entry.outcomes.reduce((sum, x) => sum + x.probability, 0) - 1) < 1e-8);
  assert(entry.picks.some(pick => pick.isPrimary), "Exactly one primary pick must be flagged.");
  const primaryCount = entry.picks.filter(pick => pick.isPrimary).length;
  assert.equal(primaryCount, 1, "The ledger must flag exactly one primary pick.");
  assert(entry.sealedAt === now.toISOString());

  // Re-sealing must not modify or duplicate an already sealed entry.
  const pChanged = {...pSoon, outcomes: pSoon.outcomes?.map(o => ({...o, probability: o.probability === 1 ? 1 : 0.5})), confidence: 1, generatedAt: "2026-03-01T17:00:00Z"};
  const resealed = sealUpcoming(sealed.ledger, [evSoon], [pChanged], new Date("2026-03-01T17:30:00Z"), {sealWindowHours: 12});
  assert.equal(resealed.added, 0, "An already sealed entry must never be replaced.");
  assert.deepEqual(resealed.ledger.entries[0], entry, "Sealed prediction content must be byte-for-byte unchanged.");
  assert.equal(resealed.skippedExisting, 1);

  // Settlement: pending while not finished; win/loss/void once final.
  const stillPending = settleLedger(sealed.ledger, [evSoon], now);
  assert.equal(stillPending.newlySettled, 0);
  assert.equal(stillPending.ledger.entries[0].status, "sealed");
  const evFinal: MoneyEvent = {...evSoon, status:"finished", score:[2,0]};
  const done = settleLedger(sealed.ledger, [evFinal], new Date("2026-03-01T20:00:00Z"));
  assert.equal(done.newlySettled, 1);
  const settledEntry = done.ledger.entries[0];
  assert.equal(settledEntry.status, "settled");
  assert.deepEqual(settledEntry.finalScore, [2,0]);
  assert.equal(settledEntry.result, "home");
  assert.deepEqual(settledEntry.outcomes, entry.outcomes, "Settlement must never alter the recorded probabilities.");
  assert.deepEqual(settledEntry.components, entry.components, "Settlement must never alter the recorded model components.");
  assert(settledEntry.picks.every(pick => pick.status === "win" || pick.status === "loss" || pick.status === "void"));
  // Re-settling an already settled entry is a no-op.
  const again = settleLedger(done.ledger, [evFinal], new Date("2026-03-02T20:00:00Z"));
  assert.equal(again.newlySettled, 0);
  assert.deepEqual(again.ledger.entries[0], settledEntry);
  // A result flip in the feed cannot rewrite the settlement.
  const flipped = settleLedger(done.ledger, [{...evFinal, score:[0,5]}], new Date("2026-03-03T20:00:00Z"));
  assert.equal(flipped.ledger.entries[0].result, "home", "A later feed change must not rewrite a settled entry.");
  // Postponed event voids the entry.
  const voided = settleLedger(sealed.ledger, [{...evSoon, status:"postponed"}], new Date("2026-03-01T12:00:00Z"));
  assert.equal(voided.voided, 1);
  assert.equal(voided.ledger.entries[0].status, "void");
  assert(voided.ledger.entries[0].picks.every(pick => pick.status === "void"));

  // Metrics: perfect forecast gives Brier 0 and accuracy 1.
  const perfect: LedgerEntry = {...settledEntry, outcomes:[{selection:"home",probability:1},{selection:"draw",probability:0.000001},{selection:"away",probability:0.000001}], picks:[{market:"result",selection:"home",label:"A",probability:.99,isPrimary:true,status:"win"}], components:[{model:"Perfect",probabilities:{home:1,draw:0.000001,away:0.000001}}]};
  const perfectMetrics = ledgerMetrics([perfect]);
  assert(perfectMetrics.brier !== null && perfectMetrics.brier < 1e-9, "A certain correct forecast must have Brier ~0.");
  assert.equal(perfectMetrics.accuracy, 1);
  const coin: LedgerEntry = {...settledEntry, outcomes:[{selection:"home",probability:1/3},{selection:"draw",probability:1/3},{selection:"away",probability:1/3}], picks:[{market:"result",selection:"home",label:"A",probability:1/3,isPrimary:true,status:"win"}], components:[{model:"Coin",probabilities:{home:1/3,draw:1/3,away:1/3}}]};
  const coinMetrics = ledgerMetrics([coin]);
  assert(Math.abs((coinMetrics.brier ?? 0) - (2/3)) < 1e-9, "Uniform forecast must have Brier 2/3.");
  // On a single settled sample the Laplace-smoothed outcome frequency is [.5,.25,.25] → Brier 0.375.
  assert(Math.abs((coinMetrics.baselineBrier ?? 0) - 0.375) < 1e-9, "Baseline Brier must equal the Laplace-smoothed frequency score.");
  assert.equal(ledgerMetrics([]).brier, null, "No settled entry must give null, not zero.");
  assert.equal(ledgerMetrics([{...settledEntry, status:"void"}]).brier, null);

  // Model report: each component scored separately; lower Brier ranks first.
  const twoModels: LedgerEntry = {...settledEntry, outcomes:[{selection:"home",probability:.6},{selection:"away",probability:.4}],
    components:[{model:"Good",probabilities:{home:.9,away:.1}},{model:"Bad",probabilities:{home:.1,away:.9}}]};
  const models = modelReport([twoModels]);
  assert.equal(models.length, 2);
  assert.equal(models[0].model, "Good", "The better calibrated component must rank first.");
  assert(models[0].brier! < models[1].brier!);
  assert.equal(models[0].positive, true);
  const markets = marketReport([perfect]);
  assert.equal(markets[0].market, "result");
  assert.equal(markets[0].wins, 1);
  assert.equal(markets[0].accuracy, 1);
  const sportsReport = sportReport([perfect]);
  assert.equal(sportsReport[0].sport, "football");

  // Degradation: 60 recent entries clearly worse than the preceding ones must flag.
  const makeEntries = (count: number, startIndex: number, homeProb: number): LedgerEntry[] => Array.from({length: count}, (_, i) => {
    const day = new Date(Date.UTC(2026, 0, 1 + startIndex + i));
    const actual = "away";
    return {...settledEntry, eventId:`deg-${startIndex+i}`, startsAt: day.toISOString(),
      outcomes:[{selection:"home",probability:homeProb},{selection:"draw",probability:(1-homeProb)/2},{selection:"away",probability:(1-homeProb)/2}],
      result: actual as "home"|"draw"|"away", components:[{model:"M",probabilities:{home:homeProb,draw:(1-homeProb)/2,away:(1-homeProb)/2}}]};
  });
  const stableHistory = makeEntries(120, 0, 0.4);
  assert.equal(detectDegradation(stableHistory), null, "Stable performance must not be flagged.");
  const degradedHistory = [...makeEntries(60, 0, 0.9), ...makeEntries(60, 60, 0.95)];
  // Recent window has home=0.95 but actual is always away -> much worse Brier.
  const flagged = detectDegradation(degradedHistory);
  assert(flagged && flagged.detected, "A clearly worse recent window must be flagged as degraded.");
  assert.equal(detectDegradation(makeEntries(40, 0, 0.5)), null, "Too few entries must never be flagged.");
  const summary = ledgerSummary({version:1, entries:[perfect, twoModels]});
  assert.equal(summary.entries, 2);
  assert.equal(summary.settled, 2);
  assert(summary.models.length >= 2);
  assert(summary.markets.length >= 1);
  assert(summary.sports.length >= 1);
  const emptySummary = ledgerSummary(emptyLedger());
  assert.equal(emptySummary.entries, 0);
  assert.equal(emptySummary.metrics.brier, null);
  assert.equal(emptySummary.degradation, null);
}
console.log("MONEY engine tests passed.");
