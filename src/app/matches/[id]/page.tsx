import Link from "next/link";
import { notFound } from "next/navigation";
import { data } from "@/lib/money/data";
import { analyze, settle } from "@/lib/money/engine";
import { formatDate, percent, sports } from "@/lib/money/types";
import { Heading, Confidence } from "@/components/money-ui";
import { FavoriteButton } from "@/components/favorite";
import { TeamLogo } from "@/components/team-logo";

const marketNames: Record<string,string> = {
  result:"1X2", double:"Double chance", total25:"Over / Under",
  btts:"Les deux équipes marquent", total:"Total", handicap:"Handicap"
};
const resultNames = (selection:string) =>
  selection==="home" ? "Victoire domicile" : selection==="draw" ? "Match nul" : selection==="away" ? "Victoire extérieur" : selection;

function outcomeStatus(status:string) {
  if(status==="win") return {label:"Réussi",tone:"won"};
  if(status==="loss") return {label:"Manqué",tone:"lost"};
  if(status==="void") return {label:"Annulé",tone:"void"};
  return {label:"En attente",tone:"pending"};
}
export const revalidate=300;
export async function generateMetadata({params}:{params:Promise<{id:string}>}) {
  const {id}=await params, event=data.events.find(x=>x.id===id);
  if(!event) return {};
  const title=event.home+" – "+event.away+" | Pronostic et analyse";
  const description="Analyse du match "+event.home+" contre "+event.away+", "+event.competitionName+". Probabilités estimées et niveau de confiance sur MONEY.";
  const path="/matches/"+encodeURIComponent(id);
  return {title,description,alternates:{canonical:path},openGraph:{type:"website",title,description,url:path},twitter:{card:"summary",title,description}};
}
export default async function Match({params}:{params:Promise<{id:string}>}) {
  const {id}=await params, e=data.events.find(x=>x.id===id);
  if(!e) notFound();
  const p=data.forecasts.find(x=>x.eventId===id)??analyze(e,data.events);
  const externalTips=(data.externalTips??[]).filter(t=>t.eventId===id);
  const bookmakerOdds=Array.from(new Map(
    (data.bookmakerOdds??[]).filter(odd=>odd.eventId===id)
      .sort((a,b)=>Date.parse(a.updatedAt)-Date.parse(b.updatedAt))
      .map(odd=>[`${odd.marketId}|${odd.selectionId}|${odd.line??""}`,odd])
  ).values()).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
  const rankedPicks=[...p.picks].sort((a,b)=>b.probability-a.probability);
  const best=rankedPicks[0]??p.picks[0];
  const topPicks=rankedPicks.slice(0,4);
  const outcomes=p.outcomes?.length ? p.outcomes : p.picks.filter(x=>x.market==="result").map(x=>({selection:x.selection,label:x.label,probability:x.probability}));
  const past=data.events.filter(x=>x.sport===e.sport&&x.competition===e.competition&&x.status==="finished"&&x.score&&Date.parse(x.startsAt)<Date.parse(e.startsAt)&&(x.home===e.home||x.away===e.home||x.home===e.away||x.away===e.away)).sort((a,b)=>Date.parse(b.startsAt)-Date.parse(a.startsAt)).slice(0,8);
  const finished=e.status==="finished"&&e.score;
  const scoreStatus=finished?"FT":e.status==="postponed"?"Reporté":"À venir";
  const bestStatus=outcomeStatus(settle(e,best));
  return <div className="match-detail-page">
    <Link href={"/sports/"+e.sport+"/"+e.competition} className="back-link">← {e.competitionName}</Link>
    <div className="match-detail-heading"><Heading kicker={sports[e.sport].name+" · "+e.competitionName} title="Fiche du match" description={formatDate(e)}/><FavoriteButton id={e.id}/></div>

    <section className="match-score-card">
      <div className="match-team"><TeamLogo team={e.home} competition={e.competitionName} sport={e.sport} size={68}/><strong>{e.home}</strong></div>
      <div className="match-score-center">
        <div className="match-score">{finished?e.score?.join(" – "):"VS"}</div>
        <span className="match-fulltime">{scoreStatus}</span>
        <span className="match-competition">{e.competitionName}</span>
      </div>
      <div className="match-team"><TeamLogo team={e.away} competition={e.competitionName} sport={e.sport} size={68}/><strong>{e.away}</strong></div>
    </section>

    <section className="best-prediction-card">
      <div className="detail-section-title">Meilleure prédiction</div>
      <div className="best-prediction-content">
        <span className="best-pick-label"><i className="prediction-dot green"/> {best.label}</span>
        <span className={"result-badge "+bestStatus.tone}>{bestStatus.label}</span>
      </div>
      <div className="best-prediction-meta"><span>Probabilité estimée</span><strong>{percent(best.probability)}</strong></div>
    </section>

    <section className="top-predictions-card">
      <h2>Top prédictions</h2>
      <div className="top-predictions-grid">
        {topPicks.map((pick)=>{const status=outcomeStatus(settle(e,pick));return <article className="top-prediction-tile" key={pick.market}>
          <span>{marketNames[pick.market]??pick.market}</span><strong>{pick.label}</strong>
          <div className="top-tile-bottom"><b>{percent(pick.probability)}</b><span className={"result-badge "+status.tone}>{status.label}</span></div>
        </article>})}
      </div>
    </section>

    <div className="match-detail-columns">
      <div className="stack">
        <section className="match-predictions-panel">
          <h2>Prédictions détaillées</h2>
          <div className="prediction-group">
            <h3>1X2</h3>
            {outcomes.map((outcome)=>{const status=outcomeStatus(settle(e,{market:"result",selection:outcome.selection,label:outcome.label,probability:outcome.probability}));return <div className="prediction-outcome" key={outcome.selection}>
              <div className="prediction-outcome-head"><span className={"prediction-choice "+(outcome.selection==="home"?"choice-home":outcome.selection==="draw"?"choice-draw":"choice-away")}><i className="prediction-dot"/>{resultNames(outcome.selection)}</span><span className={"result-badge "+status.tone}>{status.label}</span></div>
              <div className="prediction-progress-row"><div className="prediction-progress"><i style={{width:Math.max(0,Math.min(100,outcome.probability*100))+"%"}}/></div><strong>{percent(outcome.probability)}</strong></div>
            </div>})}
          </div>
          <div className="prediction-group">
            <h3>Autres marchés</h3>
            {p.picks.filter(x=>x.market!=="result").map(pick=>{const status=outcomeStatus(settle(e,pick));return <div className="prediction-outcome" key={pick.market}>
              <div className="prediction-outcome-head"><span className="prediction-choice choice-market"><i className="prediction-dot"/>{marketNames[pick.market]??pick.market} · {pick.label}</span><span className={"result-badge "+status.tone}>{status.label}</span></div>
              <div className="prediction-progress-row"><div className="prediction-progress"><i style={{width:Math.max(0,Math.min(100,pick.probability*100))+"%"}}/></div><strong>{percent(pick.probability)}</strong></div>
            </div>})}
          </div>
          <div className="prediction-model-footer"><Confidence prediction={p}/><p>{p.explanation}</p></div>
          {p.warnings?.length?<section className="notice"><strong>Qualité des données : {p.dataQuality==="good"?"bonne":p.dataQuality==="medium"?"moyenne":"limitée"}</strong><ul>{p.warnings.map((warning,i)=><li key={i}>{warning}</li>)}</ul></section>:null}
        </section>
        <section className="panel"><h2>Forme récente</h2>{past.length?past.map(x=><div className="market-row" key={x.id}><span>{x.home} — {x.away}</span><b>{x.score?.join(" – ")}</b></div>):<p className="muted">Historique insuffisant pour ces équipes.</p>}</section>
      </div>
      <div className="stack">
        <section className="panel"><h2>Comparateur des sources</h2><p className="muted">Avis des modèles MONEY et des pronostiqueurs externes.</p>
          {p.votes.length?p.votes.map(v=><div key={v.source} className="market-row"><span>{v.source}</span><b>{{home:e.home,draw:"Nul",away:e.away}[v.selection]??v.selection}</b></div>):<p className="muted">Aucun avis externe reçu.</p>}
          <p className="muted">Accord avec le choix principal · {p.agreement===null?"indisponible":percent(p.agreement)}</p>
        </section>
        <section className="panel"><h2>Cotes 1xBet</h2>
          <p className="muted">Cotes décimales publiques 1xBet. La probabilité implicite affichée est brute et inclut la marge du bookmaker; elle ne remplace pas l’estimation MONEY.</p>
          {bookmakerOdds.length?bookmakerOdds.slice(0,100).map(odd=><div className="market-row" key={odd.id}><span><small>{odd.market}{odd.line? " · "+odd.line:""}</small><strong>{odd.selection}</strong><small>{new Date(odd.updatedAt).toLocaleString("fr-FR",{timeZone:"Africa/Porto-Novo"})} · probabilité implicite brute {percent(1/odd.odds)}</small></span><b>{odd.odds.toFixed(2)}</b></div>):<p className="muted">Aucune cote 1xBet reçue pour ce match lors de la dernière collecte.</p>}
        </section>
        <section className="panel"><h2>Pronostics externes</h2>
          {externalTips.length?externalTips.map((tip,i)=><div className="market-row" key={i}><span><small>{tip.market.toUpperCase()} · {tip.source}</small><strong>{tip.label||tip.selection}</strong><small>{tip.publishedAt?"Publié le "+new Date(tip.publishedAt).toLocaleString("fr-FR"):"Date de publication non communiquée"}</small>{tip.url?<a className="text-link" href={tip.url} target="_blank" rel="noreferrer">Voir la source ↗</a>:null}</span><b>{tip.probability===null?"—":percent(tip.probability)}</b></div>):<p className="muted">Aucun pronostic externe vérifié pour cette rencontre. Les flux configurés apparaîtront ici après la prochaine collecte.</p>}
        </section>
        <section className="panel"><h2>Provenance des données</h2><p>{e.sources.join(" · ")}</p><p className="muted">Sources de résultats et données du match.</p><Link href="/sources" className="text-link">Voir les sources →</Link></section>
      </div>
    </div>
  </div>;
}
