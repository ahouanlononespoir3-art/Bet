import Link from "next/link";
import { upcoming, data, history } from "@/lib/money/data";
import { sports, percent, formatDate } from "@/lib/money/types";
import type { Sport } from "@/lib/money/types";
import { MatchCard, SectionTitle, Empty } from "@/components/money-ui";
import { Icon } from "@/components/icons";
export const dynamic="force-dynamic";
export default function Home() {
  const items=upcoming(), best=[...items].sort((a,b)=>b.prediction.confidence-a.prediction.confidence || b.prediction.picks[0].probability-a.prediction.picks[0].probability)[0];
  const settled=history().filter(x=>x.outcome==="win"||x.outcome==="loss");
  const wins=settled.filter(x=>x.outcome==="win").length;
  const active=[...new Set(items.map(x=>x.event.sport))];
  const featured=[...items].sort((a,b)=>b.prediction.confidence-a.prediction.confidence).slice(0,6);
  return <>
    <div className="page-heading home-heading"><p className="eyebrow">Tableau de bord</p><h1>Vue d’ensemble</h1><p className="lead">Les rencontres et les analyses sportives réunies au même endroit.</p></div>
    <section className="hero">
      <div className="hero-art" aria-hidden="true"><span/><span/><span/></div>
      <div className="hero-content"><span className="hero-label"><Icon name="chart"/> Pronostic du jour</span>
      {best?<><h2>{best.event.home} <span>—</span> {best.event.away}</h2><p>{best.event.competitionName} · {formatDate(best.event)}</p>
        <div className="hero-pick"><span>{best.prediction.picks[0].label}</span><b>{percent(best.prediction.picks[0].probability)}</b></div>
        <Link className="hero-button" href={"/matches/"+best.event.id}>Voir l’analyse <Icon name="arrow"/></Link></>:
        <><h2>Collecte en attente</h2><p>Les prochaines rencontres apparaîtront après actualisation des sources.</p><Link className="hero-button" href="/sources">Voir les sources <Icon name="arrow"/></Link></>}
      </div>
    </section>
    <div className="metrics">
      <div><span className="metric-icon"><Icon name="layers"/></span><span><small>Rencontres à venir</small><strong>{items.length}</strong></span></div>
      <div><span className="metric-icon"><Icon name="chart"/></span><span><small>Sports disponibles</small><strong>{active.length}</strong></span></div>
      <div><span className="metric-icon"><Icon name="bar"/></span><span><small>Réussite des résultats réglés</small><strong>{settled.length?Math.round(wins/settled.length*100)+" %":"—"}</strong></span></div>
    </div>
    <section><SectionTitle title="Pépites à explorer" link="/analyses"/>
      {featured.length?<div className="card-grid">{featured.map(x=><MatchCard key={x.event.id} item={x}/>)}</div>:<Empty title="Aucune rencontre à venir">La collecte sera renouvelée automatiquement.</Empty>}
    </section>
    <section><SectionTitle title="Explorer les sports"/>
      <div className="sport-grid">{(Object.entries(sports) as [Sport,typeof sports[Sport]][]).map(([key,s])=>{
        const count=items.filter(x=>x.event.sport===key).length;
        return <Link key={key} href={"/sports/"+key} className="sport-tile"><span className="sport-icon">{s.icon}</span><span><strong>{s.name}</strong><small>{count} à venir</small></span><Icon name="arrow"/></Link>;
      })}</div>
    </section>
    <p className="updated">Dernière collecte {data.updatedAt?new Date(data.updatedAt).toLocaleString("fr-FR",{timeZone:"Europe/Paris"}):"indisponible"} · Heure de Paris</p>
  </>;
}
