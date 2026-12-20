"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { Item } from "./money-ui";
import { getFavorites } from "./favorite";
import { formatDate, percent, sports, type Sport } from "@/lib/money/types";
import { TeamLogo } from "./team-logo";

type DayFilter = "today" | "tomorrow";
type SortMode = "time" | "probability" | "confidence";

function beninDateKey(value: string | Date) {
  const date = typeof value === "string" ? new Date(value) : value;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Porto-Novo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
function bestPick(item: Item) {
  return [...item.prediction.picks].sort((a, b) => b.probability - a.probability)[0];
}

export function EventList({items,mode="all"}:{items:Item[];mode?:"all"|"favorites"}) {
  const [query,setQuery]=useState("");
  const [sport,setSport]=useState<Sport|"">("");
  const [competition,setCompetition]=useState("");
  const [day,setDay]=useState<DayFilter>("today");
  const [sort,setSort]=useState<SortMode>("time");
  const [favorites,setFavorites]=useState<string[]>([]);

  useEffect(()=>{
    const update=()=>setFavorites(getFavorites());
    update();
    window.addEventListener("money-favorites",update);
    return()=>window.removeEventListener("money-favorites",update);
  },[]);

  const availableSports=useMemo(()=>Object.keys(sports).filter(key=>items.some(item=>item.event.sport===key)) as Sport[],[items]);
  const availableCompetitions=useMemo(()=>[...new Set(items
    .filter(item=>!sport||item.event.sport===sport)
    .map(item=>item.event.competitionName))].sort((a,b)=>a.localeCompare(b,"fr")),[items,sport]);

  const dayKeys=useMemo(()=>{
    const today=beninDateKey(new Date());
    const tomorrow=beninDateKey(new Date(Date.now()+86400000));
    return {today,tomorrow};
  },[]);

  const filtered=useMemo(()=>items.filter(({event:e})=>{
    const matchesFavorite=mode!=="favorites"||favorites.includes(e.id);
    const matchesSport=!sport||sport===e.sport;
    const matchesCompetition=!competition||competition===e.competitionName;
    const matchesQuery=[e.home,e.away,e.competitionName,e.competition].join(" ").toLowerCase().includes(query.trim().toLowerCase());
    const key=beninDateKey(e.startsAt);
    const matchesDay=mode==="favorites"||(day==="today"?key===dayKeys.today:key===dayKeys.tomorrow);
    return matchesFavorite&&matchesSport&&matchesCompetition&&matchesQuery&&matchesDay;
  }),[items,mode,favorites,sport,competition,query,day,dayKeys]);

  const sorted=useMemo(()=>[...filtered].sort((a,b)=>{
    if(sort==="probability") return (bestPick(b)?.probability??-1)-(bestPick(a)?.probability??-1);
    if(sort==="confidence") return b.prediction.confidence-a.prediction.confidence;
    return Date.parse(a.event.startsAt)-Date.parse(b.event.startsAt);
  }),[filtered,sort]);

  const grouped=useMemo(()=>{
    const sportsGroups=new Map<string,Map<string,Item[]>>();
    for(const item of sorted){
      const sportName=sports[item.event.sport].name;
      if(!sportsGroups.has(sportName)) sportsGroups.set(sportName,new Map());
      const competitions=sportsGroups.get(sportName)!;
      if(!competitions.has(item.event.competitionName)) competitions.set(item.event.competitionName,[]);
      competitions.get(item.event.competitionName)!.push(item);
    }
    return [...sportsGroups.entries()].sort((a,b)=>a[0].localeCompare(b[0],"fr"));
  },[sorted]);

  return <>
    {mode!=="favorites"&&<div className="analysis-day-switch" role="tablist" aria-label="Journée des rencontres">
      <button type="button" role="tab" aria-selected={day==="today"} className={day==="today"?"active":""} onClick={()=>setDay("today")}>
        Aujourd’hui <b>{items.filter(x=>beninDateKey(x.event.startsAt)===dayKeys.today).length}</b>
      </button>
      <button type="button" role="tab" aria-selected={day==="tomorrow"} className={day==="tomorrow"?"active":""} onClick={()=>setDay("tomorrow")}>
        Demain <b>{items.filter(x=>beninDateKey(x.event.startsAt)===dayKeys.tomorrow).length}</b>
      </button>
    </div>}
    <div className="analysis-toolbar">
      <div className="filters">
        <input aria-label="Rechercher une équipe ou une compétition" placeholder="Rechercher une équipe, une compétition…" value={query} onChange={e=>setQuery(e.target.value)}/>
        <select aria-label="Filtrer par sport" value={sport} onChange={e=>{setSport(e.target.value as Sport|"");setCompetition("");}}>
          <option value="">Tous les sports disponibles</option>{availableSports.map(k=><option key={k} value={k}>{sports[k].name}</option>)}
        </select>
        <select aria-label="Filtrer par championnat" value={competition} onChange={e=>setCompetition(e.target.value)}>
          <option value="">Tous les championnats disponibles</option>{availableCompetitions.map(name=><option key={name} value={name}>{name}</option>)}
        </select>
        <select aria-label="Trier les rencontres" value={sort} onChange={e=>setSort(e.target.value as SortMode)}>
          <option value="time">Trier par heure</option><option value="probability">Meilleure probabilité</option><option value="confidence">Confiance du modèle</option>
        </select>
      </div>
      <div className="analysis-results-count"><strong>{filtered.length}</strong> rencontre{filtered.length>1?"s":""} · {mode==="favorites"?"favoris":day==="today"?"aujourd’hui":"demain"}</div>
    </div>
    {grouped.length?<div className="analysis-groups">{grouped.map(([sportName,competitions])=><section className="analysis-sport-group" key={sportName}>
      <div className="analysis-sport-heading"><h2>{sportName}</h2><span>{[...competitions.values()].reduce((n,rows)=>n+rows.length,0)} matchs</span></div>
      {[...competitions.entries()].map(([competitionName,rows])=><section className="analysis-competition" key={competitionName}>
        <div className="analysis-competition-heading"><h3>{competitionName}</h3><span>{rows.length}</span></div>
        <div className="list-panel">{rows.map(item=>{
          const {event:e,prediction:p}=item;
          const pick=bestPick(item);
          return <Link key={e.id} href={"/matches/"+e.id} className="list-row analysis-event-row">
            <span className="analysis-event-time">{formatDate(e)}</span>
            <span className="row-main"><span className="list-teams"><TeamLogo team={e.home} competition={e.competitionName} sport={e.sport} size={27}/><strong>{e.home}</strong><span>—</span><TeamLogo team={e.away} competition={e.competitionName} sport={e.sport} size={27}/><strong>{e.away}</strong></span><small>Confiance du modèle : {p.confidence}/100</small></span>
            <span className="row-pick"><small>Pronostic le plus probable</small>{pick?<>{pick.label}<b>{percent(pick.probability)}</b></>:<><span>Non disponible</span><b>—</b></>}</span>
          </Link>;
        })}</div>
      </section>)}
    </section>)}</div>:<div className="empty"><h3>{mode==="favorites"?"Aucun favori enregistré":"Aucune rencontre disponible"}</h3><p>{mode==="favorites"?"Ajoutez une rencontre aux favoris depuis sa fiche.":"Aucun match ne correspond à cette journée et à ces filtres. Essayez un autre sport ou championnat, ou revenez après la prochaine collecte."}</p></div>}
  </>;
}
