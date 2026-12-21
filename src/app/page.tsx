import Link from "next/link";
import { upcoming, data, history } from "@/lib/money/data";
import { sports, percent, formatDate } from "@/lib/money/types";
import type { Sport } from "@/lib/money/types";
import { MatchCard, SectionTitle, Empty } from "@/components/money-ui";
import { Icon } from "@/components/icons";
import { TeamLogo } from "@/components/team-logo";
export const revalidate = 300;
type Item = ReturnType<typeof upcoming>[number];
const bestPick = (x:Item) => [...x.prediction.picks].sort((a,b)=>b.probability-a.probability)[0];
const dayKey = (d:string|Date) => new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Porto-Novo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(d));
function DayMatches({items,title,bookmakerOdds}:{items:Item[];title:string;bookmakerOdds:import("@/lib/money/types").BookmakerOdd[]}) {
 const groups=new Map<string,Item[]>();
 items.forEach(x=>groups.set(x.event.competitionName,[...(groups.get(x.event.competitionName)??[]),x]));
 return <section className="home-day-section"><SectionTitle title={title} link="/analyses" label="Tout voir"/>
 {!items.length?<Empty title="Aucune rencontre programmée">Les rencontres apparaîtront dès la prochaine collecte.</Empty>:
 [...groups.entries()].slice(0,8).map(([name,rows])=><div className="home-competition" key={name}>
 <div className="home-competition-heading"><span>{sports[rows[0].event.sport].icon}</span><strong>{name}</strong><small>{rows.length} match(s)</small></div>
 <div className="card-grid">{rows.slice(0,3).map(x=><MatchCard key={x.event.id} item={x} bookmakerOdds={bookmakerOdds}/>)}</div>
 {rows.length>3&&<Link className="home-more" href="/analyses">Voir les {rows.length-3} autres →</Link>}
 </div>)}</section>;
}
export default function Home(){
 const items=upcoming(2),now=new Date(),tomorrow=new Date(now.getTime()+86400000);
 const todayItems=items.filter(x=>dayKey(x.event.startsAt)===dayKey(now));
 const tomorrowItems=items.filter(x=>dayKey(x.event.startsAt)===dayKey(tomorrow));
 const ranked=items.map(item=>({item,pick:bestPick(item)})).filter(x=>x.pick).sort((a,b)=>b.pick.probability-a.pick.probability||b.item.prediction.confidence-a.item.prediction.confidence);
 const best=ranked[0],settled=history().filter(x=>x.outcome==="win"||x.outcome==="loss"),wins=settled.filter(x=>x.outcome==="win").length;
 const active=[...new Set(items.map(x=>x.event.sport))],providers=data.providers??[],issues=providers.filter(x=>x.state==="error"||x.state==="limited").length;
 const odds=(data.bookmakerOdds??[]).filter(x=>x.status==="active"&&x.odds>1).length;
 const updated=data.updatedAt?new Date(data.updatedAt):null;
 return <>
 <div className="page-heading home-heading"><p className="eyebrow">Votre centre sportif</p><h1>Accueil MONEY</h1><p className="lead">Rencontres, analyses et meilleurs pronostics réunis dans un seul espace.</p></div>
 <section className="home-featured"><div className="home-featured-top"><span className="hero-label"><Icon name="chart"/> MEILLEUR PRONOSTIC DISPONIBLE</span><span className="home-featured-date">{best?formatDate(best.item.event):"En attente"}</span></div>
 {best?<div className="home-featured-match"><div className="home-featured-competition">{sports[best.item.event.sport].icon} {best.item.event.competitionName}</div>
 <div className="home-featured-teams"><TeamLogo team={best.item.event.home} competition={best.item.event.competitionName} sport={best.item.event.sport} size={52}/><h2>{best.item.event.home} <span>—</span> {best.item.event.away}</h2><TeamLogo team={best.item.event.away} competition={best.item.event.competitionName} sport={best.item.event.sport} size={52}/></div>
 <div className="home-featured-pick"><div><small>Pronostic avec la probabilité la plus élevée</small><strong>{best.pick.label}</strong></div><b>{percent(best.pick.probability)}</b></div>
 <div className="home-featured-bottom"><span>Confiance {best.item.prediction.confidence<55?"faible":best.item.prediction.confidence<75?"moyenne":"élevée"} · {best.item.prediction.confidence}/100</span><span>{best.item.prediction.sample} matchs de référence</span></div>
 <Link className="hero-button" href={"/matches/"+best.item.event.id}>Voir l’analyse complète <Icon name="arrow"/></Link></div>:
 <div className="home-featured-empty"><h2>Aucun pronostic disponible</h2><p>Les estimations apparaîtront lorsque des rencontres et données seront disponibles.</p><Link className="hero-button" href="/sources">Consulter les sources <Icon name="arrow"/></Link></div>}
 <div className="home-featured-disclaimer">Les pourcentages sont des estimations statistiques, pas des garanties de résultat.</div></section>
 <div className="metrics home-metrics">
 <div><span className="metric-icon"><Icon name="layers"/></span><span><small>Rencontres à venir</small><strong>{items.length}</strong></span></div>
 <div><span className="metric-icon"><Icon name="chart"/></span><span><small>Sports disponibles</small><strong>{active.length}</strong></span></div>
 <div><span className="metric-icon"><Icon name="bar"/></span><span><small>Réussite historique</small><strong>{settled.length?Math.round(wins/settled.length*100)+" %":"—"}</strong></span></div></div>
 <section className="home-ranking-section"><SectionTitle title="Les meilleurs pronostics" link="/analyses"/>
 {ranked.length?<div className="home-ranking-list">{ranked.slice(0,6).map(({item,pick},i)=><Link href={"/matches/"+item.event.id} className="home-ranking-row" key={item.event.id}>
 <span className="home-ranking-number">{i+1}</span><span className="home-ranking-teams"><small>{item.event.competitionName} · {formatDate(item.event)}</small><span className="home-ranking-teamline"><TeamLogo team={item.event.home} competition={item.event.competitionName} sport={item.event.sport} size={25}/><strong>{item.event.home}</strong><span>–</span><TeamLogo team={item.event.away} competition={item.event.competitionName} sport={item.event.sport} size={25}/><strong>{item.event.away}</strong></span><em>{pick.label}</em></span><strong className="home-ranking-percent">{percent(pick.probability)}</strong><span className="home-ranking-arrow">›</span></Link>)}</div>:<Empty title="Pas encore de pronostics">Aucun pronostic calculable pour le moment.</Empty>}</section>
 <section className="home-shortcuts">
 <Link href="/live" className="home-shortcut"><span className="home-live-dot"/><span><strong>Scores en direct</strong><small>Suivre les rencontres en cours</small></span><b>Ouvrir →</b></Link>
 <Link href="/combines" className="home-shortcut"><span className="home-shortcut-icon">▦</span><span><strong>Combinés</strong><small>Retrouver les sélections combinées</small></span><b>Ouvrir →</b></Link>
 <Link href="/historique" className="home-shortcut"><span className="home-shortcut-icon">◷</span><span><strong>Historique</strong><small>Consulter les résultats</small></span><b>Ouvrir →</b></Link></section>
 <DayMatches items={todayItems} bookmakerOdds={data.bookmakerOdds??[]} title={"Aujourd’hui · "+new Intl.DateTimeFormat("fr-FR",{timeZone:"Africa/Porto-Novo",weekday:"long",day:"numeric",month:"long"}).format(now)}/>
 <DayMatches items={tomorrowItems} bookmakerOdds={data.bookmakerOdds??[]} title={"Demain · "+new Intl.DateTimeFormat("fr-FR",{timeZone:"Africa/Porto-Novo",weekday:"long",day:"numeric",month:"long"}).format(tomorrow)}/>
 <section><SectionTitle title="Explorer les sports"/><div className="sport-grid">{(Object.entries(sports) as [Sport,typeof sports[Sport]][]).map(([key,s])=><Link key={key} href={"/sports/"+key} className="sport-tile"><span className="sport-icon">{s.icon}</span><span><strong>{s.name}</strong><small>{items.filter(x=>x.event.sport===key).length} à venir</small></span><Icon name="arrow"/></Link>)}</div></section>
 <section className="home-data-status"><div><span className={"home-status-indicator "+(issues?"is-warning":"")}/><span><strong>État des sources</strong><small>{issues?issues+" source(s) à vérifier":providers.length+" source(s) suivie(s)"}</small></span><Link href="/sources">Détails →</Link></div>
 <div><span className="home-status-indicator"/><span><strong>Cotes 1xBet</strong><small>{odds?odds+" cotes actives reçues":"Aucune cote active disponible"}</small></span><Link href="/sources">Sources →</Link></div>
 <p>Dernière collecte : {updated?updated.toLocaleString("fr-FR",{timeZone:"Africa/Porto-Novo"}):"indisponible"} · Heure du Bénin</p></section>
 </>;
}