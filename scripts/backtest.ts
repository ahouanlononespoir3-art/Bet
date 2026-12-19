import { readFileSync,writeFileSync } from "node:fs";
import { analyze,settle } from "../src/lib/money/engine";
import type { Snapshot } from "../src/lib/money/types";
const snapshot=JSON.parse(readFileSync("data/snapshot.json","utf8")) as Snapshot;
const output=snapshot.events.filter(e=>e.sport==="football"&&e.status==="finished"&&e.score).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt));
const rows=output.slice(-1000).flatMap(event=>{
  const at=new Date(Date.parse(event.startsAt)+(event.timeKnown?5:24)*3600000);
  const prediction=analyze(event,snapshot.events,[],at);
  const actual=settle(event,prediction.picks[0]);
  return actual==="win"||actual==="loss"?[{event,prediction,actual}]:[];
});
const wins=rows.filter(r=>r.actual==="win").length, rate=rows.length?wins/rows.length:0;
const homeWins=rows.filter(r=>r.event.score![0]>r.event.score![1]).length,homeRate=rows.length?homeWins/rows.length:0;
const brier=rows.length?rows.reduce((n,r)=>n+(r.prediction.picks[0].probability-(r.actual==="win"?1:0))**2,0)/rows.length:null;
const tiers=[["Faible",0,55],["Moyenne",55,75],["Élevée",75,101]] as const;
const byTier=tiers.map(([label,low,high])=>{const all=rows.filter(r=>r.prediction.confidence>=low&&r.prediction.confidence<high);const hit=all.filter(r=>r.actual==="win").length;return {label,count:all.length,rate:all.length?hit/all.length:null};});
const date=new Date().toISOString().slice(0,10);
const lines=[
"# Performance","","## Évaluation rétrospective","",
"Les historiques publics ne conservent pas les probabilités diffusées à l’époque. Cette mesure est un test chronologique à origine glissante. Elle n’utilise que les résultats connus avant chaque match et évalue le modèle du résultat principal, pas les marchés complémentaires.","",
"| Indicateur | Valeur |","| --- | ---: |",
"| Rencontres terminées examinées | "+rows.length+" |",
"| Succès du premier choix | "+(rows.length?(rate*100).toFixed(1)+" %":"Non calculable")+" |",
"| Réussite du choix domicile seul | "+(rows.length?(homeRate*100).toFixed(1)+" %":"Non calculable")+" |",
"| Brier binaire du choix principal | "+(brier===null?"Non calculable":brier.toFixed(3))+" |",
"| Brier de référence à probabilité constante 50 % | 0,250 |",
"| Période de mesure | Jusqu’au "+date+" |","","## Taux par confiance","","| Niveau | Rencontres | Réussite |","| --- | ---: | ---: |",
...byTier.map(t=>"| "+t.label+" | "+t.count+" | "+(t.rate===null?"—":(t.rate*100).toFixed(1)+" %")+" |"),
"","Ce test rétrospectif peut différer des prévisions réellement publiées. Le niveau de confiance reflète la quantité d’historique et l’accord des modèles. Il ne représente pas une garantie.",""
].join("\n");
writeFileSync("PERFORMANCE.md",lines);
console.log("Bilan chronologique calculé sur",rows.length,"rencontres.");
