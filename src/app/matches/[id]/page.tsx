import Link from "next/link";
import { notFound } from "next/navigation";
import { data } from "@/lib/money/data";
import { analyze, inspectNeuralNetwork, settle } from "@/lib/money/engine";
import { formatDate, percent, sports, type BookmakerOdd, type Pick } from "@/lib/money/types";
import { Heading, Confidence } from "@/components/money-ui";
import { FavoriteButton } from "@/components/favorite";
import { TeamLogo } from "@/components/team-logo";

const marketNames: Record<string,string> = {
  result:"1X2", double:"Double chance", total25:"Over / Under",
  btts:"Les deux équipes marquent", total:"Total", handicap:"Handicap"
};
const resultNames = (selection:string) =>
  selection==="home" ? "Victoire domicile" : selection==="draw" ? "Match nul" : selection==="away" ? "Victoire extérieur" : selection;


const normalize = (value:string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("fr").replace(/[^a-z0-9]+/g," ").trim();
function matchingOdd(event:{id:string;home:string;away:string}, pick:Pick, odds:BookmakerOdd[]) {
  const active=odds.filter(o=>o.eventId===event.id&&o.status==="active"&&Number.isFinite(o.odds)&&o.odds>1);
  const latest=(rows:BookmakerOdd[])=>[...rows].sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0];
  const wanted=normalize(pick.label), selection=normalize(pick.selection);
  const marketAliases:Record<string,string[]> = {
    result:["1x2","resultat du match","match winner","winner"],
    double:["double chance","double"],
    total25:["total buts","over under","total goals","total"],
    btts:["les deux equipes marquent","both teams to score","btts"],
    total:["total"],
    handicap:["handicap","spread"]
  };
  const marketRows=active.filter(o=>{
    const name=normalize(o.market);
    if(pick.market==="result") return o.marketId==="1" || marketAliases.result.some(alias=>name.includes(alias));
    if(/^marche\s*#?\d+$/.test(name)) return false;
    return (marketAliases[pick.market]??[]).some(alias=>name.includes(alias));
  });
  const exact=marketRows.filter(o=>{
    const label=normalize(o.selection);
    if(label===wanted||label===selection) return true;
    if(pick.market==="result" && o.marketId==="1") {
      const id=String(o.selectionId);
      return (pick.selection==="home"&&id==="1")||(pick.selection==="draw"&&id==="2")||(pick.selection==="away"&&id==="3");
    }
    const home=normalize(event.home), away=normalize(event.away);
    if(pick.market==="result") return (pick.selection==="home"&&label.includes(home))||(pick.selection==="away"&&label.includes(away))||(pick.selection==="draw"&&/(nul|draw|tie)/.test(label));
    if(pick.market==="total25" || pick.market==="total") {
      const line=Number(o.line);
      const lineOk=o.line==null||!Number.isFinite(line)||line===2.5||label.includes("2 5");
      return lineOk && ((pick.selection==="over"&&/(over|plus|plus de)/.test(label))||(pick.selection==="under"&&/(under|moins|moins de)/.test(label)));
    }
    if(pick.market==="btts") return pick.selection==="yes"?/(yes|oui|both teams|les deux)/.test(label):/(no|non|not|une equipe|au moins une)/.test(label);
    if(pick.market==="double") {
      const hasHome=label.includes(normalize(event.home)),hasAway=label.includes(normalize(event.away));
      return pick.selection==="home-draw" ? hasHome&&/(nul|draw)/.test(label) :
        pick.selection==="draw-away" ? hasAway&&/(nul|draw)/.test(label) :
        pick.selection==="home-away" ? hasHome&&hasAway : false;
    }
    return false;
  });
  return latest(exact);
}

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
  const neuralInspection=e.status==="scheduled"?inspectNeuralNetwork(e,data.events):null;
  const bookmakerOdds=Array.from(new Map(
    (data.bookmakerOdds??[]).filter(odd=>odd.eventId===id)
      .sort((a,b)=>Date.parse(a.updatedAt)-Date.parse(b.updatedAt))
      .map(odd=>[`${odd.marketId}|${odd.selectionId}|${odd.line??""}`,odd])
  ).values()).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
  const rankedPicks=p.picks.filter(x=>x.probability>0.46).sort((a,b)=>b.probability-a.probability);
  const detailedPicks=rankedPicks;
  const outcomes=(p.outcomes?.length ? p.outcomes : p.picks.filter(x=>x.market==="result").map(x=>({selection:x.selection,label:x.label,probability:x.probability}))).filter(x=>x.probability>0.46);
  const bestPick=detailedPicks[0]??(outcomes.length?{market:"result" as const,selection:outcomes[0].selection,label:outcomes[0].label,probability:outcomes[0].probability}:undefined);
  const bestOdd=bestPick?matchingOdd(e,bestPick,bookmakerOdds):undefined;
  const past=data.events.filter(x=>x.sport===e.sport&&x.competition===e.competition&&x.status==="finished"&&x.score&&Date.parse(x.startsAt)<Date.parse(e.startsAt)&&(x.home===e.home||x.away===e.home||x.home===e.away||x.away===e.away)).sort((a,b)=>Date.parse(b.startsAt)-Date.parse(a.startsAt)).slice(0,8);
  const finished=e.status==="finished"&&e.score;
  const scoreStatus=finished?"FT":e.status==="postponed"?"Reporté":"À venir";
  return <div className="match-detail-page">
    <Link href={"/sports/"+e.sport+"/"+e.competition} className="back-link">← {e.competitionName}</Link>
    <div className="match-detail-heading"><Heading kicker={sports[e.sport].name+" · "+e.competitionName} title="Fiche du match" description={formatDate(e)}/><FavoriteButton id={e.id}/></div>

    <section className="match-score-card">
      <div className="match-team"><TeamLogo team={e.home} competition={e.competitionName} sport={e.sport} size={68} logoUrl={e.homeLogo} lookup={true}/><strong>{e.home}</strong></div>
      <div className="match-score-center">
        <div className="match-score">{finished?e.score?.join(" – "):"VS"}</div>
        <span className="match-fulltime">{scoreStatus}</span>
        <span className="match-competition">{e.competitionName}</span>
      </div>
      <div className="match-team"><TeamLogo team={e.away} competition={e.competitionName} sport={e.sport} size={68} logoUrl={e.awayLogo} lookup={true}/><strong>{e.away}</strong></div>
    </section>

    {bestPick&&<section className="best-prediction-card" aria-label="Meilleure prédiction MONEY">
      <div className="detail-section-title">Meilleure prédiction MONEY</div>
      <div className="best-prediction-content">
        <span className="best-pick-label"><i className="prediction-dot"/>{marketNames[bestPick.market]??bestPick.market} · {bestPick.label}</span>
        <div className="best-prediction-meta"><strong>{percent(bestPick.probability)}</strong>{bestOdd&&<span className="prediction-odd">1xBet · {bestOdd.odds.toFixed(2)}</span>}</div>
      </div>
      <p className="best-prediction-note">Sélection ayant la probabilité estimée la plus élevée parmi les pronostics retenus au-dessus de 46 %. Elle est également détaillée dans la section ci-dessous.</p>
    </section>}

    <div className="match-detail-columns">
      <div className="stack">
        <section className="match-predictions-panel">
          <h2>Prédictions détaillées</h2>
          {outcomes.length>0&&<div className="prediction-group">
            <h3>1X2</h3>
            {outcomes.map((outcome)=>{const pick={market:"result" as const,selection:outcome.selection,label:outcome.label,probability:outcome.probability};const status=outcomeStatus(settle(e,pick));const odd=matchingOdd(e,pick,bookmakerOdds);return <div className="prediction-outcome" key={outcome.selection}>
              <div className="prediction-outcome-head"><span className={"prediction-choice "+(outcome.selection==="home"?"choice-home":outcome.selection==="draw"?"choice-draw":"choice-away")}><i className="prediction-dot"/>{resultNames(outcome.selection)}</span><span className="prediction-meta-inline"><b>{percent(outcome.probability)}</b>{odd&&<span className="prediction-odd">1xBet · {odd.odds.toFixed(2)}</span>}<span className={"result-badge "+status.tone}>{status.label}</span></span></div>
              <div className="prediction-progress-row"><div className="prediction-progress"><i style={{width:Math.max(0,Math.min(100,outcome.probability*100))+"%"}}/></div></div>
            </div>})}
          </div>}
          {detailedPicks.some(x=>x.market!=="result")&&<div className="prediction-group">
            <h3>Autres marchés</h3>
            {detailedPicks.filter(x=>x.market!=="result").map(pick=>{const status=outcomeStatus(settle(e,pick));const odd=matchingOdd(e,pick,bookmakerOdds);return <div className="prediction-outcome" key={pick.market+"-"+pick.selection+"-"+pick.label}>
              <div className="prediction-outcome-head"><span className="prediction-choice choice-market"><i className="prediction-dot"/>{marketNames[pick.market]??pick.market} · {pick.label}</span><span className="prediction-meta-inline"><b>{percent(pick.probability)}</b>{odd&&<span className="prediction-odd">1xBet · {odd.odds.toFixed(2)}</span>}<span className={"result-badge "+status.tone}>{status.label}</span></span></div>
              <div className="prediction-progress-row"><div className="prediction-progress"><i style={{width:Math.max(0,Math.min(100,pick.probability*100))+"%"}}/></div></div>
            </div>})}
          </div>}
          {!outcomes.length&&!detailedPicks.length&&<p className="muted">Aucune prédiction ne dépasse actuellement 46 % pour cette rencontre.</p>}
          <div className="prediction-model-footer"><Confidence prediction={p}/><p>{p.explanation}</p></div>
          {neuralInspection?.status==="active"&&<section className="panel neural-match-trace">
            <div className="detail-section-title">Inspection réelle du réseau neuronal</div>
            <p>Diagnostic calculé à la demande avec le modèle approuvé actuel. Il ne modifie pas la prévision archivée. Validation chronologique : {neuralInspection.metrics.observations} observations, Brier {neuralInspection.metrics.validationBrier.toFixed(4)} contre {neuralInspection.metrics.baselineBrier.toFixed(4)} pour la référence, amélioration {(neuralInspection.metrics.improvement*100).toFixed(2)} %. Le challenger ne contribue qu’à hauteur de 15 %.</p>
            <details><summary>Variables d’entrée ({neuralInspection.inputs.length})</summary>
              {neuralInspection.inputs.map(input=><div className="market-row" key={input.name}><span>{input.name}</span><b>{input.value.toFixed(5)}</b></div>)}
            </details>
            <details><summary>Neurones cachés ({neuralInspection.hidden.length})</summary>
              {neuralInspection.hidden.map(node=><details key={node.index}><summary>Neurone {node.index} · activation {node.activation.toFixed(5)}</summary>
                <p>Biais : {node.bias.toFixed(6)}</p>
                {node.weights.map((weight,index)=><div className="market-row" key={index}><span>Entrée {index+1} · signal {node.signals[index].toFixed(5)} · poids {weight.toFixed(5)}</span><b>{node.contributions[index].toFixed(5)}</b></div>)}
              </details>)}
            </details>
            <details><summary>Neurones de sortie ({neuralInspection.outputs.length})</summary>
              {neuralInspection.outputs.map(node=><details key={node.name}><summary>{node.name} · {(node.probability*100).toFixed(2)} %</summary>
                <p>Logit : {node.logit.toFixed(6)} · biais : {node.bias.toFixed(6)}</p>
                {node.weights.map((weight,index)=><div className="market-row" key={index}><span>Neurone caché {index+1} · signal {node.signals[index].toFixed(5)} · poids {weight.toFixed(5)}</span><b>{node.contributions[index].toFixed(5)}</b></div>)}
              </details>)}
            </details>
            <Link href={"/intelligence?eventId="+encodeURIComponent(id)}>Ouvrir le réseau neuronal 3D pour cette rencontre →</Link>
          </section>}
          {neuralInspection?.status==="waiting"&&<p className="muted">{neuralInspection.reason}</p>}
          {<Link href={"/intelligence?eventId="+encodeURIComponent(id)}>Explorer le réseau neuronal 3D de cette rencontre →</Link>}
          {p.warnings?.length?<section className="notice"><strong>Qualité des données : {p.dataQuality==="good"?"bonne":p.dataQuality==="medium"?"moyenne":"limitée"}</strong><ul>{p.warnings.map((warning,i)=><li key={i}>{warning}</li>)}</ul></section>:null}
        </section>
        <section className="panel"><h2>Forme récente</h2>{past.length?past.map(x=><div className="market-row" key={x.id}><span>{x.home} — {x.away}</span><b>{x.score?.join(" – ")}</b></div>):<p className="muted">Historique insuffisant pour ces équipes.</p>}</section>
      </div>
      <div className="stack">

      </div>
    </div>
  </div>;
}
