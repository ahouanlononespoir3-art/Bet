"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import type { MoneyEvent, Prediction } from "@/lib/money/types";
import { formatDate, sports } from "@/lib/money/types";
import { settle } from "@/lib/money/engine";
type Row={event:MoneyEvent;prediction:Prediction;outcome:"win"|"loss"|"pending"|"void"};
type PerformanceRow={
  event:Pick<MoneyEvent,"id"|"sport"|"competitionName"|"startsAt"|"score"|"status"|"home"|"away">;
  prediction:Pick<Prediction,"confidence"|"picks"|"votes">;
  outcome:"win"|"loss"|"pending"|"void";
};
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
export function Performance({rows,externalTipCount=0}:{rows:PerformanceRow[];externalTipCount?:number}) {
  const [range,setRange]=useState<"7"|"30"|"90"|"all">("all");
  const [sport,setSport]=useState("all"),[competition,setCompetition]=useState("all"),[market,setMarket]=useState("all");
  const cutoff=range==="all"?0:Date.now()-Number(range)*86400000;
  const competitions=useMemo(()=>[...new Set(rows.map(r=>r.event.competitionName))].sort((a,b)=>a.localeCompare(b,"fr")),[rows]);
  const markets=useMemo(()=>[...new Set(rows.flatMap(r=>r.prediction.picks.map(p=>p.market)))].sort(),[rows]);
  const scoped=rows.filter(r=>Date.parse(r.event.startsAt)>=cutoff&&(sport==="all"||r.event.sport===sport)&&(competition==="all"||r.event.competitionName===competition));
  const primary=scoped.flatMap(r=>{const selected=market==="all"?r.prediction.picks[0]:r.prediction.picks.find(p=>p.market===market);return selected?[{...r,selectedPick:selected,selectedOutcome:market==="all"?r.outcome:settle(r.event as MoneyEvent,selected)}]:[];});
  const settled=primary.filter(r=>r.selectedOutcome==="win"||r.selectedOutcome==="loss");
  const wins=settled.filter(r=>r.selectedOutcome==="win").length, losses=settled.length-wins;
  const voids=primary.filter(r=>r.selectedOutcome==="void").length, pending=primary.filter(r=>r.selectedOutcome==="pending").length;
  const rate=settled.length?Math.round(wins/settled.length*100):null;
  const byPick=scoped.flatMap(row=>row.prediction.picks.filter(p=>market==="all"||p.market===market).map(p=>({row,p,outcome:settle(row.event as MoneyEvent,p)})));
  const pickSettled=byPick.filter(x=>x.outcome==="win"||x.outcome==="loss");
  
  const group=(label:string,items:{name:string;win:boolean}[],minimum=20)=><section className="panel"><h2>{label}</h2>{items.length?[...new Set(items.map(x=>x.name))].sort((a,b)=>a.localeCompare(b,"fr")).map(name=>{
    const bucket=items.filter(x=>x.name===name),won=bucket.filter(x=>x.win).length,pct=Math.round(won/bucket.length*100);
    return <div className="source-row" key={name}><div className="market-row"><strong>{name}</strong><span>{pct}% · {won}/{bucket.length} {bucket.length<minimum?<em className="pill">Échantillon limité</em>:null}</span></div><div className="bar-track"><i style={{width:pct+"%"}}/></div></div>;
  }):<p className="muted">Pas assez de résultats dans cette sélection.</p>}</section>;
  const primaryRows=settled.map(r=>({name:sports[r.event.sport].name,win:r.selectedOutcome==="win"}));
  const competitionRows=settled.map(r=>({name:r.event.competitionName,win:r.outcome==="win"}));
  const confidenceRows=settled.map(r=>({name:r.prediction.confidence<55?"Faible":r.prediction.confidence<75?"Moyenne":"Élevée",win:r.outcome==="win"}));
  const marketRows=pickSettled.map(x=>({name:marketNames[x.p.market]??x.p.market,win:x.outcome==="win"}));
  const probabilityRows=pickSettled.map(x=>({name:x.p.probability<.5?"Moins de 50 %":x.p.probability<.6?"50–59 %":x.p.probability<.7?"60–69 %":x.p.probability<.8?"70–79 %":"80 % et plus",win:x.outcome==="win"}));
  const modelStats=new Map<string,{wins:number;total:number}>();
  for(const row of settled) {
    const actual=row.event.score![0]>row.event.score![1]?"home":row.event.score![0]===row.event.score![1]?"draw":"away";
    for(const vote of row.prediction.votes) {
      const s=modelStats.get(vote.source)??{wins:0,total:0};s.total++;if(vote.selection===actual)s.wins++;modelStats.set(vote.source,s);
    }
  }
  const daily=new Map<string,{wins:number;total:number}>();
  for(const row of settled) {
    const date=new Intl.DateTimeFormat("fr-CA",{timeZone:"Africa/Porto-Novo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(row.event.startsAt));
    const s=daily.get(date)??{wins:0,total:0};s.total++;if(row.outcome==="win")s.wins++;daily.set(date,s);
  }
  const exportCsv=()=>{
    const lines=[["Date","Sport","Championnat","Domicile","Extérieur","Score","Marché principal","Pronostic","Probabilité","Confiance","Résultat"],...settled.map(r=>[new Intl.DateTimeFormat("fr-FR",{timeZone:"Africa/Porto-Novo"}).format(new Date(r.event.startsAt)),sports[r.event.sport].name,r.event.competitionName,r.event.home,r.event.away,r.event.score?.join("-")??"",marketNames[r.selectedPick.market]??r.prediction.picks[0]?.market??"",r.selectedPick.label,Math.round(r.selectedPick.probability*100)+"%",r.prediction.confidence+"/100",r.selectedOutcome==="win"?"Gagné":"Perdu"])];
    const csv=lines.map(line=>line.map(value=>'"'+String(value??"").replace(/"/g,'""')+'"').join(";")).join("\n");
    const url=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="money-statistiques.csv";a.click();URL.revokeObjectURL(url);
  };
  return <div className="stack">
    <section className="panel">
      <div className="stats-toolbar"><div><h2>Filtres d’analyse</h2><p className="muted">Toutes les dates sont interprétées selon le fuseau horaire du Bénin.</p></div><button type="button" className="primary" onClick={exportCsv} disabled={!settled.length}>Exporter CSV</button></div>
      <div className="filters"><select aria-label="Période" value={range} onChange={e=>setRange(e.target.value as typeof range)}><option value="7">7 derniers jours</option><option value="30">30 derniers jours</option><option value="90">90 derniers jours</option><option value="all">Tout l’historique</option></select>
      <select aria-label="Sport" value={sport} onChange={e=>setSport(e.target.value)}><option value="all">Tous les sports</option>{Object.entries(sports).map(([key,value])=><option key={key} value={key}>{value.name}</option>)}</select>
      <select aria-label="Championnat" value={competition} onChange={e=>setCompetition(e.target.value)}><option value="all">Tous les championnats</option>{competitions.map(x=><option key={x} value={x}>{x}</option>)}</select>
      <select aria-label="Marché principal" value={market} onChange={e=>setMarket(e.target.value)}><option value="all">Tous les pronostics principaux</option>{markets.map(x=><option key={x} value={x}>{marketNames[x]??x}</option>)}</select></div>
    </section>
    <div className="metrics stats-metrics"><div><span><small>Taux de réussite principal</small><strong>{rate===null?"—":rate+" %"}</strong></span></div><div><span><small>Pronostics réglés</small><strong>{settled.length}</strong></span></div><div><span><small>Gagnés / perdus</small><strong>{wins} / {losses}</strong></span></div><div><span><small>Annulés / en attente</small><strong>{voids} / {pending}</strong></span></div></div>
    <section className="panel"><h2>Qualité de l’échantillon</h2><p>{settled.length} pronostic(s) principal(aux) réglé(s) sur {primary.length} rencontre(s) avec prévision dans les filtres. {pickSettled.length} sélections de marché réglées au total.</p>
      {settled.length<20?<p className="stats-warning">Échantillon insuffisant : moins de 20 pronostics principaux réglés. Le taux affiché est descriptif et ne permet pas de conclure à une performance stable.</p>:<p className="muted">Échantillon d’au moins 20 résultats. La performance reste à confirmer sur davantage de rencontres et de périodes.</p>}
      <p className="muted">Les matchs terminés sans prévision enregistrée ne sont pas comptés. Les résultats annulés sont exclus du taux de réussite.</p>
    </section>
    <div className="stats-two-col">
      {group("Performance par sport",primaryRows)}
      {group("Performance par championnat",competitionRows)}
      {group("Performance par niveau de confiance",confidenceRows)}
      {group("Performance par probabilité annoncée",probabilityRows)}
    </div>
    {group("Performance par marché (toutes sélections enregistrées)",marketRows)}
    <section className="panel"><h2>Performance des modèles</h2><p className="muted">Les votes Poisson et Elo sont des composantes internes du modèle MONEY, pas des pronostiqueurs ou fournisseurs externes indépendants.</p>
      {modelStats.size?[...modelStats.entries()].map(([name,s])=><div className="source-row" key={name}><div className="market-row"><strong>{name}</strong><span>{Math.round(s.wins/s.total*100)} % · {s.wins}/{s.total} {s.total<20?<em className="pill">Échantillon limité</em>:null}</span></div><div className="bar-track"><i style={{width:(s.wins/s.total*100)+"%"}}/></div></div>):<p className="muted">Aucun vote de modèle disponible.</p>}
    </section>
    <section className="panel"><h2>Évolution quotidienne · Bénin</h2>{daily.size?[...daily.entries()].sort((a,b)=>a[0].localeCompare(b[0])).slice(-30).map(([date,s])=><div className="source-row" key={date}><div className="market-row"><strong>{date}</strong><span>{Math.round(s.wins/s.total*100)} % · {s.wins}/{s.total}</span></div><div className="bar-track"><i style={{width:(s.wins/s.total*100)+"%"}}/></div></div>):<p className="muted">Les résultats apparaîtront après les premiers pronostics réglés.</p>}</section>
    <section className="panel"><h2>Rentabilité et cotes</h2><p>Aucun ROI, bénéfice ou capital théorique n’est affiché : les données disponibles ne relient pas de manière fiable chaque pronostic à une cote exploitable et à une mise définie. Les 7 417 cotes du flux bookmaker ne constituent pas, à elles seules, une preuve de cote réellement prise au moment du pronostic.</p></section>
    <section className="panel"><h2>Pronostics externes</h2><p>{externalTipCount===0?"Aucun pronostic externe indépendant n’est actuellement enregistré.":`${externalTipCount.toLocaleString("fr-FR")} pronostic(s) externe(s) disponible(s) dans les données. Leur taux de réussite n’est pas calculé ici tant que leur marché, leur sélection et leur règlement ne sont pas rapprochés de façon fiable.`}</p></section>
    <p className="notice">Les probabilités MONEY et la confiance sont deux indicateurs distincts. Une probabilité n’est pas un taux de réussite garanti. Les données récentes peuvent être peu nombreuses ; les performances passées ne préjugent pas des performances futures.</p>
  </div>;
}