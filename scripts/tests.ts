import assert from "node:assert/strict";
import { analyze, combinations, learnedWeights, settle } from "../src/lib/money/engine";
import type { MoneyEvent, Pick, Prediction } from "../src/lib/money/types";
import { parseCsv } from "../src/lib/money/csv";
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
const prediction=analyze(event,[...history,event],[],now);
assert.equal(prediction.eventId,event.id);
assert(prediction.picks.length>=3,"Football should retain the main pick and the verified goal markets.");
assert.equal(prediction.picks[0].market,"result");
assert(prediction.confidence>=0&&prediction.confidence<=100);
assert(["low","medium","good"].includes(prediction.dataQuality??""));
assert(Array.isArray(prediction.warnings));
assert(Math.abs(prediction.outcomes!.reduce((sum,x)=>sum+x.probability,0)-1)<1e-8,"1X2 probabilities must sum to 100%.");
const noHistory=analyze({...event,id:"no-history",home:"Unknown A",away:"Unknown B"},[],[],now);
assert(noHistory.confidence<=35,"Low-data predictions must have capped confidence.");
assert(noHistory.picks[0].probability<=0.6,"Low-data outcome probabilities must be shrunk toward neutral.");
assert(!noHistory.picks.some(p=>p.market==="double"),"A neutral 1X2 distribution must not publish a 66.7% double-chance pick as useful information.");
const externalConflict=analyze({...event,id:"external-conflict"},[],[{source:"single-external-feed",selection:"away",weight:1}],now);
assert.equal(externalConflict.picks[0].selection,"home","A single opposing external feed must not overturn the internal model consensus.");
assert(externalConflict.votes.filter(v=>v.source==="Poisson"||v.source==="Elo").every(v=>v.selection==="home"),"The internal model votes should remain explicit.");
assert(externalConflict.warnings?.some(w=>w.includes("contredisent le consensus")),"External disagreement must be made visible.");
for(const pick of prediction.picks) assert(pick.probability>=0&&pick.probability<=1);
const later=football("later","A","B","2030-01-01",[0,99]);
assert.deepEqual(analyze(event,[...history,event],[],now).picks,analyze(event,[...history,event,later],[],now).picks,"Future results must not influence earlier forecasts.");
assert.equal(settle(football("done","A","B","2024-03-01",[2,1]),prediction.picks[0]),prediction.picks[0].selection==="home"?"win":"loss");
assert.equal(settle(football("unknown","A","B","2024-03-01"),prediction.picks[0]),"pending");
assert.equal(settle({...event,status:"postponed"},prediction.picks[0]),"void");
const nba={...event,id:"nba",sport:"basketball" as const,competition:"nba",competitionName:"NBA",home:"H",away:"V"};
const nbap=analyze(nba,[],[],now);
assert.equal(nbap.picks.length,1,"Basketball exposes only the winner market until a match-specific total/handicap line is verified.");
assert(nbap.picks.every(x=>x.probability>=0&&x.probability<=1));
// Tennis uses a neutral-court Elo prior and exposes only the match-winner market
// until a verified, sport-specific set/game market settlement is available.
const tennis={...event,id:"tennis",sport:"tennis" as const,competition:"atp",competitionName:"ATP",home:"Player A",away:"Player B"};
const tennisForecast=analyze(tennis,[],[],now);
assert.equal(tennisForecast.picks.length,1,"Tennis must not inherit football totals or team handicaps.");
assert.equal(tennisForecast.picks[0].market,"result");
assert(tennisForecast.picks[0].probability>=0.45&&tennisForecast.picks[0].probability<=0.55,"With no tennis history, the winner probability must remain near neutral.");
assert(tennisForecast.confidence<=35,"No-history tennis confidence must remain low.");
const hockey={...event,id:"hockey",sport:"hockey" as const,competition:"nhl",competitionName:"NHL",home:"H",away:"V"};
const hockeyp=analyze(hockey,[],[],now);
assert.equal(hockeyp.picks.length,1,"Hockey exposes only the winner market without a verified match line.");
assert(hockeyp.picks.every(x=>x.probability>=0&&x.probability<=1));
const afl={...event,id:"afl",sport:"australian-football" as const,competition:"afl-1",competitionName:"AFL",home:"H",away:"V"};
const aflp=analyze(afl,[],[],now);
assert.equal(aflp.picks.length,1,"AFL exposes only the winner market without a verified match line.");
assert(aflp.picks.every(x=>x.probability>=0&&x.probability<=1));
const rugby={...event,id:"rugby",sport:"rugby" as const,competition:"rugby-4",competitionName:"Rugby",home:"H",away:"V"};
const rugbyp=analyze(rugby,[],[],now);
assert.equal(rugbyp.picks.length,1,"Rugby exposes only the winner market without a verified match line.");
assert.equal(rugbyp.picks[0].market,"result");
assert(rugbyp.picks.every(x=>x.probability>=0&&x.probability<=1));
const guardedSports=["basketball","baseball","hockey","american-football","australian-football","rugby","volleyball","table-tennis","handball","mma"] as const;
for(const sport of guardedSports) {
  const fixture={...event,id:`guard-${sport}`,sport,competition:`league-${sport}`,competitionName:sport,home:"Home",away:"Away"};
  const forecast=analyze(fixture,[],[],now);
  assert.deepEqual(forecast.picks.map(p=>p.market),["result"],`${sport} must not publish generic totals or handicaps without verified event-specific lines.`);
  assert(forecast.warnings?.some(w=>w.includes("ligne de total ou de handicap")), `${sport} should explain why unsupported markets are hidden.`);
}
assert.equal(settle({...rugby,status:"finished",score:[24,24]},rugbyp.picks[0]),rugbyp.picks[0].selection==="draw"?"win":"loss");
const drawEvent={...rugby,home:"Club",away:"Visiteur"};
const drawHistory=Array.from({length:24},(_,i)=>({...drawEvent,id:`rugby-draw-${i}`,home:i%2?"Visiteur":"Club",away:i%2?"Club":"Visiteur",startsAt:`2023-${String(Math.floor(i/20)+1).padStart(2,"0")}-${String(i%20+1).padStart(2,"0")}T15:00:00Z`,status:"finished" as const,score:[20,20] as [number,number]}));
const drawForecast=analyze(drawEvent,[...drawHistory,drawEvent],[],now);
assert.equal(drawForecast.picks[0].selection,"draw","Rugby history with frequent draws should retain a draw prediction.");
const mma={...event,id:"mma",sport:"mma" as const,competition:"mma-lightweight",competitionName:"Lightweight",home:"Fighter A",away:"Fighter B"};
const mmaForecast=analyze(mma,[],[],now);
assert.equal(mmaForecast.picks.length,1,"MMA exposes only the winner market.");
assert(mmaForecast.confidence<=35,"No-history MMA confidence must remain low.");
const items=[event,{...event,id:"second",home:"C",away:"D"},{...event,id:"third",home:"E",away:"F"}].map((e,i)=>({
  event:e,prediction:{...prediction,eventId:e.id,picks:[{...prediction.picks[0],probability:.8-i*.1}]} as Prediction
}));
const combos=combinations([...items,items[0]]);
assert.equal(combos.length,2);
assert(combos.every(c=>new Set(c.map(x=>x.event.id)).size===c.length),"A combination cannot repeat an event.");
assert.deepEqual(learnedWeights(history,[prediction],"football",now),{},"Unsettled forecasts cannot update source weights.");
const csv=parseCsv("sport,competition,home,away,startsAt,status,homeScore,awayScore\nfootball,Premier League,Arsenal FC,Leeds United FC,2027-01-10T15:00:00Z,scheduled,,");
assert.equal(csv.length,1);assert.equal(csv[0].competition,"epl");assert(csv[0].sources.includes("csv-import"));
assert.throws(()=>parseCsv("sport,home\nfootball,Arsenal"),/manquantes/);
// Handicap settlement must respect the sign of the selected side's handicap.
const basketball={...event,id:"basketball-settle",sport:"basketball" as const,competition:"nba",competitionName:"NBA",home:"Home",away:"Away"};
const homeMinus:Pick={market:"handicap",selection:"home",label:"Home -5.5",probability:.6};
const awayPlus:Pick={market:"handicap",selection:"away",label:"Away +5.5",probability:.6};
assert.equal(settle({...basketball,status:"finished",score:[106,100]},homeMinus),"win","Home -5.5 should win when home leads by six.");
assert.equal(settle({...basketball,status:"finished",score:[106,100]},awayPlus),"loss","Away +5.5 should lose when home leads by six.");
assert.equal(settle({...basketball,status:"finished",score:[100,106]},homeMinus),"loss","Home -5.5 should lose when away wins.");
assert.equal(settle({...basketball,status:"finished",score:[100,106]},awayPlus),"win","Away +5.5 should win when away wins.");
assert.equal(settle({...basketball,status:"finished",score:[104,100]},awayPlus),"win","Away +5.5 should cover when home wins by fewer than 5.5.");
console.log("MONEY engine tests passed.");
