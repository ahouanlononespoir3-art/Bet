"use client";

import {useMemo,useState} from "react";
import Link from "next/link";
import type {ExternalTip,MoneyEvent,Provider} from "@/lib/money/types";
import {sports,percent} from "@/lib/money/types";

type Props={providers:Provider[];tips:ExternalTip[];events:MoneyEvent[];updatedAt:string};
const stateLabel:Record<Provider["state"],string>={ok:"Disponible au dernier relevé",limited:"Quota atteint",error:"Erreur au dernier relevé",disabled:"Non configurée"};
const sportNames=(values:string[])=>values.map(value=>sports[value as keyof typeof sports]?.name??value).join(", ");
const publicPredictionSources=[
 {name:"Forebet",detail:"Pronostics statistiques et probabilités — principalement football, avec d’autres sports.",url:"https://www.forebet.com/football-predictions?lang=en"},
 {name:"SportyTrader",detail:"Pronostics éditoriaux et analyses sur plusieurs sports.",url:"https://www.sportytrader.com/pronostics/"},
 {name:"Rue des Joueurs",detail:"Pronostics et analyses football, tennis, basket, rugby et autres sports.",url:"https://www.ruedesjoueurs.com/component/content/category/408-football.html"},
];

export function SourcesDashboard({providers,tips,events,updatedAt}:Props){
 const [query,setQuery]=useState("");
 const [state,setState]=useState("all");
 const eventMap=useMemo(()=>new Map(events.map(event=>[event.id,event])),[events]);
 const freshness=Date.parse(updatedAt),ageHours=Number.isFinite(freshness)?Math.max(0,(Date.now()-freshness)/3600000):Infinity;
 const externalProviders=providers.filter(provider=>provider.id.startsWith("external-"));
 const regularProviders=providers.filter(provider=>!provider.id.startsWith("external-")&&!provider.id.includes("budget"));
 const available=regularProviders.filter(provider=>provider.state==="ok").length;
 const errors=regularProviders.filter(provider=>provider.state==="error").length;
 const totalRows=regularProviders.reduce((sum,provider)=>sum+provider.count,0);
 const sourceNames=[...new Set(tips.map(tip=>tip.source))];
 const sportsWithData=[...new Set(events.map(event=>event.sport))];
 const filtered=providers.filter(provider=>{
  const matches=(provider.name+" "+provider.detail+" "+provider.id).toLocaleLowerCase("fr").includes(query.trim().toLocaleLowerCase("fr"));
  return matches&&(state==="all"||provider.state===state);
 });
 return <div className="sources-dashboard">
  <section className="sources-freshness panel">
   <div><span className="eyebrow">État des données</span><h2>{ageHours>24?"Données potentiellement anciennes":"Dernière collecte connue"}</h2><p className="muted">Instantané du {Number.isFinite(freshness)?new Date(freshness).toLocaleString("fr-FR",{timeZone:"Africa/Porto-Novo"}):"date inconnue"} · cette page ne lance pas un test réseau en direct.</p></div>
   <span className={"sources-freshness-badge "+(ageHours>24?"warning":"good")}>{ageHours>24?"À actualiser":"Horodaté"}</span>
  </section>
  <div className="sources-metrics">
   <div className="panel"><small>Fournisseurs disponibles</small><strong>{available}/{regularProviders.length}</strong></div>
   <div className="panel"><small>Fournisseurs en erreur</small><strong>{errors}</strong></div>
   <div className="panel"><small>Lignes déclarées reçues</small><strong>{totalRows.toLocaleString("fr-FR")}</strong></div>
   <div className="panel"><small>Sports présents</small><strong>{sportsWithData.length}</strong></div>
  </div>
  <section className="panel sources-external">
   <div className="sources-section-head"><div><span className="eyebrow">Agrégation indépendante</span><h2>Pronostics externes</h2><p className="muted">Les collecteurs consultent les pages publiques autorisées de Forebet, SportyTrader et Rue des Joueurs, ainsi que les imports JSON configurés. Les conseils éditoriaux sont conservés séparément ; seuls les pronostics 1X2 structurés et normalisés peuvent contribuer au vote du modèle MONEY.</p></div><span className={"pill "+(tips.length?"sources-pill-on":"")}>{tips.length?"Conseils reçus":"Aucun conseil apparié"}</span></div>
   <div className="sources-external-stats"><div><strong>{tips.length}</strong><small>pronostics appariés</small></div><div><strong>{sourceNames.length}</strong><small>sources distinctes</small></div><div><strong>{externalProviders.filter(p=>p.id.startsWith("external-json-")&&p.state==="ok").length}</strong><small>flux JSON distants joignables</small></div></div>
   {tips.length?<div className="sources-tip-list">{tips.slice(0,30).map((tip,index)=>{const event=eventMap.get(tip.eventId);return <article key={tip.eventId+"|"+tip.source+"|"+tip.market+"|"+index}><div><strong>{tip.source}</strong><small>{event?event.home+" — "+event.away:"Rencontre non retrouvée"} · {tip.market.toUpperCase()}</small><b>{tip.label||tip.selection}</b>{tip.url?<a className="text-link" href={tip.url} target="_blank" rel="noreferrer">Consulter la source ↗</a>:null}{event?<Link className="text-link" href={"/matches/"+event.id}>Fiche du match →</Link>:null}</div><strong>{tip.probability===null?"Probabilité non fournie":percent(tip.probability)}</strong></article>})}</div>:<div className="sources-empty"><strong>Aucun pronostic externe vérifié dans le dernier instantané.</strong><p>Les collecteurs des trois sites publics sont intégrés. Lors de la dernière collecte, aucun conseil n’a pu être extrait puis associé sans ambiguïté à une rencontre. Consulte les statuts Forebet, SportyTrader et Rue des Joueurs dans la liste des fournisseurs pour connaître le résultat de chaque tentative. Les imports JSON manuel ou distant restent disponibles en complément si tu disposes d’un flux structuré.</p><p>Un conseil éditorial dont le marché ou la sélection ne peut pas être identifié avec certitude est ignoré plutôt que transformé en pronostic 1X2. MONEY n’invente aucun conseil et ne contourne pas les protections d’accès.</p><a className="text-link" href="https://github.com/ahouanlononespoir3-art/sportpredict-ai/blob/main/docs/PRONOSTICS-EXTERNES.md" target="_blank" rel="noreferrer">Guide d’intégration des pronostics externes ↗</a></div>}
  </section>
  <section className="panel">
   <div className="sources-section-head"><div><h2>Fournisseurs de données</h2><p className="muted">Statuts enregistrés lors de la dernière collecte, pas des vérifications réseau en temps réel.</p></div><span className="pill">{providers.length} entrées</span></div>
   <div className="sources-controls"><input aria-label="Rechercher une source" placeholder="Rechercher une source…" value={query} onChange={event=>setQuery(event.target.value)}/><select aria-label="Filtrer les sources par état" value={state} onChange={event=>setState(event.target.value)}><option value="all">Tous les états</option><option value="ok">Disponibles</option><option value="limited">Quota atteint</option><option value="error">En erreur</option><option value="disabled">Non configurées</option></select></div>
   <div className="sources-provider-list">{filtered.map(provider=><article className="sources-provider" key={provider.id}><div className="sources-provider-top"><div><strong>{provider.url?<a href={provider.url} target="_blank" rel="noreferrer">{provider.name} ↗</a>:provider.name}</strong><small>{provider.id}</small></div><span className={"pill status-"+provider.state}>{stateLabel[provider.state]}</span></div><p>{provider.detail}</p><div className="sources-provider-foot"><span>{provider.count.toLocaleString("fr-FR")} lignes reçues</span><span>Contrôlé : {Number.isFinite(Date.parse(provider.checkedAt))?new Date(provider.checkedAt).toLocaleString("fr-FR",{timeZone:"Africa/Porto-Novo"}):"inconnu"}</span></div></article>)}</div>
   {!filtered.length?<p className="muted">Aucune source ne correspond à ces filtres.</p>:null}
  </section>
  <section className="panel"><h2>Modèles statistiques</h2><p className="muted">Poisson et Elo sont des modèles internes de MONEY, pas des pronostiqueurs externes. Les pronostics externes 1X2 structurés et normalisés peuvent contribuer au vote pondéré. Les conseils éditoriaux extraits des pages publiques restent affichés séparément et ne sont jamais convertis artificiellement en résultat 1X2.</p><p className="muted">Sports avec rencontres dans l’instantané : {sportNames(sportsWithData)}.</p></section>
 </div>;
}
