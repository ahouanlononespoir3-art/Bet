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
  const [range,setRange]=useState<"7"|"30"|"90"|"all">("30");
  const cutoff=range==="all"?0:Date.now()-Number(range)*86400000;
  const scoped=rows.filter(r=>Date.parse(r.event.startsAt)>=cutoff);
  const settled=scoped.filter(r=>r.outcome==="win"||r.outcome==="loss");
  const wins=settled.filter(r=>r.outcome==="win").length;
  const rate=settled.length?Math.round(wins/settled.length*100):0;
  const groups=(label:string,keys:string[],key:(r:Row)=>string)=><section className="panel"><h2>{label}</h2>{keys.map(k=>{
    const all=settled.filter(r=>key(r)===k), win=all.filter(r=>r.outcome==="win").length, pct=all.length?Math.round(win/all.length*100):0;
    return <div className="source-row" key={k}><div className="market-row"><strong>{k}</strong><span>{all.length?pct+" %":"—"} · {win}/{all.length}</span></div><div className="bar-track"><i style={{width:pct+"%"}}/></div></div>;
  })}</section>;
  const stats=new Map<string,{wins:number;total:number}>();
  for(const row of settled) {
    const actual=row.event.score![0]>row.event.score![1]?"home":row.event.score![0]===row.event.score![1]?"draw":"away";
    for(const vote of row.prediction.votes) {
      const s=stats.get(vote.source)??{wins:0,total:0};
      s.total++; if(vote.selection===actual)s.wins++; stats.set(vote.source,s);
    }
  }
  const measured=(title:string,map:Map<string,{wins:number;total:number}>)=><section className="panel"><h2>{title}</h2>
    {map.size?[...map.entries()].sort((a,b)=>(b[1].wins/b[1].total)-(a[1].wins/a[1].total)).map(([name,s])=>{
      const pct=Math.round(s.wins/s.total*100);
      return <div className="source-row" key={name}><div className="market-row"><strong>{name}</strong><span>{pct}% · {s.wins}/{s.total} · {s.total<20?"Échantillon limité":"Échantillon exploitable"}</span></div><div className="bar-track"><i style={{width:pct+"%"}}/></div></div>;
    }):<p className="muted">En attente de rencontres terminées.</p>}
  </section>;
  const marketStats=new Map<string,{wins:number;total:number}>();
  for(const row of settled) for(const pick of row.prediction.picks) {
    const outcome=settle(row.event,pick);
    if(outcome!=="win"&&outcome!=="loss")continue;
    const s=marketStats.get(pick.market)??{wins:0,total:0};s.total++;if(outcome==="win")s.wins++;marketStats.set(pick.market,s);
  }
  const daily=new Map<string,{wins:number;total:number}>();
  for(const row of settled) {
    const date=new Intl.DateTimeFormat("fr-CA",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(row.event.startsAt));
    const s=daily.get(date)??{wins:0,total:0};s.total++;if(row.outcome==="win")s.wins++;daily.set(date,s);
  }
  return <div className="stack">
    <div className="filters"><label className="muted" htmlFor="performance-range">Période</label><select id="performance-range" value={range} onChange={e=>setRange(e.target.value as typeof range)}><option value="7">7 derniers jours</option><option value="30">30 derniers jours</option><option value="90">90 derniers jours</option><option value="all">Tout l’historique</option></select></div>
    <div className="metrics" style={{margin:"0 0 10px"}}><div><span><small>Réussite</small><strong>{settled.length?rate+" %":"—"}</strong></span></div><div><span><small>Pronostics réglés</small><strong>{settled.length}</strong></span></div><div><span><small>En attente</small><strong>{scoped.filter(r=>r.outcome==="pending").length}</strong></span></div></div>
    {groups("Par sport",Object.values(sports).map(s=>s.name),r=>sports[r.event.sport].name)}
    {groups("Par confiance",["Faible","Moyenne","Élevée"],r=>r.prediction.confidence<55?"Faible":r.prediction.confidence<75?"Moyenne":"Élevée")}
    {measured("Performance des modèles et sources",stats)}
    {measured("Performance par marché",marketStats)}
    <section className="panel"><h2>Évolution quotidienne</h2>{daily.size?[...daily.entries()].sort((a,b)=>a[0].localeCompare(b[0])).slice(-14).map(([date,s])=>{
      const pct=Math.round(s.wins/s.total*100);
      return <div className="source-row" key={date}><div className="market-row"><strong>{date}</strong><span>{pct}% · {s.wins}/{s.total}</span></div><div className="bar-track"><i style={{width:pct+"%"}}/></div></div>;
    }):<p className="muted">Les graphiques apparaîtront après les premiers résultats vérifiés.</p>}</section>
    <p className="notice">Les taux sont calculés uniquement sur les résultats vérifiés dans la période sélectionnée. Les échantillons de moins de 20 observations sont signalés comme limités ; ces statistiques ne garantissent pas les résultats futurs.</p>
  </div>;
}
