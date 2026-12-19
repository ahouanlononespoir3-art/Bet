import Link from "next/link";
import { notFound } from "next/navigation";
import { data } from "@/lib/money/data";
import { analyze, settle } from "@/lib/money/engine";
import { formatDate, percent, sports } from "@/lib/money/types";
import { Heading, Confidence } from "@/components/money-ui";
import { FavoriteButton } from "@/components/favorite";
export const dynamic="force-dynamic";
export default async function Match({params}:{params:Promise<{id:string}>}) {
  const {id}=await params, e=data.events.find(x=>x.id===id);
  if(!e) notFound();
  const p=data.forecasts.find(x=>x.eventId===id)??analyze(e,data.events);
  const past=data.events.filter(x=>x.sport===e.sport&&x.competition===e.competition&&x.status==="finished"&&x.score&&Date.parse(x.startsAt)<Date.parse(e.startsAt)&&(x.home===e.home||x.away===e.home||x.home===e.away||x.away===e.away)).sort((a,b)=>Date.parse(b.startsAt)-Date.parse(a.startsAt)).slice(0,8);
  return <><Link href={"/sports/"+e.sport+"/"+e.competition} className="back-link">← {e.competitionName}</Link>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"start"}}><Heading kicker={sports[e.sport].name+" · "+e.competitionName} title={e.home+" — "+e.away} description={formatDate(e)+(e.score?" · Score "+e.score.join(" – "):"")}/><FavoriteButton id={e.id}/></div>
    <div className="detail-grid"><div className="stack"><section className="panel"><h2>Pronostics</h2>
      {p.picks.map((pick,i)=><div className="market-row" key={pick.market}><span><small>{["Résultat principal","Double chance","Total de buts","Les deux marquent","Total de points","Handicap"][["result","double","total25","btts","total","handicap"].indexOf(pick.market)]}</small><strong>{pick.label}</strong><small>{i===0?"Choix de résultat le plus probable":"Marché complémentaire"} · Cote indisponible</small></span><b>{percent(pick.probability)}</b></div>)}
      <Confidence prediction={p}/><p className="muted">{p.explanation}</p><p className="muted">État du résultat principal · {{win:"Gagné",loss:"Perdu",pending:"En attente",void:"Annulé"}[settle(e,p.picks[0])]}</p></section>
      <section className="panel"><h2>Forme récente</h2>{past.length?past.map(x=><div className="market-row" key={x.id}><span>{x.home} — {x.away}</span><b>{x.score?.join(" – ")}</b></div>):<p className="muted">Historique insuffisant pour ces équipes.</p>}</section></div>
      <div className="stack"><section className="panel"><h2>Comparateur</h2><p className="muted">Accord entre modèles ou sources de pronostics disponibles.</p>
        {p.votes.length?p.votes.map(v=><div key={v.source} className="market-row"><span>{v.source}</span><b>{{home:e.home,draw:"Nul",away:e.away}[v.selection]??v.selection}</b></div>):<p className="muted">Aucun avis externe reçu. Accord entre modèles statistiques uniquement.</p>}
        <p className="muted">Accord avec le choix principal · {p.agreement===null?"indisponible":percent(p.agreement)}</p>
      </section><section className="panel"><h2>Provenance</h2><p>{e.sources.join(" · ")}</p><p className="muted">Sources de résultats, actualisées lors des collectes.</p><Link href="/sources" className="text-link">Voir les sources →</Link></section></div></div></>;
}
