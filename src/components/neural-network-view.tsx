"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";


type ApprovedModel = {sport:string;name:string;observations:number;validationBrier:number;baselineBrier:number;inputSize:number;hiddenSize:number;outputSize:number};
type NeuralEventOption = {id:string;sport:string;competition:string;home:string;away:string;startsAt:string};
type NeuralInspectionData = {
  status:"active"|"waiting"; reason:string; sport:string;
  architecture?:{inputSize:number;hiddenSize:number;outputSize:number;classes:string[]};
  metrics?:{observations:number;validationBrier:number;baselineBrier:number;improvement:number};
  inputs?:{name:string;value:number}[];
  hidden?:{index:number;bias:number;activation:number;weights:number[];contributions:number[];signals:number[]}[];
  outputs?:{name:string;bias:number;logit:number;probability:number;weights:number[];contributions:number[];signals:number[]}[];
};

type Neuron = { id: string; title: string; detail: string; role: string; color: string; x: number; y: number };
const layers = [
  { title: "ENTRÉES", subtitle: "14 variables", x: 115, color: "#55a7ff", labels: [
    ["Forme domicile","Points gagnés par l'équipe à domicile sur ses derniers matchs."],
    ["Buts marqués","Moyenne de buts marqués par l'équipe à domicile."],
    ["Buts encaissés","Moyenne de buts concédés par l'équipe à domicile."],
    ["Échantillon domicile","Nombre de matchs récents utilisés pour mesurer la forme."],
    ["Forme extérieur","Points récents obtenus par l'équipe visiteuse."],
    ["Attaque extérieur","Moyenne de buts marqués par l'équipe visiteuse."],
    ["Défense extérieur","Moyenne de buts encaissés par l'équipe visiteuse."],
    ["Échantillon extérieur","Nombre de matchs récents utilisés pour mesurer la forme extérieure."],
    ["Différence de forme","Écart des points récents normalisés entre les équipes."],
    ["Différence d'attaque","Attaque domicile comparée à la défense adverse."],
    ["Différence de défense","Attaque visiteuse comparée à la défense domicile."],
    ["Confrontations directes","Part des confrontations favorables à l'équipe domicile."],
    ["Échantillon H2H","Nombre de confrontations directes disponibles."],
    ["Historique de ligue","Profondeur des résultats historiques de la compétition."]
  ] },
  { title: "COUCHE CACHÉE", subtitle: "8 neurones · tanh", x: 500, color: "#35c995", labels: Array.from({length:8},(_,i)=>["Neurone caché "+(i+1),"Combine plusieurs signaux pondérés. La fonction tanh transforme leur somme en activation non linéaire."] as const) },
  { title: "SORTIES", subtitle: "3 probabilités", x: 885, color: "#f1b85b", labels: [
    ["Issue domicile","Probabilité de l'issue associée à l'équipe à domicile (selon le sport)."],
    ["Issue extérieure","Probabilité de l'issue associée à l'équipe visiteuse."],
    ["Issue nulle","Sortie supplémentaire pour les sports où le match nul existe."]
  ] }
] as const;
const yAt = (i:number,n:number) => 48 + (i+1)*(350/(n+1));
const neurons: Neuron[] = layers.flatMap((layer,li)=>layer.labels.map((item,i)=>({
  id: li+"-"+i, title:item[0], detail:item[1], role:layer.title, color:layer.color,
  x:layer.x, y:yAt(i,layer.labels.length)
})));
const edges = layers.slice(0,-1).flatMap((layer,li) => layer.labels.flatMap((_,i) =>
  layers[li+1].labels.map((__,j)=>({x1:layer.x+14,y1:yAt(i,layer.labels.length),x2:layers[li+1].x-14,y2:yAt(j,layers[li+1].labels.length),key:li+"-"+i+"-"+j}))));

