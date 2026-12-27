import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { analyze, learnedTemperature, learnedWeights } from "../src/lib/money/engine";
import type { Snapshot } from "../src/lib/money/types";
import { mergeEvents, validateFreshSnapshot } from "../src/lib/money/snapshot";
import { emptyLedger, sealUpcoming, settleLedger, type Ledger } from "../src/lib/money/prediction-ledger";
const file="data/snapshot.json";
const ledgerFile="data/prediction-ledger.json";
function readLedger(): Ledger {
  if (!existsSync(ledgerFile)) return emptyLedger();
  const parsed = JSON.parse(readFileSync(ledgerFile,"utf8")) as Ledger;
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.entries)) throw new Error("Registre de prédictions invalide : arrêt avant écriture.");
  return parsed;
}
function writeAtomic(path: string, content: string) {
  const temporary = path + ".tmp";
  writeFileSync(temporary, content);
  renameSync(temporary, path);
}
const previous=JSON.parse(readFileSync(file,"utf8")) as Snapshot;
const python=process.env.PYTHON || (process.platform==="win32" ? "python" : "python3");
const raw=execFileSync(python,["scripts/collect.py"],{encoding:"utf8",maxBuffer:40*1024*1024,timeout:360000});
const fresh=JSON.parse(raw) as Snapshot;
validateFreshSnapshot(fresh);
if(!fresh.events.length) throw new Error("Collecte vide, instantané précédent conservé.");
const all=mergeEvents(previous.events,fresh.events);
const saved=new Map(previous.forecasts.map(p=>[p.eventId,p]));
const tipMap=new Map<string,NonNullable<Snapshot["externalTips"]>[number]>();
for(const tip of [...(previous.externalTips??[]),...(fresh.externalTips??[])])
  tipMap.set([tip.eventId,tip.source,tip.market,tip.selection].join("|"),tip);
const externalTips=[...tipMap.values()];
const publicSourceMap=new Map<string,NonNullable<Snapshot["publicSourceData"]>[number]>();
for(const row of [...(previous.publicSourceData??[]),...(fresh.publicSourceData??[])])
  publicSourceMap.set(row.id,row);
const now=new Date();
for(const event of all) {
  const date=Date.parse(event.startsAt);
  if(event.status==="scheduled" && date>now.getTime() && date<now.getTime()+14*86400000) {
    const votes=externalTips.filter(t=>t.eventId===event.id && t.market==="result")
      .map(t=>({source:t.source,selection:t.selection,weight:t.weight}));
    const forecasts=[...saved.values()];
    const weights=learnedWeights(all,forecasts,event.sport,now);
    const calibration=learnedTemperature(all,forecasts,event.sport,now);
    saved.set(event.id,analyze(event,all,votes,now,weights,calibration));
  }
}
const keep=new Set(saved.keys());
const events=all.filter(e=>keep.has(e.id) || Date.parse(e.startsAt)>now.getTime()-3*366*86400000);
const retainedTips=externalTips.filter(t=>events.some(e=>e.id===t.eventId));
const retainedEventIds=new Set(events.map(e=>e.id));
const publicSourceData=[...publicSourceMap.values()]
  // Remove historical author profiles previously misclassified as OddScore players.
  .filter(row=>!(row.sourceId==="oddscore" && row.category==="player"))
  .filter(row=>!row.eventId || retainedEventIds.has(row.eventId))
  .sort((a,b)=>Date.parse(b.capturedAt)-Date.parse(a.capturedAt))
  .slice(0,20000);
const oddsMap=new Map<string,NonNullable<Snapshot["bookmakerOdds"]>[number]>();
for(const odd of [...(previous.bookmakerOdds??[]),...(fresh.bookmakerOdds??[])]) oddsMap.set(odd.id,odd);
const oddsCutoff=now.getTime()-365*86400000;
const bookmakerOdds=[...oddsMap.values()].filter(odd=>Date.parse(odd.updatedAt)>=oddsCutoff).slice(-250000);
const output=JSON.stringify({...fresh,events,forecasts:[...saved.values()],externalTips:retainedTips,publicSourceData,bookmakerOdds})+"\n";
// Immutable prediction ledger: seal forecasts as kickoff approaches and settle
// entries once the event is explicitly finished. Existing entries are never rewritten.
const ledgerBefore = readLedger();
const sealed = sealUpcoming(ledgerBefore, events, [...saved.values()], now, { sealWindowHours: 12 });
const settled = settleLedger(sealed.ledger, events, now);
const ledgerAfter = settled.ledger;
const ledgerChanged = sealed.added > 0 || settled.newlySettled > 0 || settled.voided > 0;
if (ledgerChanged) writeAtomic(ledgerFile, JSON.stringify(ledgerAfter) + "\n");
writeAtomic(file, output);
console.log("Collecte terminée :",events.length,"événements,",saved.size,"prévisions,",retainedTips.length,"pronostics externes,",bookmakerOdds.length,"cotes bookmaker historisées.");
console.log("Registre immuable :",ledgerAfter.entries.length,"entrées,",sealed.added,"nouvellement scellées,",settled.settled,"réglées,",settled.voided,"annulées.");
