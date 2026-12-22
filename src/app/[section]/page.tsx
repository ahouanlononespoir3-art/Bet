import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { data, upcoming, history } from "@/lib/money/data";
import { Heading } from "@/components/money-ui";
import { SourcesDashboard } from "@/components/sources-dashboard";
import { EventList } from "@/components/event-list";
import { FavoriteEntities } from "@/components/favorite-entities";
import { HistoryTable, Performance } from "@/components/performance";
import { CombinationLab } from "@/components/combination-lab";
import { SettingsPanel } from "@/components/settings-panel";
export const revalidate=300;
const seo:Record<string,{title:string;description:string}>={
  analyses:{title:"Analyses sportives",description:"Consultez les pronostics MONEY du jour et du lendemain, les probabilités estimées et les niveaux de confiance."},
  favoris:{title:"Mes favoris",description:"Retrouvez les équipes, compétitions et rencontres sportives que vous avez enregistrées."},
  historique:{title:"Historique des pronostics",description:"Consultez les pronostics MONEY terminés, leurs résultats et les rencontres archivées."},
  statistiques:{title:"Statistiques de performance",description:"Analysez les taux de réussite des pronostics MONEY par sport, championnat, marché et période."},
  combines:{title:"Combinés sportifs",description:"Explorez les combinaisons de pronostics et les objectifs de cotes disponibles dans MONEY."},
  parametres:{title:"Réglages",description:"Personnalisez l’affichage, les notifications et les préférences locales de MONEY."},
  sources:{title:"Sources de données sportives",description:"Consultez les fournisseurs sportifs, la fraîcheur des données et la provenance des pronostics."},
  "a-propos":{title:"À propos de MONEY",description:"Découvrez la méthode, les données, les limites et les principes de transparence de MONEY."}
};
export async function generateMetadata({params}:{params:Promise<{section:string}>}):Promise<Metadata>{
  const {section}=await params, page=seo[section];
  if(!page) return {};
  const path="/"+section;
  return {title:page.title,description:page.description,alternates:{canonical:path},openGraph:{type:"website",title:page.title,description:page.description,url:path},twitter:{card:"summary",title:page.title,description:page.description}};
}
export default async function Section({params}:{params:Promise<{section:string}>}) {
  const {section}=await params;
  if(section==="analyses"||section==="favoris") {
    const items=upcoming();
    const calendarUpcoming=section==="favoris"?upcoming(120):[];
    const past=section==="favoris"?history():[];
    const favoriteItems=[...calendarUpcoming,...past.filter(x=>!calendarUpcoming.some(i=>i.event.id===x.event.id))];
    return <><Heading kicker="Centre d’analyse" title={section==="favoris"?"Mes favoris":"Analyses"} description={section==="favoris"?"Rencontres enregistrées sur cet appareil.":"Explorez les matchs du jour et du lendemain, filtrez par sport, championnat, marché, confiance ou disponibilité des cotes."}/><p className="analysis-data-freshness">Données chargées : {new Date(data.updatedAt).toLocaleString("fr-FR",{timeZone:"Africa/Porto-Novo"})} · {data.events.length.toLocaleString("fr-FR")} événements au total</p>{section==="favoris"&&<FavoriteEntities events={data.events}/>}<EventList items={section==="favoris"?favoriteItems:items} mode={section==="favoris"?"favorites":"all"} bookmakerOdds={data.bookmakerOdds??[]}/></>;
  }
  if(section==="historique") return <><Heading kicker="Suivi public" title="Historique" description="Retrouvez tous les matchs terminés depuis le début des données disponibles, sans limite de durée."/><HistoryTable rows={history()}/></>;
  if(section==="statistiques") {
    const past=history();
    const compactRows=past.map(({event,prediction,outcome})=>({
      event:{id:event.id,sport:event.sport,competitionName:event.competitionName,startsAt:event.startsAt,score:event.score,status:event.status,home:event.home,away:event.away},
      prediction:{confidence:prediction.confidence,picks:prediction.picks.map(({market,selection,label,probability})=>({market,selection,label,probability})),votes:prediction.votes.map(({source,selection,weight})=>({source,selection,weight}))},
      outcome
    }));
    return <><Heading kicker="Performance" title="Statistiques" description="Les taux portent uniquement sur les pronostics principaux réglés."/><Performance rows={compactRows} externalTipCount={data.externalTips?.length??0}/></>;
  }
  if(section==="combines") return <><Heading kicker="Sélections" title="Combinés" description="Jusqu’à dix combinés standards multi-marchés et des objectifs de cote 10, 20 et 30, calculés uniquement avec les cotes disponibles."/><CombinationLab items={upcoming()} bookmakerOdds={data.bookmakerOdds??[]} results={data.events}/></>;
  if(section==="parametres") return <><Heading kicker="Préférences" title="Réglages" description="Personnalisez le thème, le confort de lecture, les rappels et les données enregistrées sur cet appareil."/><SettingsPanel/></>;
  if(section==="sources") return <><Heading kicker="Transparence" title="Sources de données" description="Supervision des fournisseurs, fraîcheur des collectes, couverture sportive et pronostics externes."/><SourcesDashboard providers={data.providers} tips={data.externalTips??[]} records={data.publicSourceData??[]} events={data.events} updatedAt={data.updatedAt}/></>;
  if(section==="a-propos") return <><Heading kicker="Transparence & méthode" title="À propos de MONEY" description="Comprendre le fonctionnement, les estimations, les données utilisées et les limites de la plateforme."/>
    <div className="stack">
      <section className="panel"><span className="eyebrow">Notre mission</span><h2>Le sport expliqué par les données</h2><p>MONEY est une plateforme gratuite d’information et d’analyse sportive. Elle rassemble des calendriers, résultats, statistiques, cotes publiquement accessibles et estimations afin d’aider à lire les rencontres. MONEY n’est ni un bookmaker, ni un opérateur de jeux et ne prend aucun pari à la place de ses utilisateurs.</p><p>Les données et fonctionnalités disponibles dépendent des fournisseurs, de leurs quotas et de la couverture de chaque compétition. Une discipline peut donc être affichée sans que toutes ses ligues ou statistiques soient disponibles.</p></section>
      <section className="panel"><span className="eyebrow">Chaîne de traitement</span><h2>Comment une analyse est produite</h2><ol className="about-steps"><li><strong>Collecte.</strong> Les résultats, calendriers et autres données proviennent des fournisseurs répertoriés dans l’onglet Sources.</li><li><strong>Normalisation.</strong> Les noms d’équipes, compétitions, dates, heures et marchés sont rapprochés pour éviter de comparer des événements différents.</li><li><strong>Contrôle.</strong> Les données manquantes, anciennes ou incohérentes peuvent réduire la qualité de l’analyse.</li><li><strong>Estimation.</strong> Les modèles statistiques internes exploitent les informations disponibles. Pour le football, le projet documente notamment les approches de Poisson et Elo ; la disponibilité et la profondeur des modèles varient selon le sport.</li><li><strong>Présentation.</strong> Les probabilités, le niveau de confiance et les avertissements sont affichés séparément.</li></ol></section>
      <section className="panel"><span className="eyebrow">Couverture sportive</span><h2>Sports pris en charge</h2><div className="about-sports"><span>⚽ Football</span><span>🏀 Basketball</span><span>🎾 Tennis</span><span>⚾ Baseball</span><span>🏒 Hockey sur glace</span><span>🏈 Football américain</span><span>🏉 Football australien</span><span>🏉 Rugby</span><span>🏐 Volleyball</span><span>🏓 Tennis de table</span><span>🤾 Handball</span></div><p className="muted">La prise en charge technique d’un sport ne garantit pas la présence de matchs, de statistiques détaillées ou de pronostics pour chaque compétition et chaque journée.</p></section>
      <section className="panel"><span className="eyebrow">Comprendre les chiffres</span><h2>Probabilité et confiance ne veulent pas dire la même chose</h2><p><strong>Probabilité estimée :</strong> estimation chiffrée de la possibilité d’une sélection selon les données et le modèle disponibles. Par exemple, 60 % signifie que le modèle estime cette issue à 0,60 ; ce n’est ni une certitude, ni une promesse de réussite.</p><p><strong>Niveau de confiance :</strong> appréciation distincte de la solidité des éléments qui soutiennent l’estimation. Il dépend notamment de la quantité et de la qualité des données, de leur fraîcheur et de leur cohérence. Une probabilité élevée peut donc être accompagnée d’une confiance faible si les données sont limitées.</p><p><strong>Meilleur pronostic :</strong> la sélection mise en avant est celle qui présente la probabilité estimée la plus élevée parmi les choix comparés pour la rencontre. Cela ne signifie pas qu’elle est sans risque.</p></section>
      <section className="panel"><span className="eyebrow">Données et cotes</span><h2>Disponibilité des informations</h2><p>Les cotes ne sont affichées que lorsqu’elles sont effectivement disponibles pour une rencontre. Elles peuvent évoluer, être suspendues ou ne plus être proposées. Une cote affichée n’est pas une recommandation de mise.</p></section>
      <section className="panel"><span className="eyebrow">Limites</span><h2>Une estimation peut se tromper</h2><ul className="about-list"><li>Les modèles ne connaissent pas tous les événements imprévus : blessure de dernière minute, composition, météo, décision arbitrale ou changement tactique.</li><li>Les historiques peuvent être incomplets, déséquilibrés ou de fraîcheur variable.</li><li>Les compétitions peu couvertes peuvent produire des estimations moins robustes.</li><li>Les probabilités sont des estimations, pas des fréquences garanties ni des résultats certains.</li><li>Les performances passées ne garantissent pas les performances futures.</li></ul><p>MONEY ne garantit aucun gain financier et ne remplace pas votre propre jugement.</p></section>
      <section className="panel"><span className="eyebrow">Vie privée</span><h2>Données et confidentialité</h2><p>MONEY utilise des données sportives provenant de sources publiques ou de fournisseurs connectés. Certaines préférences de navigation, comme les favoris et les réglages d’affichage, sont conservées dans le stockage local de votre navigateur lorsque cette fonction est utilisée. Elles peuvent être exportées ou réinitialisées depuis Réglages.</p><p>Le stockage local reste sur l’appareil et le navigateur utilisés ; il peut disparaître si vous effacez leurs données. N’y enregistrez pas d’informations sensibles. Les données techniques nécessaires au fonctionnement et à l’hébergement peuvent également être traitées par les services utilisés pour publier le site.</p></section>
      <section className="panel"><span className="eyebrow">Conditions d’utilisation</span><h2>Utilisation responsable</h2><p>En utilisant MONEY, vous reconnaissez que les contenus sont fournis à titre informatif et éducatif, sans conseil financier ou garantie de résultat. Vous devez vérifier les informations auprès des sources d’origine avant toute décision. L’accès aux données de tiers reste soumis aux conditions de leurs fournisseurs.</p><p>La plateforme est destinée aux adultes. Si vous choisissez de parier en dehors de MONEY, respectez la législation applicable dans votre pays, fixez à l’avance une limite que vous pouvez perdre et ne cherchez jamais à récupérer vos pertes. Ne misez jamais l’argent nécessaire à vos besoins essentiels.</p><p><strong>18+ · Jouez de manière responsable.</strong> En cas de perte de contrôle, arrêtez de jouer et recherchez une aide locale adaptée.</p></section>
      <section className="panel"><span className="eyebrow">Aide & assistance</span><h2>Signaler un problème</h2><p>Pour signaler un bug, une donnée incorrecte ou proposer une amélioration, utilisez le dépôt public du projet. N’y publiez aucune donnée personnelle, identifiant ou information confidentielle.</p><a className="text-link" href="https://github.com/ahouanlononespoir3-art/sportpredict-ai/issues" target="_blank" rel="noreferrer">Ouvrir le suivi des problèmes sur GitHub ↗</a><p className="muted">Version de l’application : 0.1.0 · Interface en français · Fuseau horaire d’affichage : Africa/Porto-Novo.</p></section>
      <p className="muted about-disclaimer">MONEY est un outil d’analyse sportive indépendant. Les marques, compétitions et fournisseurs cités restent la propriété de leurs détenteurs respectifs.</p>
    </div></>;
  notFound();
}