export function NeuralNetworkView({initialEventId=null,approvedModels=[],trainedAt=null}:{initialEventId?:string|null;approvedModels?:ApprovedModel[];trainedAt?:string|null}) {
  const [selected,setSelected]=useState<Neuron>(neurons[0]);
  const [rotation,setRotation]=useState({x:3,y:-9});
  const [dragging,setDragging]=useState(false);
  const [matchOptions,setMatchOptions]=useState<NeuralEventOption[]>([]);
  const [matchId,setMatchId]=useState("");
  const [inspection,setInspection]=useState<NeuralInspectionData|null>(null);
  const [inspectionLoading,setInspectionLoading]=useState(false);
  const [inspectionError,setInspectionError]=useState("");
  const [traceNode,setTraceNode]=useState("input-0");
  const drag=useRef<{x:number;y:number;rx:number;ry:number}|null>(null);
  const begin=(e:PointerEvent<HTMLDivElement>)=>{
    if((e.target as HTMLElement).closest("button")) return;
    drag.current={x:e.clientX,y:e.clientY,rx:rotation.x,ry:rotation.y};
    setDragging(true); e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move=(e:PointerEvent<HTMLDivElement>)=>{
    if(!drag.current) return;
    setRotation({x:Math.max(-55,Math.min(55,drag.current.rx+(e.clientY-drag.current.y)*.35)),y:Math.max(-65,Math.min(65,drag.current.ry+(e.clientX-drag.current.x)*.4))});
  };
  const end=()=>{drag.current=null;setDragging(false);};
  const reset=()=>setRotation({x:3,y:-9});

  useEffect(()=>{
    let cancelled=false;
    fetch("/api/v1/neural",{cache:"no-store"}).then(r=>{if(!r.ok)throw new Error("Impossible de charger les rencontres.");return r.json();})
      .then(d=>{if(cancelled)return;const rows=Array.isArray(d.events)?d.events:[];setMatchOptions(rows);if(initialEventId&&rows.some((row:NeuralEventOption)=>row.id===initialEventId))setMatchId(initialEventId);else if(rows[0])setMatchId(rows[0].id);})
      .catch(e=>{if(!cancelled)setInspectionError(e instanceof Error?e.message:"Erreur de chargement.");});
    return()=>{cancelled=true;};
  },[initialEventId]);
  useEffect(()=>{
    if(!matchId)return;
    let cancelled=false;setInspectionLoading(true);setInspectionError("");setInspection(null);
    fetch("/api/v1/neural?eventId="+encodeURIComponent(matchId),{cache:"no-store"})
      .then(r=>{if(!r.ok)throw new Error("Inspection indisponible.");return r.json();})
      .then(d=>{if(!cancelled)setInspection(d.inspection??null);})
      .catch(e=>{if(!cancelled)setInspectionError(e instanceof Error?e.message:"Erreur d'inspection.");})
      .finally(()=>{if(!cancelled)setInspectionLoading(false);});
    return()=>{cancelled=true;};
  },[matchId]);
  const traceNodes=inspection?.status==="active"?[
    ...(inspection.inputs??[]).map((n,i)=>({id:"input-"+i,kind:"Entrée",name:n.name,value:n.value,weights:[] as number[],contributions:[] as number[],signals:[] as number[],bias:null as number|null})),
    ...(inspection.hidden??[]).map(n=>({id:"hidden-"+n.index,kind:"Caché",name:"Neurone caché "+n.index,value:n.activation,weights:n.weights,contributions:n.contributions,signals:n.signals,bias:n.bias})),
    ...(inspection.outputs??[]).map((n,i)=>({id:"output-"+i,kind:"Sortie",name:n.name,value:n.probability,weights:n.weights,contributions:n.contributions,signals:n.signals,bias:n.bias}))
  ]:[];
  const activeTraceNode=traceNodes.find(n=>n.id===traceNode)??traceNodes[0];
  const displayLayers=inspection?.status==="active"&&inspection.inputs&&inspection.hidden&&inspection.outputs?[
    {title:"ENTRÉES",subtitle:inspection.inputs.length+" variables réelles",x:115,color:"#55a7ff",labels:inspection.inputs.map(node=>[node.name,"Valeur réellement transmise au réseau : "+node.value.toFixed(5)+"."] as const)},
    {title:"COUCHE CACHÉE",subtitle:inspection.hidden.length+" neurones · tanh",x:500,color:"#35c995",labels:inspection.hidden.map(node=>["Neurone caché "+node.index,"Activation réelle : "+node.activation.toFixed(5)+". Biais et connexions consultables dans le panneau de détail."] as const)},
    {title:"SORTIES",subtitle:inspection.outputs.length+" probabilités",x:885,color:"#f1b85b",labels:inspection.outputs.map(node=>[node.name,"Probabilité calculée : "+(node.probability*100).toFixed(2)+" %."] as const)}
  ]:layers;
  const displayNeurons:Neuron[]=displayLayers.flatMap((layer,li)=>layer.labels.map((item,i)=>({
    id:li+"-"+i,title:item[0],detail:item[1],role:layer.title,color:layer.color,x:layer.x,y:yAt(i,layer.labels.length)
  })));
  const displayEdges=displayLayers.slice(0,-1).flatMap((layer,li)=>layer.labels.flatMap((_,i)=>
    displayLayers[li+1].labels.map((__,j)=>({x1:layer.x+14,y1:yAt(i,layer.labels.length),x2:displayLayers[li+1].x-14,y2:yAt(j,displayLayers[li+1].labels.length),key:li+"-"+i+"-"+j}))));
  const selectedNeuron=displayNeurons.find(n=>n.id===selected.id)??displayNeurons[0];
  const selectNetworkNeuron=(neuron:Neuron,layerIndex:number,index:number)=>{
    setSelected(neuron);
    if(inspection?.status==="active")setTraceNode(layerIndex===0?"input-"+index:layerIndex===1?"hidden-"+(index+1):"output-"+index);
  };
  const selectTraceNode=(id:string)=>{
    setTraceNode(id);
    const [kind,indexText]=id.split("-");
    const index=Number(indexText)-(kind==="hidden"?1:0);
    const layerIndex=kind==="input"?0:kind==="hidden"?1:2;
    const neuron=displayNeurons.find(item=>item.id===layerIndex+"-"+index);
    if(neuron)setSelected(neuron);
  };



  return <div className="neural-page">
    <header className="neural-heading">
      <div><p className="eyebrow">LABORATOIRE D’INTELLIGENCE</p><h1>Réseau neuronal 3D interactif</h1><p className="lead">Faites pivoter le réseau, déplacez votre vue et sélectionnez chaque neurone pour comprendre son rôle.</p></div>
      <span className="neural-status"><i/> {inspection?.status==="active"&&inspection.architecture?"Modèle actif · "+inspection.architecture.inputSize+"–"+inspection.architecture.hiddenSize+"–"+inspection.architecture.outputSize:"Schéma pédagogique · 14–8–2/3"}</span>
    </header>

    <section className="neural-registry-card">
      <div className="neural-registry-head"><div><span className="neural-kicker">REGISTRE DES MODÈLES</span><h2>{approvedModels.length} challenger{approvedModels.length>1?"s":""} approuvé{approvedModels.length>1?"s":""}</h2><p>Les modèles ci-dessous ont franchi le contrôle chronologique indépendant. Les autres sports restent sur le moteur MONEY existant.</p></div><small>Entraînement : {trainedAt?trainedAt.replace("T"," ").slice(0,16)+" UTC":"non renseigné"}</small></div>
      <div className="neural-registry-list">
        {approvedModels.map(model=><div className="neural-registry-item" key={model.sport}><div><strong>{model.name}</strong><small>{model.inputSize}–{model.hiddenSize}–{model.outputSize} · {model.observations.toLocaleString("fr-FR")} observations</small></div><div><b>+{model.baselineBrier>0?((model.baselineBrier-model.validationBrier)/model.baselineBrier*100).toFixed(1):"0.0"} %</b><small>vs référence Brier</small></div></div>)}
      </div>
      <p className="neural-registry-note">Le challenger est mélangé à 15 % au moteur existant. Les améliorations affichées sont mesurées face à la référence de fréquence lissée sur le holdout, pas face à tous les résultats futurs.</p>
    </section>
    <section className="neural-stage-card">
      <div className="neural-stage-top"><div><span className="neural-kicker">MONEY NEURAL ENGINE</span><h2>{inspection?.status==="active"?"Explorez les "+displayNeurons.length+" neurones réels":"Explorez les "+displayNeurons.length+" neurones du schéma"}</h2></div><button className="neural-reset" onClick={reset}>Réinitialiser la vue</button></div>
      <div className={"neural-stage"+(dragging?" is-dragging":"")} onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} role="application" aria-label="Réseau neuronal interactif. Faire glisser pour tourner et sélectionner un neurone pour afficher son rôle.">
        <div className="neural-grid-floor"/>
        <div className="neural-cube" style={{transform:"rotateY("+rotation.y+"deg) rotateX("+rotation.x+"deg)"}}>
          <svg className="neural-wires" viewBox="0 0 1000 460" preserveAspectRatio="none" aria-hidden="true">
            {displayEdges.map(edge=><line key={edge.key} x1={edge.x1} y1={edge.y1} x2={edge.x2} y2={edge.y2} className="neural-wire"/>)}
          </svg>
          {displayLayers.map((layer,li)=><div className={"neural-layer neural-layer-"+li} key={layer.title} style={{left:(layer.x/10)+"%",transform:"translateX(-50%) translateZ("+([-105,0,105][li])+"px)"}}>
            <div className="neural-layer-label"><strong>{layer.title}</strong><small>{layer.subtitle}</small></div>
            {layer.labels.map((item,i)=>{
              const neuron=displayNeurons.find(n=>n.id===li+"-"+i)!;
              const active=selectedNeuron.id===neuron.id;
              return <button type="button" aria-label={"Examiner "+neuron.title} aria-pressed={active} className={"neural-node-wrap"+(active?" is-selected":"")} key={neuron.id} style={{top:(yAt(i,layer.labels.length)/4.6)+"%"}} onPointerDown={e=>e.stopPropagation()} onClick={()=>selectNetworkNeuron(neuron,li,i)}>
                <span className="neural-node" style={{"--node-color":layer.color} as CSSProperties}><i/></span>
                <span className="neural-node-label">{item[0]}</span>
              </button>;
            })}
          </div>)}
        </div>
        <div className="neural-drag-hint">↔ Faites glisser pour tourner le réseau</div>
      </div>
      <div className="neural-legend"><span><i className="input-dot"/> Variables historiques</span><span><i className="hidden-dot"/> Calculs internes</span><span><i className="output-dot"/> Probabilités finales</span></div>
    </section>
    <section className="neural-detail" aria-live="polite">
      <div className="neural-detail-icon" style={{"--detail-color":selectedNeuron.color} as CSSProperties}>●</div>
      <div className="neural-detail-copy"><span className="neural-kicker">{selectedNeuron.role} · NEURONE SÉLECTIONNÉ</span><h2>{selectedNeuron.title}</h2><p>{selectedNeuron.detail}</p><small>{selectedNeuron.role==="ENTRÉES"?"Variable fournie au réseau avant le calcul.":selectedNeuron.role==="COUCHE CACHÉE"?"Rôle théorique de la couche cachée ; les activations réelles sont affichées dans l’inspection d’une rencontre.":"Valeur probabiliste produite par la couche de sortie."}</small></div>
      <span className="neural-index">N° {displayNeurons.findIndex(n=>n.id===selectedNeuron.id)+1} / {displayNeurons.length}</span>
    </section>

    <section className="neural-trace-card">
      <div className="neural-trace-head"><div><span className="neural-kicker">CALCUL RÉEL · DONNÉES PRÉ-MATCH</span><h2>Suivre une prévision neurone par neurone</h2><p>Choisissez une rencontre programmée. Les valeurs ne sont affichées que si un challenger entraîné a réellement passé la validation MONEY.</p></div>
        <label className="neural-match-picker">Rencontre
          <select value={matchId} onChange={e=>setMatchId(e.target.value)} disabled={!matchOptions.length}>
            {matchOptions.length===0?<option value="">Aucune rencontre future disponible</option>:matchOptions.map(e=><option key={e.id} value={e.id}>{e.home} – {e.away} · {e.sport}</option>)}
          </select>
        </label>
      </div>
      {inspectionLoading?<p className="neural-muted">Calcul de l&apos;inspection…</p>:null}
      {inspectionError?<p className="neural-error">{inspectionError}</p>:null}
      {inspection?.status==="waiting"?<div className="neural-waiting"><strong>Pas encore de calcul neuronal réel pour cette rencontre</strong><p>{inspection.reason}</p><small>Le moteur MONEY continue d&apos;utiliser ses modèles validés. Aucune activation fictive n&apos;est affichée.</small></div>:null}
      {inspection?.status==="active"&&inspection.metrics?<>
        <div className="neural-live-metrics"><span><b>{inspection.architecture?.inputSize}–{inspection.architecture?.hiddenSize}–{inspection.architecture?.outputSize}</b> Architecture réelle</span><span><b>{inspection.metrics.observations}</b> observations</span><span><b>{inspection.metrics.validationBrier.toFixed(4)}</b> Brier validation</span><span><b>{(inspection.metrics.improvement*100).toFixed(1)} %</b> amélioration vs référence</span></div>
        <div className="neural-trace-columns">
          {(["Entrées","Couche cachée","Sorties"] as const).map((group,gi)=>{
            const items=gi===0?traceNodes.filter(n=>n.kind==="Entrée"):gi===1?traceNodes.filter(n=>n.kind==="Caché"):traceNodes.filter(n=>n.kind==="Sortie");
            return <div className="neural-trace-group" key={group}><h3>{group} <small>{items.length}</small></h3><div className="neural-trace-list">{items.map(n=><button key={n.id} className={activeTraceNode?.id===n.id?"selected":""} onClick={()=>selectTraceNode(n.id)}><span>{n.name}</span><b>{n.value.toFixed(4)}</b></button>)}</div></div>;
          })}
        </div>
        {activeTraceNode?<div className="neural-trace-detail"><div><span className="neural-kicker">{activeTraceNode.kind} SÉLECTIONNÉ</span><h3>{activeTraceNode.name}</h3><p>Valeur calculée : <b>{activeTraceNode.value.toFixed(6)}</b>{activeTraceNode.bias!==null?(" · biais "+activeTraceNode.bias.toFixed(6)):""}</p></div>
          {activeTraceNode.weights.length>0?<div className="neural-weight-list"><strong>Connexions entrantes · poids × signal</strong><div>{activeTraceNode.weights.map((w,i)=><span key={i}>w{i+1} {w.toFixed(5)} × signal {activeTraceNode.signals[i]?.toFixed(4)??"—"} = {activeTraceNode.contributions[i]?.toFixed(5)??"—"}</span>)}</div></div>:<small>Un neurone d&apos;entrée reçoit directement une variable issue des données historiques.</small>}
        </div>:null}
      </>:null}
    </section>

    <section className="neural-info-grid">
      <article className="neural-info-card"><span className="neural-info-number">01</span><h3>Entrées sportives</h3><p>Les données historiques décrivent la forme, l&apos;attaque, la défense et les confrontations.</p></article>
      <article className="neural-info-card"><span className="neural-info-number">02</span><h3>Calculs internes</h3><p>Dans un modèle entraîné, les neurones cachés combinent les entrées avec des poids appris. Les valeurs réelles sont affichées séparément lorsque le challenger est approuvé.</p></article>
      <article className="neural-info-card"><span className="neural-info-number">03</span><h3>Sorties probabilistes</h3><p>Les sorties donnent les probabilités de résultat (trois pour les sports avec nul, deux sinon), avant comparaison avec le moteur MONEY.</p></article>
    </section>
    <section className="neural-validation">
      <div><span className="neural-kicker">GARDE-FOU DE QUALITÉ</span><h2>Le réseau ne prend pas la main sans preuve</h2><p>Le challenger ne pèse que 15 % du résultat final. Il est activé seulement après au moins 200 observations et une amélioration d’au moins 2 % du Brier face à la référence de fréquence lissée, sur une validation chronologique indépendante.</p></div>
      <div className="neural-validation-state"><span className={"neural-state-dot"+(inspection?.status==="active"?" is-active":"")}/><strong>{inspection?.status==="active"?"Challenger approuvé · inspection réelle disponible":"En attente d’un modèle entraîné approuvé"}</strong><small>{inspection?.status==="active"?"Les poids et activations affichés proviennent du challenger validé pour la rencontre sélectionnée.":"La visualisation 3D reste pédagogique tant qu&apos;aucun challenger n'a passé les contrôles de validation."}</small></div>
    </section>
    <style jsx>{`
      .neural-page{display:grid;gap:18px;color:var(--text)}


      .neural-registry-card{background:var(--surface);border:1px solid var(--border);border-radius:18px;padding:18px;display:grid;gap:14px}
      .neural-registry-head{display:flex;justify-content:space-between;gap:14px;align-items:flex-start;flex-wrap:wrap}
      .neural-registry-head h2{font-size:1rem;margin:5px 0}.neural-registry-head p,.neural-registry-head>small,.neural-registry-note{font-size:.72rem;color:var(--muted);line-height:1.5;margin:0}
      .neural-registry-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
      .neural-registry-item{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:11px;background:var(--surface-2);border-radius:10px}
      .neural-registry-item>div{display:grid;gap:4px}.neural-registry-item strong{font-size:.78rem}.neural-registry-item small{font-size:.65rem;color:var(--muted)}.neural-registry-item>div:last-child{text-align:right}.neural-registry-item b{font-size:.9rem;color:#35b98b}
\n      .neural-trace-card{background:var(--surface);border:1px solid var(--border);border-radius:20px;padding:22px;display:grid;gap:18px}
      .neural-trace-head{display:flex;justify-content:space-between;align-items:flex-end;gap:18px;flex-wrap:wrap}
      .neural-trace-head h2{font-size:1.12rem;margin:6px 0}.neural-trace-head p{font-size:.8rem;color:var(--muted);max-width:620px;margin:0;line-height:1.5}
      .neural-match-picker{display:grid;gap:6px;font-size:.72rem;color:var(--muted);min-width:min(100%,280px)}
      .neural-match-picker select{background:var(--surface-2);color:var(--text);border:1px solid var(--border);border-radius:10px;padding:10px;max-width:100%}
      .neural-muted,.neural-error{font-size:.8rem;color:var(--muted)}.neural-error{color:#df7777}
      .neural-waiting{padding:16px;border-radius:13px;background:var(--surface-2)}.neural-waiting strong{font-size:.85rem}.neural-waiting p,.neural-waiting small{display:block;color:var(--muted);font-size:.78rem;line-height:1.5;margin:7px 0 0}
      .neural-live-metrics{display:flex;gap:10px;flex-wrap:wrap}.neural-live-metrics span{padding:10px 12px;background:var(--surface-2);border-radius:10px;font-size:.68rem;color:var(--muted)}.neural-live-metrics b{display:block;color:var(--text);font-size:1rem;margin-bottom:3px}
      .neural-trace-columns{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
      .neural-trace-group{min-width:0}.neural-trace-group h3{font-size:.8rem;margin:0 0 8px}.neural-trace-group h3 small{color:var(--muted)}
      .neural-trace-list{display:grid;gap:5px;max-height:260px;overflow:auto;padding-right:3px}
      .neural-trace-list button{display:flex;justify-content:space-between;gap:8px;align-items:center;text-align:left;background:var(--surface-2);border:1px solid transparent;border-radius:8px;padding:8px;color:var(--muted);font-size:.68rem;cursor:pointer}
      .neural-trace-list button b{color:var(--text);font-variant-numeric:tabular-nums}.neural-trace-list button.selected{border-color:#35b98b;color:var(--text)}
      .neural-trace-detail{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr);gap:16px;padding:15px;border:1px solid var(--border);border-radius:12px}
      .neural-trace-detail h3{font-size:.95rem;margin:5px 0}.neural-trace-detail p,.neural-trace-detail small{font-size:.75rem;color:var(--muted);margin:0;line-height:1.5}
      .neural-weight-list strong{font-size:.72rem}.neural-weight-list>div{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.neural-weight-list span{font:.65rem ui-monospace,monospace;background:var(--surface-2);padding:5px 7px;border-radius:6px;color:var(--muted)}

      .neural-heading{display:flex;justify-content:space-between;align-items:flex-end;gap:18px;flex-wrap:wrap}
      .neural-heading h1{font-size:clamp(1.8rem,4vw,2.55rem);letter-spacing:-.045em;margin:5px 0 8px}
      .neural-heading .lead{max-width:650px;margin:0;color:var(--muted);line-height:1.6}
      .neural-status{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--border);border-radius:999px;padding:9px 13px;font-size:.78rem;color:var(--muted);background:var(--surface)}
      .neural-status i,.neural-state-dot{width:8px;height:8px;border-radius:50%;background:#e3ad4f;box-shadow:0 0 0 4px #e3ad4f20}.neural-state-dot.is-active{background:#35c995;box-shadow:0 0 0 4px #35c99520}
      .neural-stage-card,.neural-info-card,.neural-validation,.neural-detail{background:var(--surface);border:1px solid var(--border);border-radius:20px;overflow:hidden}
      .neural-stage-top{display:flex;justify-content:space-between;align-items:center;padding:20px 22px 0;gap:12px}
      .neural-kicker{font-size:.68rem;letter-spacing:.14em;font-weight:800;color:var(--muted)}
      .neural-stage-top h2,.neural-validation h2{font-size:1.08rem;margin:6px 0 0;letter-spacing:-.02em}
      .neural-reset{border:1px solid var(--border);background:var(--surface-2);color:var(--text);border-radius:10px;padding:9px 12px;cursor:pointer;font-size:.76rem}
      .neural-stage{height:490px;position:relative;overflow:hidden;touch-action:none;cursor:grab;perspective:1100px;background:radial-gradient(ellipse at 50% 45%,#173c3820,transparent 62%),linear-gradient(145deg,#0b1725,#101f30 58%,#0b1926);margin:18px;border-radius:15px;isolation:isolate}
      .neural-stage.is-dragging{cursor:grabbing}
      .neural-grid-floor{position:absolute;inset:55% -10% -25%;transform:rotateX(66deg);transform-origin:top center;background-image:linear-gradient(#55a7ff19 1px,transparent 1px),linear-gradient(90deg,#55a7ff19 1px,transparent 1px);background-size:38px 38px;mask-image:linear-gradient(to bottom,black,transparent)}
      .neural-cube{position:absolute;inset:0;transform-style:preserve-3d;transition:transform .08s linear}
      .neural-wires{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}
      .neural-wire{stroke:#5caeac;stroke-width:1.05;opacity:.22;vector-effect:non-scaling-stroke}
      .neural-layer{position:absolute;top:0;bottom:0;width:1px;transform:translateX(-50%);transform-style:preserve-3d}
      .neural-layer-label{position:absolute;top:10px;left:50%;transform:translateX(-50%);text-align:center;white-space:nowrap;color:#e8f2fa;pointer-events:none}
      .neural-layer-label strong{display:block;font-size:.68rem;letter-spacing:.12em}
      .neural-layer-label small{display:block;color:#a8b9c9;font-size:.65rem;margin-top:4px}
      .neural-node-wrap{position:absolute;left:50%;transform:translate(-50%,-50%);display:flex;align-items:center;gap:11px;white-space:nowrap;border:0;background:transparent;padding:5px;cursor:pointer;color:inherit;border-radius:8px}
      .neural-node-wrap:focus-visible{outline:2px solid #fff;outline-offset:3px}
      .neural-node{width:17px;height:17px;flex:0 0 17px;border-radius:50%;display:grid;place-items:center;background:color-mix(in srgb,var(--node-color) 20%,#0d1b29);border:1px solid var(--node-color);box-shadow:0 0 12px color-mix(in srgb,var(--node-color) 60%,transparent),inset 0 0 8px color-mix(in srgb,var(--node-color) 50%,transparent)}
      .neural-node i{width:5px;height:5px;border-radius:50%;background:var(--node-color);box-shadow:0 0 8px var(--node-color)}
      .neural-node-label{font-size:.61rem;color:#b9c8d6;text-shadow:0 1px 4px #07111d}
      .neural-node-wrap.is-selected .neural-node{transform:scale(1.55);box-shadow:0 0 22px var(--node-color),0 0 0 5px color-mix(in srgb,var(--node-color) 20%,transparent)}
      .neural-node-wrap.is-selected .neural-node-label{color:white;font-weight:800}
      .neural-layer-0 .neural-node-wrap{flex-direction:row-reverse;transform:translate(-100%,-50%)}
      .neural-layer-2 .neural-node-label{color:#f5d9a5}
      .neural-drag-hint{position:absolute;bottom:12px;left:50%;transform:translateX(-50%);color:#a8b9c9;font-size:.68rem;pointer-events:none;white-space:nowrap}
      .neural-legend{display:flex;justify-content:center;gap:22px;flex-wrap:wrap;padding:0 15px 20px;color:var(--muted);font-size:.72rem}
      .neural-legend span{display:flex;align-items:center;gap:7px}.neural-legend i{width:8px;height:8px;border-radius:50%}
      .input-dot{background:#55a7ff}.hidden-dot{background:#35c995}.output-dot{background:#f1b85b}
      .neural-detail{display:flex;align-items:center;gap:15px;padding:18px 20px}
      .neural-detail-icon{color:var(--detail-color);font-size:2rem;text-shadow:0 0 18px var(--detail-color)}
      .neural-detail-copy{flex:1}.neural-detail-copy h2{font-size:1rem;margin:5px 0}.neural-detail-copy p{font-size:.82rem;color:var(--muted);margin:0 0 5px;line-height:1.55}.neural-detail-copy small{font-size:.7rem;color:var(--muted)}
      .neural-index{font-size:.7rem;color:var(--muted);white-space:nowrap}
      .neural-info-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
      .neural-info-card{padding:18px}.neural-info-number{font-size:.68rem;font-weight:800;color:#35b98b;letter-spacing:.12em}
      .neural-info-card h3{font-size:.95rem;margin:10px 0 7px}.neural-info-card p,.neural-validation p{font-size:.82rem;line-height:1.65;color:var(--muted);margin:0}
      .neural-validation{display:flex;justify-content:space-between;align-items:center;gap:24px;padding:22px}
      .neural-validation>div:first-child{max-width:620px}.neural-validation p{margin-top:9px}
      .neural-validation-state{max-width:300px;min-width:230px;display:grid;grid-template-columns:12px 1fr;gap:8px;align-items:center;padding:14px;border-radius:13px;background:var(--surface-2)}
      .neural-validation-state strong{font-size:.78rem}.neural-validation-state small{grid-column:2;color:var(--muted);font-size:.7rem;line-height:1.5}
      @media(max-width:760px){.neural-registry-list{grid-template-columns:1fr}.neural-trace-columns{grid-template-columns:1fr}.neural-trace-detail{grid-template-columns:1fr}.neural-stage{height:410px;margin:12px}.neural-cube{transform-origin:center}.neural-node-label{font-size:.52rem}.neural-layer-label strong{font-size:.57rem}.neural-layer-label small{font-size:.55rem}.neural-info-grid{grid-template-columns:1fr}.neural-validation{display:grid}.neural-validation-state{max-width:none;min-width:0}.neural-legend{gap:10px;font-size:.65rem}.neural-detail{align-items:flex-start}.neural-index{margin-left:auto}}
      @media(prefers-reduced-motion:reduce){.neural-cube{transition:none}}
    `}</style>
  </div>;
}
