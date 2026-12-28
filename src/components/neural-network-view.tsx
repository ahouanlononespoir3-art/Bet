"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";

type Neuron = { id: string; title: string; detail: string; role: string; color: string; x: number; y: number };
type NeuralDiagnostics = {
  status:string;
  events:{id:string;sport:string;competition:string;home:string;away:string;startsAt:string}[];
  event:{id:string;sport:string;competition:string;home:string;away:string;startsAt:string}|null;
  trace:{inputs:{name:string;value:number}[];hidden:{activation:number;contributions:number[]}[];outputs:{selection:string;probability:number;contributions:number[]}[]}|null;
  note:string;
};
type NeuralRegistry = {
  trainedAt: string | null;
  summary: { sportsEvaluated?: number; approvedChallengers?: number; note?: string };
  models: { key:string; sport:string; status:string; observations:number; trainingObservations:number; tuningObservations:number; validationObservations:number; validationBrier:number|null; baselineBrier:number|null; improvement:number|null; architecture:{type?:string;inputSize?:number;hiddenSize?:number;classes?:string[]}|null }[];
};
const layers = [
  { title: "ENTRÉES", subtitle: "14 variables", x: 115, color: "#55a7ff", labels: [
    ["Forme domicile","Points gagnés par l'équipe à domicile sur ses derniers matchs."],
    ["Buts marqués","Moyenne de buts marqués par l'équipe à domicile."],
    ["Buts encaissés","Moyenne de buts concédés par l'équipe à domicile."],
    ["Échantillon domicile","Nombre de matchs récents utilisés pour mesurer la forme."],
    ["Forme extérieur","Points récents obtenus par l'équipe visiteuse."],
    ["Attaque extérieur","Moyenne de buts marqués par l'équipe visiteuse."],
    ["Défense extérieur","Moyenne de buts encaissés par l'équipe visiteuse."],
    ["Échantillon extérieur","Nombre de matchs récents utilisés pour mesurer la forme de l'équipe visiteuse."],
    ["Différence de forme","Écart du taux de points récents entre domicile et extérieur."],
    ["Attaque domicile / défense extérieure","Attaque récente de l'équipe à domicile comparée aux buts concédés par l'adversaire."],
    ["Attaque extérieure / défense domicile","Attaque récente de l'équipe visiteuse comparée aux buts concédés par le domicile."],
    ["Taux H2H domicile","Part des confrontations directes gagnées par l'équipe à domicile, avec 0,5 pour un nul."],
    ["Échantillon H2H","Nombre de confrontations directes disponibles, normalisé sur huit matchs."],
    ["Profondeur historique","Volume de résultats antérieurs disponibles dans la compétition, plafonné à 100."]
  ] },
  { title: "COUCHE CACHÉE", subtitle: "jusqu’à 16 neurones · tanh", x: 500, color: "#35c995", labels: Array.from({length:16},(_,i)=>["Neurone caché "+(i+1),"Combine plusieurs signaux pondérés. La fonction tanh transforme leur somme en activation non linéaire."] as const) },
  { title: "SORTIES", subtitle: "2 ou 3 probabilités", x: 885, color: "#f1b85b", labels: [
    ["Victoire domicile","Probabilité estimée que l'équipe à domicile gagne."],
    ["Match nul (si applicable)","Troisième sortie utilisée uniquement pour les sports où un match nul est possible."],
    ["Victoire extérieur","Probabilité estimée que l'équipe visiteuse gagne."]
  ] }
] as const;
const yAt = (i:number,n:number) => 48 + (i+1)*(350/(n+1));
const neurons: Neuron[] = layers.flatMap((layer,li)=>layer.labels.map((item,i)=>({
  id: li+"-"+i, title:item[0], detail:item[1], role:layer.title, color:layer.color,
  x:layer.x, y:yAt(i,layer.labels.length)
})));
export function NeuralNetworkView() {
  const [selected,setSelected]=useState<Neuron>(neurons[0]);
  const [registry,setRegistry]=useState<NeuralRegistry|null>(null);
  const [diagnostics,setDiagnostics]=useState<NeuralDiagnostics|null>(null);
  const [selectedEventId,setSelectedEventId]=useState("");
  const [registryLoading,setRegistryLoading]=useState(true);
  useEffect(()=>{
    let active=true;
    setRegistryLoading(true);
    setDiagnostics(null);
    const endpoint=selectedEventId
      ? "/api/intelligence/neural?eventId="+encodeURIComponent(selectedEventId)
      : "/api/intelligence/neural";
    fetch(endpoint,{cache:"no-store"})
      .then(response=>response.ok?response.json():Promise.reject(new Error("registry unavailable")))
      .then(data=>{if(active){setRegistry(data.registry as NeuralRegistry);setDiagnostics(data as NeuralDiagnostics);}})
      .catch(()=>{if(active){setRegistry(null);setDiagnostics(null);}})
      .finally(()=>{if(active)setRegistryLoading(false);});
    return()=>{active=false;};
  },[selectedEventId]);
  const [rotation,setRotation]=useState({x:3,y:-9});
  const [dragging,setDragging]=useState(false);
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
  const selectedLayer=Number(selected.id.split("-")[0]);
  const selectedNeuronIndex=Number(selected.id.split("-")[1]);
  const trace=diagnostics?.trace;
  const visibleLabels=layers.map((layer,li)=>{
    if(li===1 && trace)return layer.labels.slice(0,trace.hidden.length);
    if(li===2){
      const outputCount=trace?.outputs.length??(diagnostics?.event&&!["football","australian-football","rugby","handball"].includes(diagnostics.event.sport)?2:3);
      return outputCount===2?[layer.labels[0],layer.labels[2]]:layer.labels;
    }
    return layer.labels;
  });
  const visibleEdges=visibleLabels.slice(0,-1).flatMap((source,pair)=>
    source.flatMap((_,i)=>visibleLabels[pair+1].map((__,j)=>({
      pair,from:i,to:j,
      x1:layers[pair].x+14,y1:yAt(i,source.length),
      x2:layers[pair+1].x-14,y2:yAt(j,visibleLabels[pair+1].length),
      key:pair+"-"+i+"-"+j
    }))));
  const selectedTraceValue=trace
    ? selectedLayer===0 ? trace.inputs[selectedNeuronIndex]?.value
      : selectedLayer===1 ? trace.hidden[selectedNeuronIndex]?.activation
      : trace.outputs[selectedNeuronIndex]?.probability
    : undefined;
  const visibleHiddenCount=trace?.hidden.length??16;
  const visibleOutputCount=trace?.outputs.length??(diagnostics?.event&&!["football","australian-football","rugby","handball"].includes(diagnostics.event.sport)?2:3);
  const selectedNeuronNumber=selectedLayer===0?selectedNeuronIndex+1
    :selectedLayer===1?14+selectedNeuronIndex+1
    :14+visibleHiddenCount+selectedNeuronIndex+1;
  const visibleNeuronCount=14+visibleHiddenCount+visibleOutputCount;
  const selectedTraceContributions=(trace && selectedLayer===1
    ? trace.hidden[selectedNeuronIndex]?.contributions
        .map((value,index)=>({name:trace.inputs[index]?.name??"Entrée",value}))
        .sort((a,b)=>Math.abs(b.value)-Math.abs(a.value)).slice(0,3)
    : trace && selectedLayer===2
      ? trace.outputs[selectedNeuronIndex]?.contributions
          .map((value,index)=>({name:"Neurone caché "+(index+1),value}))
          .sort((a,b)=>Math.abs(b.value)-Math.abs(a.value)).slice(0,3)
      : []) ?? [];
  return <div className="neural-page">
    <header className="neural-heading">
      <div><p className="eyebrow">LABORATOIRE D’INTELLIGENCE</p><h1>Réseau neuronal 3D interactif</h1><p className="lead">Faites pivoter le réseau, déplacez votre vue et sélectionnez chaque neurone pour comprendre son rôle.</p></div>
      <span className="neural-status"><i/> {trace ? "Réseau approuvé : 14 — "+trace.hidden.length+" — "+trace.outputs.length : "Architecture candidate : 14 entrées · 8/16 cachés · sorties selon le sport"}</span>
    </header>
    <section className="neural-stage-card">
      <div className="neural-stage-top"><div><span className="neural-kicker">MONEY NEURAL ENGINE</span><h2>Explorez les neurones du modèle sélectionné</h2></div><button className="neural-reset" onClick={reset}>Réinitialiser la vue</button></div>
      <div className={"neural-stage"+(dragging?" is-dragging":"")} onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} role="application" aria-label="Réseau neuronal interactif. Faire glisser pour tourner et sélectionner un neurone pour afficher son rôle.">
        <div className="neural-grid-floor"/>
        <div className="neural-cube" style={{transform:"rotateY("+rotation.y+"deg) rotateX("+rotation.x+"deg)"}}>
          {[0,1].map(pair=><svg key={pair} className="neural-wires" style={{transform:"translateZ("+([-52.5,52.5][pair])+"px)"}} viewBox="0 0 1000 460" preserveAspectRatio="none" aria-hidden="true">
            {visibleEdges.filter(edge=>edge.pair===pair).map(edge=>{
              const connected=selectedLayer===0 ? pair===0&&edge.from===selectedNeuronIndex
                : selectedLayer===1 ? (pair===0&&edge.to===selectedNeuronIndex)||(pair===1&&edge.from===selectedNeuronIndex)
                : pair===1&&edge.to===selectedNeuronIndex;
              return <line key={edge.key} x1={edge.x1} y1={edge.y1} x2={edge.x2} y2={edge.y2} className={"neural-wire"+(connected?" is-active":"")}/>;
            })}
          </svg>)}
          {layers.map((layer,li)=><div className={"neural-layer neural-layer-"+li} key={layer.title} style={{left:(layer.x/10)+"%",transform:"translateX(-50%) translateZ("+([-105,0,105][li])+"px)"}}>
            <div className="neural-layer-label"><strong>{layer.title}</strong><small>{layer.subtitle}</small></div>
            {visibleLabels[li].map((item,i)=>{
              const neuron:Neuron={id:li+"-"+i,title:item[0],detail:item[1],role:layer.title,color:layer.color,x:layer.x,y:yAt(i,visibleLabels[li].length)};
              const active=selected.id===neuron.id;
              return <button type="button" aria-label={"Examiner "+neuron.title} aria-pressed={active} className={"neural-node-wrap"+(active?" is-selected":"")} key={neuron.id} style={{top:(yAt(i,visibleLabels[li].length)/4.6)+"%"}} onPointerDown={e=>e.stopPropagation()} onClick={()=>setSelected(neuron)}>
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
      <div className="neural-detail-icon" style={{"--detail-color":selected.color} as CSSProperties}>●</div>
      <div className="neural-detail-copy"><span className="neural-kicker">{selected.role} · NEURONE SÉLECTIONNÉ</span><h2>{selected.title}</h2><p>{selected.detail}</p><small>{selected.role==="ENTRÉES"?"Variable fournie au réseau avant le calcul.":selected.role==="COUCHE CACHÉE"?"Activation interne issue des poids appris par rétropropagation.":"Valeur probabiliste produite par la couche de sortie."}</small>
        {selectedTraceValue!==undefined&&<div className="neural-live-value"><strong>{selectedLayer===2?"Sortie du réseau (avant mélange MONEY)":selectedLayer===1?"Activation tanh réelle":"Valeur d’entrée réelle"} : {selectedLayer===2?(selectedTraceValue*100).toFixed(2)+" %":selectedTraceValue.toFixed(5)}</strong>
          {selectedTraceContributions.length>0&&<div className="neural-contributors"><span>Contributions principales :</span>{selectedTraceContributions.map(item=><span key={item.name}>{item.name} ({item.value>=0?"+":""}{item.value.toFixed(4)})</span>)}</div>}
        </div>}
      </div>
      <span className="neural-index">N° {selectedNeuronNumber} / {visibleNeuronCount}</span>
    </section>
    <section className="neural-info-grid">
      <article className="neural-info-card"><span className="neural-info-number">01</span><h3>Entrées sportives</h3><p>Les données historiques décrivent la forme, l&apos;attaque, la défense et les confrontations.</p></article>
      <article className="neural-info-card"><span className="neural-info-number">02</span><h3>Calculs internes</h3><p>Les neurones cachés combinent les entrées avec des poids optimisés par l&apos;apprentissage.</p></article>
      <article className="neural-info-card"><span className="neural-info-number">03</span><h3>Sorties probabilistes</h3><p>Les sorties donnent les probabilités de résultat (trois pour les sports avec nul, deux sinon), avant comparaison avec le moteur MONEY.</p></article>
    </section>
    <section className="neural-validation">
      <div><span className="neural-kicker">GARDE-FOU DE QUALITÉ</span><h2>Le réseau ne prend pas la main sans preuve</h2><p>Le challenger contribue aux prévisions seulement après validation chronologique indépendante, avec au moins 200 observations et un score de Brier suffisamment meilleur que la référence.</p></div>
      <div className="neural-validation-state"><span className="neural-state-dot"/><strong>{trace?"Modèle entraîné approuvé · calcul réel disponible":"En attente d’un modèle approuvé pour ce sport"}</strong><small>{trace?"Les activations affichées proviennent du réseau entraîné et validé sur un test chronologique indépendant. Le moteur MONEY le combine prudemment à hauteur de 15 %.":"La visualisation décrit l’architecture candidate ; aucune activation fictive n’est affichée."}</small></div>
    </section>
    <section className="neural-registry">
      <div className="neural-live-match">
        <span className="neural-kicker">TRACE D’UN MATCH À VENIR</span>
        <select className="neural-event-select" aria-label="Choisir un match à analyser" value={selectedEventId || diagnostics?.event?.id || ""} onChange={event=>{setSelected(neurons[0]);setSelectedEventId(event.target.value);}}>
          {(diagnostics?.events??[]).map(event=><option key={event.id} value={event.id}>{event.home} – {event.away} · {event.sport} · {new Date(event.startsAt).toLocaleString("fr-FR")}</option>)}
        </select>
        {diagnostics?.event
          ? <strong>{diagnostics.event.home} – {diagnostics.event.away} · {diagnostics.event.competition}</strong>
          : <strong>Aucun match futur disponible dans le snapshot.</strong>}
        <p>{diagnostics?.note??"Chargement des diagnostics…"}</p>
      </div>
      <div className="neural-registry-heading"><div><span className="neural-kicker">ÉTAT RÉEL DE L’APPRENTISSAGE</span><h2>Modèles entraînés et validation indépendante</h2></div><span className="neural-registry-count">{registry?.summary.approvedChallengers ?? 0} challenger(s) approuvé(s)</span></div>
      {registryLoading ? <p className="neural-registry-empty">Lecture du registre des modèles…</p> : !registry ? <p className="neural-registry-empty">Le registre des modèles n’est pas accessible pour le moment. Aucun résultat d’apprentissage n’est supposé.</p> : registry.models.length===0 ? <p className="neural-registry-empty">Aucun modèle candidat enregistré. Le moteur MONEY continue d’utiliser ses modèles de référence. L’entraînement ne sera affiché comme réussi qu’après une évaluation sur une période de test chronologique indépendante.</p> : <div className="neural-model-list">
        {registry.models.map(model=><article className="neural-model-row" key={model.key}>
          <div><strong>{model.sport}</strong><small>{model.architecture ? `MLP tanh · ${model.architecture.inputSize} entrées · ${model.architecture.hiddenSize} neurones cachés · ${model.architecture.classes?.length ?? "?"} sorties` : "Architecture non disponible"}</small></div>
          <span className={"neural-model-status "+(model.status==="challenger-approved"?"approved":"pending")}>{model.status==="challenger-approved"?"Approuvé":model.status==="challenger-rejected"?"Rejeté":"Données insuffisantes"}</span>
          <div className="neural-model-metrics"><span>{model.observations} matchs observés</span>{model.validationBrier!==null&&<span>Brier test : {model.validationBrier.toFixed(4)}</span>}{model.baselineBrier!==null&&<span>Référence : {model.baselineBrier.toFixed(4)}</span>}{model.improvement!==null&&<span>Écart : {(model.improvement*100).toFixed(2)}%</span>}</div>
        </article>)}
      </div>}
      {registry?.trainedAt&&<small className="neural-registry-date">Dernier entraînement enregistré : {new Date(registry.trainedAt).toLocaleString("fr-FR")}</small>}
    </section>
    <style jsx>{`
      .neural-page{display:grid;gap:18px;color:var(--text)}
      .neural-heading{display:flex;justify-content:space-between;align-items:flex-end;gap:18px;flex-wrap:wrap}
      .neural-heading h1{font-size:clamp(1.8rem,4vw,2.55rem);letter-spacing:-.045em;margin:5px 0 8px}
      .neural-heading .lead{max-width:650px;margin:0;color:var(--muted);line-height:1.6}
      .neural-status{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--border);border-radius:999px;padding:9px 13px;font-size:.78rem;color:var(--muted);background:var(--surface)}
      .neural-status i,.neural-state-dot{width:8px;height:8px;border-radius:50%;background:#e3ad4f;box-shadow:0 0 0 4px #e3ad4f20}
      .neural-stage-card,.neural-info-card,.neural-validation,.neural-detail,.neural-registry{background:var(--surface);border:1px solid var(--border);border-radius:20px;overflow:hidden}
      .neural-stage-top{display:flex;justify-content:space-between;align-items:center;padding:20px 22px 0;gap:12px}
      .neural-kicker{font-size:.68rem;letter-spacing:.14em;font-weight:800;color:var(--muted)}
      .neural-stage-top h2,.neural-validation h2{font-size:1.08rem;margin:6px 0 0;letter-spacing:-.02em}
      .neural-reset{border:1px solid var(--border);background:var(--surface-2);color:var(--text);border-radius:10px;padding:9px 12px;cursor:pointer;font-size:.76rem}
      .neural-stage{height:490px;position:relative;overflow:hidden;touch-action:none;cursor:grab;perspective:1100px;background:radial-gradient(ellipse at 50% 45%,#173c3820,transparent 62%),linear-gradient(145deg,#0b1725,#101f30 58%,#0b1926);margin:18px;border-radius:15px;isolation:isolate}
      .neural-stage.is-dragging{cursor:grabbing}
      .neural-grid-floor{position:absolute;inset:55% -10% -25%;transform:rotateX(66deg);transform-origin:top center;background-image:linear-gradient(#55a7ff19 1px,transparent 1px),linear-gradient(90deg,#55a7ff19 1px,transparent 1px);background-size:38px 38px;mask-image:linear-gradient(to bottom,black,transparent)}
      .neural-cube{position:absolute;inset:0;transform-style:preserve-3d;transition:transform .08s linear}
      .neural-wires{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;transform-style:preserve-3d}
      .neural-wire{stroke:#5caeac;stroke-width:1.05;opacity:.12;vector-effect:non-scaling-stroke}.neural-wire.is-active{stroke:#b7ffe5;stroke-width:2.5;opacity:.95;filter:drop-shadow(0 0 3px #35c995)}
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
      .neural-registry{padding:20px}.neural-live-match{padding:13px 14px;margin-bottom:18px;border:1px solid var(--border);border-radius:13px;background:var(--surface-2)}.neural-event-select{display:block;width:100%;max-width:620px;margin-top:8px;padding:9px 11px;border:1px solid var(--border);border-radius:9px;background:var(--surface);color:var(--text);font:inherit;font-size:.76rem}.neural-live-match strong{display:block;margin-top:6px;font-size:.86rem}.neural-live-match p{font-size:.73rem;line-height:1.5;color:var(--muted);margin:6px 0 0}.neural-live-value{margin-top:9px;padding:10px 12px;border-radius:10px;background:var(--surface-2);font-size:.75rem}.neural-live-value strong{color:var(--text)}.neural-contributors{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px;color:var(--muted)}.neural-contributors span{font-size:.68rem}.neural-registry-heading{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.neural-registry-heading h2{font-size:1.05rem;margin:6px 0 0}.neural-registry-count{font-size:.75rem;color:var(--muted);background:var(--surface-2);padding:8px 11px;border-radius:999px}.neural-registry-empty{font-size:.82rem;line-height:1.6;color:var(--muted);padding:12px 0 0}.neural-model-list{display:grid;gap:10px;margin-top:16px}.neural-model-row{display:grid;grid-template-columns:minmax(120px,1fr) auto;gap:8px 12px;padding:13px;border:1px solid var(--border);border-radius:12px}.neural-model-row strong,.neural-model-row small{display:block}.neural-model-row strong{font-size:.84rem;text-transform:capitalize}.neural-model-row small,.neural-model-metrics,.neural-registry-date{font-size:.69rem;color:var(--muted);margin-top:5px}.neural-model-status{align-self:center;font-size:.7rem;padding:6px 9px;border-radius:999px;background:var(--surface-2);color:var(--muted)}.neural-model-status.approved{color:#15966c;background:#15966c18}.neural-model-metrics{grid-column:1/-1;display:flex;gap:12px;flex-wrap:wrap}.neural-registry-date{display:block;margin-top:12px}.neural-validation-state{max-width:300px;min-width:230px;display:grid;grid-template-columns:12px 1fr;gap:8px;align-items:center;padding:14px;border-radius:13px;background:var(--surface-2)}
      .neural-validation-state strong{font-size:.78rem}.neural-validation-state small{grid-column:2;color:var(--muted);font-size:.7rem;line-height:1.5}
      @media(max-width:760px){.neural-model-row{grid-template-columns:1fr}.neural-model-metrics{grid-column:auto}.neural-stage{height:410px;margin:12px}.neural-cube{transform-origin:center}.neural-node-label{font-size:.52rem}.neural-layer-label strong{font-size:.57rem}.neural-layer-label small{font-size:.55rem}.neural-info-grid{grid-template-columns:1fr}.neural-validation{display:grid}.neural-validation-state{max-width:none;min-width:0}.neural-legend{gap:10px;font-size:.65rem}.neural-detail{align-items:flex-start}.neural-index{margin-left:auto}}
      @media(prefers-reduced-motion:reduce){.neural-cube{transition:none}}
    `}</style>
  </div>;
}
