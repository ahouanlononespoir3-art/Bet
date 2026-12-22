"use client";
import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import type {Sport} from "@/lib/money/types";
import {sports,formatDate,percent} from "@/lib/money/types";
import type {Item} from "@/components/money-ui";
import {bestAvailablePick,OddsInline} from "@/components/money-ui";
import type {BookmakerOdd,Formula1Race} from "@/lib/money/types";
import {TeamLogo} from "@/components/team-logo";

const sportKeys=Object.keys(sports) as Sport[];
const parts=(d:Date)=>Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Porto-Novo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d).map(p=>[p.type,p.value]));
const key=(d:Date)=>{const p=parts(d);return p.year+"-"+p.month+"-"+p.day};
const fromKey=(s:string)=>new Date(s+"T12:00:00+01:00");
const pretty=(s:string,opts:Intl.DateTimeFormatOptions={weekday:"long",day:"numeric",month:"long"})=>new Intl.DateTimeFormat("fr-FR",{...opts,timeZone:"Africa/Porto-Novo"}).format(fromKey(s));
const monthKey=(s:string)=>s.slice(0,7);
export function CalendarExplorer({items,bookmakerOdds=[],formula1Races=[]}:{items:Item[];bookmakerOdds?:BookmakerOdd[];formula1Races?:Formula1Race[]}) {
 const today=key(new Date());
 const [sport,setSport]=useState<Sport|"">("");
 const [visibleCount,setVisibleCount]=useState(30);
 const [query,setQuery]=useState("");
 const [view,setView]=useState<"list"|"day"|"month">("list");
 const [selected,setSelected]=useState(today);
 const [month,setMonth]=useState(today.slice(0,7));
 const [dateFilter,setDateFilter]=useState<"all"|"selected">("all");
 useEffect(()=>setVisibleCount(30),[sport,query,view,selected,dateFilter]);
 const filtered=useMemo(()=>items.filter(x=>(!sport||x.event.sport===sport)&&(!query.trim()||[x.event.home,x.event.away,x.event.competitionName,x.event.competition].join(" ").toLocaleLowerCase("fr").includes(query.trim().toLocaleLowerCase("fr")))),[items,sport,query]);
 const counts=useMemo(()=>{const m=new Map<Sport,number>();for(const x of items)m.set(x.event.sport,(m.get(x.event.sport)??0)+1);return m},[items]);
 const dayItems=filtered.filter(x=>key(new Date(x.event.startsAt))===selected);
 const visible= view==="day"?dayItems:dateFilter==="selected"?dayItems:filtered;
 const visibleF1=formula1Races.filter(r=>r.status==="scheduled"&&(!query.trim()||[r.name,r.country??"",r.circuit??""].join(" ").toLocaleLowerCase("fr").includes(query.trim().toLocaleLowerCase("fr")))&&(dateFilter!=="selected"||key(new Date(r.startsAt))===selected));
 const dayF1=visibleF1.filter(r=>key(new Date(r.startsAt))===selected);
 const shownF1=view==="day"?dayF1:visibleF1;
 const visibleRows=useMemo(()=>[...visible].sort((a,b)=>Date.parse(a.event.startsAt)-Date.parse(b.event.startsAt)).slice(0,visibleCount),[visible,visibleCount]);
 const groups=new Map<string,Item[]>();
 for(const x of visibleRows){const name=x.event.sport+":"+ (x.event.competitionName||"Compétition non renseignée");groups.set(name,[...(groups.get(name)??[]),x]);}
 const firstDay=fromKey(month+"-01");
 const startOffset=(new Date(Number(parts(firstDay).year),Number(parts(firstDay).month)-1,1).getDay()+6)%7;
 const daysInMonth=new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),0).getDate();
 const monthCounts=new Map<string,number>();for(const x of filtered){const k=key(new Date(x.event.startsAt));if(monthKey(k)===month)monthCounts.set(k,(monthCounts.get(k)??0)+1);}for(const race of formula1Races){const k=key(new Date(race.startsAt));if(race.status==="scheduled"&&monthKey(k)===month)monthCounts.set(k,(monthCounts.get(k)??0)+1);}
 const setMonthBy=(delta:number)=>{const d=new Date(Number(month.slice(0,4)),Number(month.slice(5,7))-1+delta,1);setMonth(d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"));};
 return <div className="calendar-explorer">
  <div className="calendar-summary"><div><strong>{filtered.length}</strong><span>rencontres à venir</span></div><div><strong>{sportKeys.length}</strong><span>sports affichés</span></div><div><strong>{counts.size}</strong><span>sports avec rencontres</span></div></div>
  <div className="calendar-sports"><button className={!sport?"active":""} onClick={()=>setSport("")}>Tous les sports <b>{items.length}</b></button>{sportKeys.map(k=><button key={k} className={sport===k?"active":""} onClick={()=>setSport(sport===k?"":k)}><span>{sports[k].icon}</span>{sports[k].name}<b>{counts.get(k)??0}</b></button>)}</div>
  <div className="calendar-toolbar"><input aria-label="Rechercher une équipe ou compétition" placeholder="Rechercher une équipe, compétition…" value={query} onChange={e=>setQuery(e.target.value)}/><div className="calendar-views">{(["list","day","month"] as const).map(v=><button key={v} className={view===v?"active":""} onClick={()=>setView(v)}>{v==="list"?"Liste":v==="day"?"Jour":"Mois"}</button>)}</div></div>
  <div className="calendar-date-tools"><label>Date sélectionnée <input type="date" value={selected} onChange={e=>{setSelected(e.target.value);setMonth(e.target.value.slice(0,7));setDateFilter("selected");}}/></label><button className={dateFilter==="all"?"active":""} onClick={()=>{setDateFilter("all");setView("list");}}>Toutes les dates disponibles</button><button className={dateFilter==="selected"?"active":""} onClick={()=>{setDateFilter("selected");setView("day");}}>Cette date</button></div>
  {view==="month"&&<div className="calendar-month panel"><div className="calendar-month-head"><button onClick={()=>setMonthBy(-1)} aria-label="Mois précédent">‹</button><h2>{new Intl.DateTimeFormat("fr-FR",{month:"long",year:"numeric"}).format(firstDay)}</h2><button onClick={()=>setMonthBy(1)} aria-label="Mois suivant">›</button></div><div className="calendar-grid">{["Lun","Mar","Mer","Jeu","Ven","Sam","Dim"].map(d=><b key={d}>{d}</b>)}{Array.from({length:startOffset},(_,i)=><span key={"empty"+i}/>)}{Array.from({length:daysInMonth},(_,i)=>{const d=month+"-"+String(i+1).padStart(2,"0"),n=monthCounts.get(d)??0;return <button key={d} className={(d===selected?"chosen ":"")+(d===today?"today":"")} onClick={()=>{setSelected(d);setDateFilter("selected");setView("day");}}><span>{i+1}</span>{n>0&&<small>{n} match{n>1?"s":""}</small>}</button>})}</div><p className="muted">Sélectionnez un jour pour afficher les rencontres disponibles. Les jours sans donnée restent vides.</p></div>}
  {view!=="month"&&<><div className="calendar-results-head"><h2>{view==="day"?pretty(selected):dateFilter==="selected"?pretty(selected):"Prochaines rencontres"}</h2><span>{visible.length} rencontre(s) · {shownF1.length} Grand Prix</span></div>{shownF1.length>0&&<section className="calendar-competition"><div className="calendar-competition-head"><strong>🏎️ Formule 1 · Grands Prix</strong><small>{shownF1.length} course(s)</small></div>{shownF1.sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt)).map(r=><div className="calendar-event" key={"f1-"+r.id}><span className="calendar-event-time">{new Intl.DateTimeFormat("fr-FR",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"Africa/Porto-Novo"}).format(new Date(r.startsAt))}</span><span className="calendar-event-teams"><strong>{r.name}</strong><small>{[r.circuit,r.country].filter(Boolean).join(" · ")}</small></span><span className="calendar-event-pick"><small>Session officielle</small><strong>Grand Prix</strong></span></div>)}</section>}{groups.size?Array.from(groups.entries()).map(([groupKey,rows])=><section className="calendar-competition" key={groupKey}><div className="calendar-competition-head"><strong>{sports[rows[0].event.sport].icon} {rows[0].event.competitionName||"Compétition non renseignée"}</strong><small>{rows.length} rencontre(s)</small></div>{rows.map(x=>{const p=bestAvailablePick(x.prediction);return <Link prefetch={false} className="calendar-event" href={"/matches/"+x.event.id} key={x.event.id}><span className="calendar-event-time">{formatDate(x.event)}</span><span className="calendar-event-teams"><span className="calendar-event-team"><TeamLogo team={x.event.home} competition={x.event.competitionName} sport={x.event.sport} size={30} logoUrl={x.event.homeLogo}/><strong>{x.event.home}</strong></span><i>vs</i><span className="calendar-event-team"><TeamLogo team={x.event.away} competition={x.event.competitionName} sport={x.event.sport} size={30} logoUrl={x.event.awayLogo}/><strong>{x.event.away}</strong></span><small>{sports[x.event.sport].name}</small></span><span className="calendar-event-pick"><small>Meilleur pronostic</small><strong>{p?.label??"Non disponible"}</strong><b>{p?percent(p.probability):"—"}</b><OddsInline eventId={x.event.id} odds={bookmakerOdds}/></span><span className="calendar-event-arrow">›</span></Link>})}</section>):<div className="empty"><h3>Aucune rencontre pour cette sélection</h3><p>Les sports restent accessibles même lorsqu’aucune rencontre n’est actuellement disponible.</p></div>}</>}
  {view!=="month"&&visible.length>visibleRows.length&&<div className="calendar-load-more"><button type="button" onClick={()=>setVisibleCount(n=>n+30)}>Afficher 30 rencontres supplémentaires ({(visible.length-visibleRows.length).toLocaleString("fr-FR")} restantes)</button></div>}
  {shownF1.length===0&&formula1Races.length>0&&dateFilter==="selected"&&<p className="muted">Aucun Grand Prix à cette date.</p>}<div className="calendar-source-note">Calendrier alimenté uniquement par les rencontres disponibles. Fuseau horaire : Bénin (Africa/Porto-Novo). Les sports sans données ne sont pas masqués et aucun match n’est créé artificiellement.</div>
 </div>;
}
