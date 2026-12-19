import { readFileSync,writeFileSync } from "node:fs";
import { analyze,learnedWeights } from "../src/lib/money/engine";
import { parseCsv } from "../src/lib/money/csv";
import type { Snapshot } from "../src/lib/money/types";
const fileArg=process.argv.find((_,i)=>process.argv[i-1]==="--file");
if(!fileArg){console.error("Usage : npm run import:csv -- --file rencontres.csv");process.exit(2);}
const imported=parseCsv(readFileSync(fileArg,"utf8"));
if(!imported.length) throw new Error("Aucune rencontre valide.");
const current=JSON.parse(readFileSync("data/snapshot.json","utf8")) as Snapshot;
const events=new Map(current.events.map(e=>[e.id,e]));
for(const event of imported) {
  const old=events.get(event.id);
  if(old) event.sources=[...new Set([...old.sources,...event.sources])];
  events.set(event.id,event);
}
const all=[...events.values()], forecasts=new Map(current.forecasts.map(p=>[p.eventId,p])),now=new Date();
for(const event of imported) if(event.status==="scheduled"&&Date.parse(event.startsAt)>now.getTime())
  forecasts.set(event.id,analyze(event,all,[],now,learnedWeights(all,[...forecasts.values()],event.sport,now)));
const providers=current.providers.filter(p=>p.id!=="manual-csv");
providers.push({id:"manual-csv",name:"Import CSV",url:"/sources",state:"ok",count:imported.length,
  checkedAt:now.toISOString(),detail:"Événements ajoutés manuellement. Vérifiez les dates et les sources dans le fichier."});
writeFileSync("data/snapshot.json",JSON.stringify({...current,updatedAt:now.toISOString(),events:all,forecasts:[...forecasts.values()],providers})+"\n");
console.log(imported.length,"rencontre(s) importée(s),",forecasts.size,"pronostic(s) conservé(s).");
