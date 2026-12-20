"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import type { MoneyEvent, Prediction } from "@/lib/money/types";
import { percent } from "@/lib/money/types";
type Item={event:MoneyEvent;prediction:Prediction};
function build(items:Item[],legs:number,mode:string){
  const sorted=[...items].sort((a,b)=>a.prediction.picks[0].probability-b.prediction.picks[0].probability);
  const ordered=mode==="prudent"?sorted.reverse():mode==="risque"?sorted:sorted.sort((a,b)=>Math.abs(.65-a.prediction.picks[0].probability)-Math.abs(.65-b.prediction.picks[0].probability));
  const output:Item[][]=[];
  const walk=(start:number,current:Item[])=>{
    if(output.length>=12)return;
    if(current.length===legs){output.push(current);return;}
    for(let i=start;i<ordered.length;i++){walk(i+1,[...current,ordered[i]]);if(output.length>=12)return;}
  };
  walk(0,[]);
  return output.sort((a,b)=>b.reduce((p,x)=>p*x.prediction.picks[0].probability,1)-a.reduce((p,x)=>p*x.prediction.picks[0].probability,1));
}
export function CombinationLab({items}:{items:Item[]}){
  const [legs,setLegs]=useState("2"),[mode,setMode]=useState("prudent");
  const combos=useMemo(()=>build(items,Number(legs),mode),[items,legs,mode]);
  return <div className="stack">
    <div className="panel">
      <h2>Simulateur de combinés</h2>
      <p className="muted" style={{margin:"7px 0 14px"}}>Composez des sélections de rencontres distinctes. MONEY estime la probabilité indicative en multipliant les probabilités individuelles, sous une hypothèse d’indépendance.</p>
      <div className="filters">
        <label>Nombre de matchs <select value={legs} onChange={e=>setLegs(e.target.value)}><option value="2">2 matchs</option><option value="3">3 matchs</option><option value="4">4 matchs</option></select></label>
        <label>Profil <select value={mode} onChange={e=>setMode(e.target.value)}><option value="prudent">Prudent · probabilités élevées</option><option value="equilibre">Équilibré · autour de 65 %</option><option value="risque">Risque élevé · plus spéculatif</option></select></label>
      </div>
      <p className="muted">{items.length} rencontres disponibles · maximum 12 simulations affichées</p>
    </div>
    {combos.length?combos.map((combo,index)=>{
      const probability=combo.reduce((p,x)=>p*x.prediction.picks[0].probability,1);
      return <article className="combo-card" key={combo.map(x=>x.event.id).join("|")}>
        <div className="market-row"><span className="pill">Simulation {index+1}</span><strong>{percent(probability)}</strong></div>
        <ul style={{paddingLeft:20,margin:"12px 0"}}>{combo.map(x=><li key={x.event.id} style={{marginBottom:8}}><Link className="text-link" href={"/matches/"+x.event.id}>{x.event.home} — {x.event.away}</Link><br/><span className="muted">{x.prediction.picks[0].label} · {percent(x.prediction.picks[0].probability)}</span></li>)}</ul>
        <small className="muted">Cote non calculée : aucune cote vérifiée n’est disponible. Les rencontres peuvent être statistiquement dépendantes.</small>
      </article>;
    }):<div className="empty"><h3>Pas assez de rencontres</h3><p>Il faut au moins {legs} matchs avec des pronostics pour lancer cette simulation.</p></div>}
    <p className="notice">Une multiplication simple peut surestimer la probabilité réelle si des événements sont corrélés. Cette simulation n’est pas une garantie de réussite et ne calcule aucun rendement financier.</p>
  </div>;
}
