import { notFound } from "next/navigation";
import Link from "next/link";
import { data, upcoming, history } from "@/lib/money/data";
import { combinations } from "@/lib/money/engine";
import { percent } from "@/lib/money/types";
import { Heading, Empty, SectionTitle } from "@/components/money-ui";
import { EventList } from "@/components/event-list";
import { HistoryTable, Performance } from "@/components/performance";
export const dynamic="force-dynamic";
export default async function Section({params}:{params:Promise<{section:string}>}) {
  const {section}=await params, items=upcoming(), past=history();
  if(section==="analyses"||section==="favoris") return <><Heading kicker="Centre d’analyse" title={section==="favoris"?"Mes favoris":"Analyses"} description={section==="favoris"?"Rencontres enregistrées sur cet appareil.":"Explorez les prochaines rencontres et ouvrez une fiche pour consulter les marchés."}/><EventList items={section==="favoris"?[...items,...past.filter(x=>!items.some(i=>i.event.id===x.event.id))]:items} mode={section==="favoris"?"favorites":"all"}/></>;
  if(section==="historique") return <><Heading kicker="Suivi public" title="Historique" description="Prévisions enregistrées avant la rencontre et résultats constatés."/><HistoryTable rows={past}/></>;
  if(section==="statistiques") return <><Heading kicker="Performance" title="Statistiques" description="Les taux portent uniquement sur les pronostics principaux réglés."/><Performance rows={past}/></>;
  if(section==="combines") {
    const combos=combinations(items);
    return <><Heading kicker="Sélections" title="Combinés" description="Associations de rencontres distinctes, classées selon les probabilités estimées."/>
      <div className="notice">Les sélections peuvent être dépendantes. Aucune cote n’est inventée. Sans cotes vérifiées, les objectifs 10, 20 et 30 restent indisponibles.</div>
      <section className="stack" style={{marginTop:18}}>{combos.map((legs,i)=><article className="combo-card" key={i}><span className="pill">Combiné {i+1}</span><h3>Deux rencontres</h3><ul>{legs.map(x=><li key={x.event.id}><Link className="text-link" href={"/matches/"+x.event.id}>{x.event.home} — {x.event.away}</Link><br/>{x.prediction.picks[0].label} · {percent(x.prediction.picks[0].probability)}</li>)}</ul><p className="muted">Probabilité indicative sous hypothèse d’indépendance · {percent(legs.reduce((p,x)=>p*x.prediction.picks[0].probability,1))}</p><small className="muted">Cote indisponible</small></article>)}
      {combos.length<6&&<Empty title="Quota de combinés limité">Il faut davantage de rencontres distinctes pour proposer six associations différentes.</Empty>}</section></>;
  }
  if(section==="parametres") return <><Heading kicker="Préférences" title="Réglages" description="Personnalisez l’affichage de MONEY sur cet appareil."/>
    <div className="stack">
      <section className="panel"><h2>Apparence</h2><p>Utilisez le bouton rond en haut à droite pour basculer entre le thème clair et le thème sombre. Votre choix est conservé sur cet appareil.</p></section>
      <section className="panel"><h2>Installation</h2><p>MONEY peut être installé comme application depuis le menu de votre navigateur lorsque l’option d’installation est disponible.</p></section>
      <section className="panel"><h2>Données et confidentialité</h2><p>Les favoris et le thème sont conservés localement dans votre navigateur. Les estimations sont publiques et ne nécessitent pas de compte.</p></section>
      <section className="panel"><h2>Limites des estimations</h2><p>Les probabilités sont indicatives, peuvent être imprécises et ne garantissent aucun résultat. Les cotes ne sont pas inventées lorsqu’aucune source fiable ne les fournit.</p></section>
    </div></>;
  if(section==="sources") return <><Heading kicker="Transparence" title="Sources de données" description="État de la dernière collecte et attribution des données utilisées."/>
    <div className="panel">{data.providers.map(p=><div className="source-row" key={p.id}><strong><a className="text-link" href={p.url} target="_blank" rel="noreferrer">{p.name} ↗</a></strong><span className="pill">{{ok:"Disponible",limited:"Quota atteint",error:"Indisponible",disabled:"Non configurée"}[p.state]}</span><p>{p.detail}</p><p>{p.count} lignes reçues · {new Date(p.checkedAt).toLocaleString("fr-FR",{timeZone:"Europe/Paris"})}</p></div>)}</div>
    <section style={{marginTop:20}}><SectionTitle title="Modèles statistiques"/><div className="panel"><h3>Poisson et Elo</h3><p className="muted">Les modèles utilisent les résultats passés. Les sources de résultats et les modèles sont présentés séparément sur chaque fiche.</p></div></section></>;
  if(section==="a-propos") return <><Heading kicker="Méthode" title="Comment ça marche" description="MONEY propose des estimations statistiques gratuites et indépendantes."/>
    <div className="stack"><section className="panel"><h2>De la donnée à l’estimation</h2><p>Les résultats publics alimentent un modèle de buts et un classement Elo. Les modèles sont combinés pour estimer les issues. La confiance reflète la quantité de résultats disponibles et leur accord.</p></section>
    <section className="panel"><h2>Lire les probabilités</h2><p>Une probabilité de 60 % correspond à une estimation sur des événements comparables. Le score de confiance mesure la solidité des données. Les estimations de secours ont une confiance faible lorsque l’historique est limité.</p></section>
    <section className="panel"><h2>Jeu responsable · 18+</h2><p>Les pronostics ne garantissent aucun gain. Fixez des limites, ne cherchez jamais à récupérer une perte et ne misez pas d’argent nécessaire à vos dépenses. MONEY ne prend aucun pari.</p></section>
    <Link className="text-link" href="/sources">Consulter les sources →</Link></div></>;
  notFound();
}
