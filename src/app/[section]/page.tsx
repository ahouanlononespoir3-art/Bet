import { notFound } from "next/navigation";
import Link from "next/link";
import { data, upcoming, history } from "@/lib/money/data";
import { Heading } from "@/components/money-ui";
import { SourcesDashboard } from "@/components/sources-dashboard";
import { EventList } from "@/components/event-list";
import { FavoriteEntities } from "@/components/favorite-entities";
import { HistoryTable, Performance } from "@/components/performance";
import { CombinationLab } from "@/components/combination-lab";
import { SettingsPanel } from "@/components/settings-panel";
export const dynamic="force-dynamic";
export default async function Section({params}:{params:Promise<{section:string}>}) {
  const {section}=await params, items=upcoming(), past=history(), calendarUpcoming=upcoming(120), favoriteItems=[...calendarUpcoming,...past.filter(x=>!calendarUpcoming.some(i=>i.event.id===x.event.id))];
  if(section==="analyses"||section==="favoris") return <><Heading kicker="Centre d’analyse" title={section==="favoris"?"Mes favoris":"Analyses"} description={section==="favoris"?"Rencontres enregistrées sur cet appareil.":"Explorez les matchs du jour et du lendemain, filtrez par sport, championnat, marché, confiance ou disponibilité des cotes."}/><p className="analysis-data-freshness">Données chargées : {new Date(data.updatedAt).toLocaleString("fr-FR",{timeZone:"Africa/Porto-Novo"})} · {data.events.length.toLocaleString("fr-FR")} événements au total</p>{section==="favoris"&&<FavoriteEntities events={data.events}/>}<EventList items={section==="favoris"?favoriteItems:items} mode={section==="favoris"?"favorites":"all"} bookmakerOdds={data.bookmakerOdds??[]}/></>;
  if(section==="historique") return <><Heading kicker="Suivi public" title="Historique" description="Retrouvez tous les matchs terminés depuis le début des données disponibles, sans limite de durée."/><HistoryTable rows={past}/></>;
  if(section==="statistiques") return <><Heading kicker="Performance" title="Statistiques" description="Les taux portent uniquement sur les pronostics principaux réglés."/><Performance rows={past} externalTipCount={data.externalTips?.length??0}/></>;
  if(section==="combines") return <><Heading kicker="Sélections" title="Combinés" description="Jusqu’à dix combinés standards multi-marchés et des objectifs de cote 10, 20 et 30, calculés uniquement avec les cotes 1xBet disponibles."/><CombinationLab items={items} bookmakerOdds={data.bookmakerOdds??[]}/></>;
  if(section==="parametres") return <><Heading kicker="Préférences" title="Réglages" description="Personnalisez le thème, le confort de lecture, les rappels et les données enregistrées sur cet appareil."/><SettingsPanel/></>;
  if(section==="sources") return <><Heading kicker="Transparence" title="Sources de données" description="Supervision des fournisseurs, fraîcheur des collectes, couverture sportive et pronostics externes."/><SourcesDashboard providers={data.providers} tips={data.externalTips??[]} events={data.events} updatedAt={data.updatedAt}/></>;
  if(section==="a-propos") return <><Heading kicker="Méthode" title="Comment ça marche" description="MONEY propose des estimations statistiques gratuites et indépendantes."/>
    <div className="stack"><section className="panel"><h2>De la donnée à l’estimation</h2><p>Les résultats publics alimentent un modèle de buts et un classement Elo. Les modèles sont combinés pour estimer les issues. La confiance reflète la quantité de résultats disponibles et leur accord.</p></section>
    <section className="panel"><h2>Lire les probabilités</h2><p>Une probabilité de 60 % correspond à une estimation sur des événements comparables. Le score de confiance mesure la solidité des données. Les estimations de secours ont une confiance faible lorsque l’historique est limité.</p></section>
    <section className="panel"><h2>Jeu responsable · 18+</h2><p>Les pronostics ne garantissent aucun gain. Fixez des limites, ne cherchez jamais à récupérer une perte et ne misez pas d’argent nécessaire à vos dépenses. MONEY ne prend aucun pari.</p></section>
    <Link className="text-link" href="/sources">Consulter les sources →</Link></div></>;
  notFound();
}
