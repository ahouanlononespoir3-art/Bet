"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { Item } from "./money-ui";
import { getFavorites } from "./favorite";
import { formatDate, percent, sports } from "@/lib/money/types";
import { TeamLogo } from "./team-logo";
export function EventList({items,mode="all"}:{items:Item[];mode?:"all"|"favorites"}) {
  const [query,setQuery]=useState(""),[sport,setSport]=useState(""),[favorites,setFavorites]=useState<string[]>([]);
  useEffect(()=>{const update=()=>setFavorites(getFavorites());update();window.addEventListener("money-favorites",update);return()=>window.removeEventListener("money-favorites",update);},[]);
  const filtered=items.filter(({event:e})=>(mode!=="favorites"||favorites.includes(e.id))&&(!sport||sport===e.sport)&&[e.home,e.away,e.competitionName].join(" ").toLowerCase().includes(query.toLowerCase()));
  return <><div className="filters"><input aria-label="Rechercher une équipe ou une compétition" placeholder="Rechercher une équipe, une compétition…" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Sport" value={sport} onChange={e=>setSport(e.target.value)}><option value="">Tous les sports</option>{Object.entries(sports).map(([k,s])=><option key={k} value={k}>{s.name}</option>)}</select></div>
  {filtered.length?<div className="list-panel">{filtered.map(({event:e,prediction:p})=>{const bestPick=[...p.picks].sort((a,b)=>b.probability-a.probability)[0];return <Link key={e.id} href={"/matches/"+e.id} className="list-row"><span className="sport-icon">{sports[e.sport].icon}</span><span className="row-main"><small>{e.competitionName} · {formatDate(e)}</small><span className="list-teams"><TeamLogo team={e.home} competition={e.competitionName} sport={e.sport} size={27}/><strong>{e.home}</strong><span>—</span><TeamLogo team={e.away} competition={e.competitionName} sport={e.sport} size={27}/><strong>{e.away}</strong></span></span><span className="row-pick"><small>Meilleur pronostic</small>{bestPick?<>{bestPick.label}<b>{percent(bestPick.probability)}</b></>:<><span>Indisponible</span><b>—</b></>}</span></Link>})}</div>:<div className="empty"><h3>{mode==="favorites"?"Aucun favori enregistré":"Aucune rencontre correspondante"}</h3><p>{mode==="favorites"?"Ajoutez une rencontre aux favoris depuis sa fiche.":"Modifiez les filtres ou revenez après la prochaine collecte."}</p></div>}</>;
}
