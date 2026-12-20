"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import type { MoneyEvent, Prediction } from "@/lib/money/types";
import { formatDate, sports } from "@/lib/money/types";
import { settle } from "@/lib/money/engine";
type Row={event:MoneyEvent;prediction:Prediction;outcome:"win"|"loss"|"pending"|"void"};
const labels={win:"Gagné",loss:"Perdu",pending:"En attente",void:"Annulé"};
const marketNames:Record<string,string>={result:"Résultat",double:"Double chance",total25:"Total 2,5 buts",btts:"Les deux équipes marquent",total:"Total",handicap:"Handicap"};
const dayKey=(value:string)=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Porto-Novo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value));
export function HistoryTable({rows}:{rows:Row[]}) {
  const [query,setQuery]=useState(""),[state,setState]=useState("all"),[sport,setSport]=useState("all"),[competition,setCompetition]=useState("all"),[market,setMarket]=useState("all"),[from,setFrom]=useState(""),[to,setTo]=useState("");
  const competitions=useMemo(()=>[...new Set(rows.map(r=>r.event.competitionName))].sort((a,b)=>a.localeCompare(b,"fr")),[rows]);
  const markets=useMemo(()=>[...new Set(rows.flatMap(r=>r.prediction.picks.map(p=>p.market)))].sort(),[rows]);
  const filtered=useMemo(()=>rows.filter(r=>{
    const e=r.event, p=r.prediction, q=query.trim().toLocaleLowerCase("fr");
    const searchable=[e.home,e.away,e.competitionName,e.competition,...p.picks.map(x=>x.label)].join(" ").toLocaleLowerCase("fr");
    const date=dayKey(e.startsAt);
    return (!q||searchable.includes(q))&&(state==="all"||r.outcome===state)&&(sport==="all"||e.sport===sport)&&(competition==="all"||e.competitionName===competition)&&(market==="all"||p.picks.some(x=>x.market===market))&&(!from||date>=from)&&(!to||date<=to);
  }),[rows,query,state,sport,competition,market,from,to]);
  const wins=filtered.filter(r=>r.outcome==="win").length, losses=filtered.filter(r=>r.outcome==="loss").length;
  const decided=wins+losses, rate=decided?Math.round(wins/decided*100):0;
  return <div className="history-page">
    <div className="history-summary">
      <div className="history-stat"><span>Matchs terminés</span><strong>{filtered.length}</strong></div>
      <div className="history-stat"><span>Pronostics gagnés</span><strong className="history-win">{wins}</strong></div>
      <div className="history-stat"><span>Pronostics perdus</span><strong className="history-loss">{losses}</strong></div>
      <div className="history-stat"><span>Taux de réussite</span><strong>{decided?rate+" %":"—"}</strong></div>
    </div>
    <section className="history-filters" aria-label="Filtres de l'historique">
      <input className="history-search" type="search" placeholder="Rechercher une équipe, un championnat…" value={query} onChange={e=>setQuery(e.target.value)} aria-label="Rechercher"/>
      <select value={state} onChange={e=>setState(e.target.value)} aria-label="Résultat"><option value="all">Tous les résultats</option><option value="win">Gagnés</option><option value="loss">Perdus</option><option value="void">Annulés</option></select>
      <select value={sport} onChange={e=>setSport(e.target.value)} aria-label="Sport"><option value="all">Tous les sports</option>{Object.entries(sports).map(([key,value])=><option key={key} value={key}>{value.name}</option>)}</select>
      <select value={competition} onChange={e=>setCompetition(e.target.value)} aria-label="Championnat"><option value="all">Tous les championnats</option>{competitions.map(x=><option key={x} value={x}>{x}</option>)}</select>
      <select value={market} onChange={e=>setMarket(e.target.value)} aria-label="Marché"><option value="all">Tous les marchés</option>{markets.map(x=><option key={x} value={x}>{marketNames[x]??x}</option>)}</select>
      <label>Du <input type="date" value={from} onChange={e=>setFrom(e.target.value)} aria-label="Date de début"/></label>
      <label>Au <input type="date" value={to} onChange={e=>setTo(e.target.value)} aria-label="Date de fin"/></label>
      <button type="button" className="history-reset" onClick={()=>{setQuery("");setState("all");setSport("all");setCompetition("all");setMarket("all");setFrom("");setTo("");}}>Réinitialiser</button>
    </section>
    <div className="history-result-count">{filtered.length.toLocaleString("fr-FR")} rencontre(s) · Historique complet, sans limite de durée</div>
    {filtered.length?<div className="history-cards">{filtered.map(({event:e,prediction:p,outcome:o})=><article className="history-card" key={e.id}>
      <div className="history-card-head"><span>{sports[e.sport].icon} {e.competitionName}</span><span>{formatDate(e)}</span><b className={"pill out-"+o}>{labels[o]}</b></div>
      <Link href={"/matches/"+e.id} className="history-match">
        <div className="history-team">{e.home}</div><div className="history-score">{e.score?.[0]??"—"} <i>:</i> {e.score?.[1]??"—"}</div><div className="history-team">{e.away}</div>
      </Link>
      <div className="history-picks">{p.picks.map((pick,index)=>{const result=settle(e,pick);return <div className="history-pick" key={pick.market+"-"+index}><span><small>{marketNames[pick.market]??pick.market}</small><strong>{pick.label}</strong></span><b className={"pill out-"+result}>{labels[result]}</b></div>;})}</div>
      <div className="history-card-foot"><span>Confiance avant match : {p.confidence}/100</span><Link href={"/matches/"+e.id}>Voir la fiche du match →</Link></div>
    </article>)}</div>:<div className="empty"><h3>Aucun résultat trouvé</h3><p>Modifie les filtres ou réinitialise la recherche pour afficher les rencontres terminées disponibles.</p></div>}
    <p className="notice">Seules les rencontres terminées avec un score enregistré sont affichées. Chaque marché est évalué séparément à partir du score final. Les résultats ne constituent pas une garantie de performance future.</p>
  </div>;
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
