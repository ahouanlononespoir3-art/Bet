"use client";
import { useState } from "react";
import Link from "next/link";
import type { MoneyEvent, Prediction } from "@/lib/money/types";
import { formatDate, sports } from "@/lib/money/types";
import { settle } from "@/lib/money/engine";
type Row={event:MoneyEvent;prediction:Prediction;outcome:"win"|"loss"|"pending"|"void"};
const labels={win:"Gagné",loss:"Perdu",pending:"En attente",void:"Annulé"};
export function HistoryTable({rows}:{rows:Row[]}) {
  const [range,setRange]=useState("all"),[state,setState]=useState("all");
  const day=(d:Date)=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
  const date=new Date();date.setDate(date.getDate()-Number(range==="all"?0:range));
  const filtered=rows.filter(r=>(range==="all"||day(new Date(r.event.startsAt))===day(date))&&(state==="all"||r.outcome===state));
  return <><div className="filters"><select aria-label="Date" value={range} onChange={e=>setRange(e.target.value)}>{[["all","Toutes les dates"],["0","Aujourd’hui"],["1","Hier"],["2","Avant-hier"],["3","Il y a 3 jours"]].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
    <select aria-label="Résultat" value={state} onChange={e=>setState(e.target.value)}><option value="all">Tous les états</option>{Object.entries(labels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>
    {filtered.length?<div className="list-panel">{filtered.map(({event:e,prediction:p,outcome:o})=><Link key={e.id} href={"/matches/"+e.id} className="list-row"><span className="sport-icon">{sports[e.sport].icon}</span><span className="row-main"><small>{formatDate(e)} · {e.competitionName}</small><strong>{e.home} — {e.away}</strong><small>{p.picks[0].label}</small></span><span className={"pill out-"+o}>{labels[o]}</span></Link>)}</div>:<div className="empty"><h3>Aucun pronostic enregistré</h3><p>Les prévisions sont conservées avant les rencontres lors des collectes.</p></div>}</>;
}
export function Performance({rows}:{rows:Row[]}) {
  const settled=rows.filter(r=>r.outcome==="win"||r.outcome==="loss"), wins=settled.filter(r=>r.outcome==="win").length;
  const groups=(label:string,keys:string[],key:(r:Row)=>string)=><section className="panel"><h2>{label}</h2>{keys.map(k=>{
    const all=settled.filter(r=>key(r)===k), win=all.filter(r=>r.outcome==="win").length, rate=all.length?Math.round(win/all.length*100):0;
    return <div className="source-row" key={k}><div className="market-row"><strong>{k}</strong><span>{all.length?rate+" %":"—"} · {win}/{all.length}</span></div><div className="bar-track"><i style={{width:rate+"%"}}/></div></div>;
  })}</section>;
  const marketStats=new Map<string,{wins:number;total:number}>();
  for(const row of settled) for(const pick of row.prediction.picks) {
    const outcome=settle(row.event,pick), stat=marketStats.get(pick.market)??{wins:0,total:0};
    if(outcome==="win"||outcome==="loss"){stat.total++;if(outcome==="win")stat.wins++;}
    marketStats.set(pick.market,stat);
  }
  const sourceStats=new Map<string,{wins:number;total:number}>();
  for(const row of settled) for(const vote of row.prediction.votes) {
    const actual=row.event.score![0]>row.event.score![1]?"home":row.event.score![0]===row.event.score![1]?"draw":"away";
    const stat=sourceStats.get(vote.source)??{wins:0,total:0};stat.total++;if(vote.selection===actual)stat.wins++;sourceStats.set(vote.source,stat);
  }
  const measured=(title:string,stats:Map<string,{wins:number;total:number}>)=>(
    <section className="panel">
      <h2>{title}</h2>
      {stats.size ? [...stats.entries()].map(([label,stat])=>{
        const rate=stat.total?Math.round(stat.wins/stat.total*100):0;
        return <div className="source-row" key={label}>
          <div className="market-row"><strong>{label}</strong><span>{stat.total?rate+" %":"—"} · {stat.wins}/{stat.total}</span></div>
          <div className="bar-track"><i style={{width:rate+"%"}}/></div>
        </div>;
      }) : <p className="muted">En attente de rencontres réglées.</p>}
    </section>
  );
  return <div className="stack"><div className="metrics" style={{margin:"0 0 10px"}}><div><span><small>Réussite</small><strong>{settled.length?Math.round(wins/settled.length*100)+" %":"—"}</strong></span></div><div><span><small>Réglés</small><strong>{settled.length}</strong></span></div><div><span><small>En attente</small><strong>{rows.filter(r=>r.outcome==="pending").length}</strong></span></div></div>
    {groups("Par sport",Object.values(sports).map(s=>s.name),r=>sports[r.event.sport].name)}
    {groups("Par confiance",["Faible","Moyenne","Élevée"],r=>r.prediction.confidence<55?"Faible":r.prediction.confidence<75?"Moyenne":"Élevée")}
    {measured("Par marché",marketStats)}
    {measured("Par modèle",sourceStats)}
    <p className="notice">Les taux n’incluent que les marchés réglés. Un faible nombre de résultats les rend instables.</p></div>;
}
