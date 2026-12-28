"use client";

import { useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import type { NeuralTrace } from "@/lib/money/types";

type ApprovedModel = { sport: string; observations: number; validationBrier: number; baselineBrier: number; inputSize: number; hiddenSize: number; outputSize: number };
type Neuron = { id: string; title: string; detail: string; role: string; color: string; x: number; y: number };
const layers = [
  { title: "ENTRÉES", subtitle: "14 variables", x: 115, color: "#55a7ff", labels: [
    ["Forme domicile","Points gagnés par l'équipe à domicile sur ses derniers matchs."],
    ["Attaque domicile","Moyenne de buts marqués par l'équipe à domicile, normalisée."],
    ["Défense domicile","Moyenne de buts encaissés par l'équipe à domicile, normalisée."],
    ["Échantillon domicile","Nombre de matchs récents utilisés pour mesurer la forme à domicile."],
    ["Forme extérieur","Points récents obtenus par l'équipe visiteuse."],
    ["Attaque extérieur","Moyenne de buts marqués par l'équipe visiteuse, normalisée."],
    ["Défense extérieur","Moyenne de buts encaissés par l'équipe visiteuse, normalisée."],
    ["Échantillon extérieur","Nombre de matchs récents utilisés pour mesurer la forme extérieure."],
    ["Différence de forme","Écart des points récents normalisés entre les deux équipes."],
    ["Attaque domicile vs défense extérieure","Force offensive domicile comparée à la défense visiteuse."],
    ["Attaque extérieure vs défense domicile","Force offensive visiteuse comparée à la défense domicile."],
    ["Confrontations directes","Part des confrontations favorables à l'équipe domicile."],
    ["Échantillon H2H","Nombre de confrontations directes disponibles."],
    ["Historique de ligue","Profondeur des résultats historiques de la compétition."]
  ] },
  { title: "COUCHE CACHÉE", subtitle: "8 neurones · tanh", x: 500, color: "#35c995", labels: Array.from({length:8},(_,i)=>["Neurone caché "+(i+1),"Combine plusieurs signaux pondérés. La fonction tanh transforme leur somme en activation non linéaire."] as const) },
  { title: "SORTIES", subtitle: "2 ou 3 probabilités", x: 885, color: "#f1b85b", labels: [
    ["Victoire domicile","Probabilité estimée que l'équipe à domicile gagne."],
    ["Match nul","Probabilité estimée que la rencontre se termine à égalité."],
    ["Victoire extérieur","Probabilité estimée que l'équipe visiteuse gagne."]
  ] }
] as const;
const yAt = (i:number,n:number) => 48 + (i+1)*(350/(n+1));
const neurons: Neuron[] = layers.flatMap((layer,li)=>layer.labels.map((item,i)=>({
  id: li+"-"+i, title:item[0], detail:item[1], role:layer.title, color:layer.color,
  x:layer.x, y:yAt(i,layer.labels.length)
})));
const edges = layers.slice(0,-1).flatMap((layer,li) => layer.labels.flatMap((_,i) =>
  layers[li+1].labels.map((__,j)=>({x1:layer.x+14,y1:yAt(i,layer.labels.length),x2:layers[li+1].x-14,y2:yAt(j,layers[li+1].labels.length),key:li+"-"+i+"-"+j}))));

export function NeuralNetworkView({ approvedModels = [], trainedAt = null, activeTrace = null, activeMatchLabel = null }: { approvedModels?: ApprovedModel[]; trainedAt?: string | null; activeTrace?: NeuralTrace | null; activeMatchLabel?: string | null }) {
  const [selected,setSelected]=useState<Neuron>(neurons[0]);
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
  const selectedIndex=Number(selected.id.split("-")[1] ?? 0);
  const selectedTrace=selected.role==="ENTRÉES" ? activeTrace?.inputs[selectedIndex] : selected.role==="COUCHE CACHÉE" ? activeTrace?.hidden[selectedIndex] : activeTrace?.outputs[selectedIndex];
  const selectedTitle=selected.role==="SORTIES" && activeTrace?.outputs[selectedIndex] ? (activeTrace.outputs[selectedIndex].selection==="home"?"Victoire domicile":activeTrace.outputs[selectedIndex].selection==="draw"?"Match nul":"Victoire extérieur") : selected.title;
  const selectedDescription=selected.role==="SORTIES" && activeTrace?.outputs[selectedIndex]
    ? "Probabilité calculée pour "+(activeTrace.outputs[selectedIndex].selection==="home"?"la victoire de l’équipe à domicile":activeTrace.outputs[selectedIndex].selection==="draw"?"un match nul":"la victoire de l’équipe à l’extérieur")+"."
    : selected.detail;
  const selectedConnectionSummary=activeTrace&&selectedTrace
    ? selected.role==="ENTRÉES"
      ? "Poids sortants vers les neurones cachés : "+activeTrace.hidden.map(node=>"N"+(node.index+1)+" "+node.weights[selectedIndex].toFixed(3)).join(" · ")
      : "weights" in selectedTrace
        ? selected.role==="COUCHE CACHÉE"
          ? "Poids entrants : "+selectedTrace.weights.map((weight,index)=>"E"+(index+1)+" "+weight.toFixed(3)).join(" · ")+" | Sorties : "+activeTrace.outputs.map(output=>output.selection+" "+output.weights[selectedIndex].toFixed(3)).join(" · ")
          : "Poids entrants depuis les neurones cachés : "+selectedTrace.weights.map((weight,index)=>"N"+(index+1)+" "+weight.toFixed(3)).join(" · ")
        : ""
    : "";
  const displayedNeuronCount=activeTrace ? 22+activeTrace.outputs.length : neurons.length;
  const selectedNeuronNumber=selected.role==="SORTIES" && activeTrace?.outputs.length===2 ? 23+selectedIndex : neurons.findIndex(n=>n.id===selected.id)+1;
  return <div className="neural-page">
    <header className="neural-heading">
      <div><p className="eyebrow">LABORATOIRE D’INTELLIGENCE</p><h1>Réseau neuronal 3D interactif</h1><p className="lead">Faites pivoter le réseau, déplacez votre vue et sélectionnez chaque neurone pour comprendre son rôle.</p></div>
      <span className="neural-status"><i/> Architecture 14 — 8 — 2/3</span>
    </header>
    <section className="neural-stage-card">
      <div className="neural-stage-top"><div><span className="neural-kicker">MONEY NEURAL ENGINE</span><h2>{activeMatchLabel ? "Calcul réel · "+activeMatchLabel : "Explorez jusqu’à 25 neurones"}</h2></div><button className="neural-reset" onClick={reset}>Réinitialiser la vue</button></div>
      <div className={"neural-stage"+(dragging?" is-dragging":"")} onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} role="application" aria-label="Réseau neuronal interactif. Faire glisser pour tourner et sélectionner un neurone pour afficher son rôle.">
        <div className="neural-grid-floor"/>
        <div className="neural-cube" style={{transform:"rotateY("+rotation.y+"deg) rotateX("+rotation.x+"deg)"}}>
          <svg className="neural-wires" viewBox="0 0 1000 460" preserveAspectRatio="none" aria-hidden="true">
            {edges.map(edge=><line key={edge.key} x1={edge.x1} y1={edge.y1} x2={edge.x2} y2={edge.y2} className="neural-wire"/>)}
          </svg>
          {layers.map((layer,li)=><div className={"neural-layer neural-layer-"+li} key={layer.title} style={{left:(layer.x/10)+"%",transform:"translateX(-50%) translateZ("+([-105,0,105][li])+"px)"}}>
            <div className="neural-layer-label"><strong>{layer.title}</strong><small>{layer.subtitle}</small></div>
            {layer.labels.map((item,i)=>{
              if(li===2 && activeTrace && i>=activeTrace.outputs.length) return null;
              const neuron=neurons.find(n=>n.id===li+"-"+i)!;
              const active=selected.id===neuron.id;
              return <button type="button" aria-label={"Examiner "+neuron.title} aria-pressed={active} className={"neural-node-wrap"+(active?" is-selected":"")} key={neuron.id} style={{top:(yAt(i,layer.labels.length)/4.6)+"%"}} onPointerDown={e=>e.stopPropagation()} onClick={()=>setSelected(neuron)}>
                <span className="neural-node" style={{"--node-color":layer.color} as CSSProperties}><i/></span>
                <span className="neural-node-label">{li===2 && activeTrace?.outputs[i] ? (activeTrace.outputs[i].selection==="home"?"Victoire domicile":activeTrace.outputs[i].selection==="draw"?"Match nul":"Victoire extérieur") : item[0]}</span>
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
      <div className="neural-detail-copy"><span className="neural-kicker">{selected.role} · NEURONE SÉLECTIONNÉ</span><h2>{selectedTitle}</h2><p>{selectedDescription}</p><small>{selected.role==="ENTRÉES"?"Variable fournie au réseau avant le calcul.":selected.role==="COUCHE CACHÉE"?"Activation interne issue des poids appris par rétropropagation.":"Valeur probabiliste produite par la couche de sortie."}</small>{activeTrace&&selectedTrace&&<div className="neural-actual-value"><strong>Valeur calculée : {("value" in selectedTrace ? selectedTrace.value : "activation" in selectedTrace ? selectedTrace.activation : selectedTrace.probability).toFixed(5)}</strong><small>{"bias" in selectedTrace ? "Biais : "+selectedTrace.bias.toFixed(5) : "Variable d’entrée réellement fournie au modèle."}</small><small>{selectedConnectionSummary}</small></div>}</div>
      {activeMatchLabel&&!activeTrace&&<small className="neural-no-live-model">Aucun challenger neuronal approuvé n’est actif pour le sport de cette rencontre. Les valeurs réelles ne sont donc pas disponibles.</small>}
      <span className="neural-index">N° {selectedNeuronNumber} / {displayedNeuronCount}</span>
    </section>
    <section className="neural-info-grid">
      <article className="neural-info-card"><span className="neural-info-number">01</span><h3>Entrées sportives</h3><p>Les données historiques décrivent la forme, l&apos;attaque, la défense et les confrontations.</p></article>
      <article className="neural-info-card"><span className="neural-info-number">02</span><h3>Calculs internes</h3><p>Les neurones cachés combinent les entrées avec des poids optimisés par l&apos;apprentissage.</p></article>
      <article className="neural-info-card"><span className="neural-info-number">03</span><h3>Sorties probabilistes</h3><p>Les sorties donnent deux probabilités pour les sports sans nul et trois pour les sports où le nul est possible.</p></article>
    </section>
    <section className="neural-validation">
      <div><span className="neural-kicker">GARDE-FOU DE QUALITÉ</span><h2>Le réseau ne prend pas la main sans preuve</h2><p>Le challenger contribue aux prévisions seulement après validation chronologique indépendante, avec au moins 200 observations et un score de Brier suffisamment meilleur que la référence.</p></div>
      <div className="neural-validation-state"><span className="neural-state-dot"/><strong>{approvedModels.length ? approvedModels.length+" modèle(s) approuvé(s)" : "Aucun modèle entraîné approuvé"}</strong><small>{approvedModels.length ? approvedModels.map(model=>model.sport+" · Brier "+model.validationBrier.toFixed(4)+" / référence "+model.baselineBrier.toFixed(4)+" · "+model.observations+" obs.").join(" ; ")+(trainedAt ? " · Entraîné le "+new Date(trainedAt).toLocaleString("fr-FR") : "") : "Le réseau illustré reste un schéma d’architecture. Aucun poids ni aucune activation réelle ne sont inventés."}</small></div>
    </section>
    <style jsx>{`
      .neural-page{display:grid;gap:18px;color:var(--text)}
      .neural-heading{display:flex;justify-content:space-between;align-items:flex-end;gap:18px;flex-wrap:wrap}
      .neural-heading h1{font-size:clamp(1.8rem,4vw,2.55rem);letter-spacing:-.045em;margin:5px 0 8px}
      .neural-heading .lead{max-width:650px;margin:0;color:var(--muted);line-height:1.6}
      .neural-status{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--border);border-radius:999px;padding:9px 13px;font-size:.78rem;color:var(--muted);background:var(--surface)}
      .neural-status i,.neural-state-dot{width:8px;height:8px;border-radius:50%;background:#e3ad4f;box-shadow:0 0 0 4px #e3ad4f20}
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
      .neural-actual-value{display:grid;gap:4px;margin-top:10px;padding:10px;border-radius:10px;background:var(--surface-2)}
      .neural-actual-value strong{font-size:.78rem}.neural-actual-value small{font-size:.68rem;line-height:1.5;color:var(--muted)}
      .neural-info-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
      .neural-info-card{padding:18px}.neural-info-number{font-size:.68rem;font-weight:800;color:#35b98b;letter-spacing:.12em}
      .neural-info-card h3{font-size:.95rem;margin:10px 0 7px}.neural-info-card p,.neural-validation p{font-size:.82rem;line-height:1.65;color:var(--muted);margin:0}
      .neural-validation{display:flex;justify-content:space-between;align-items:center;gap:24px;padding:22px}
      .neural-validation>div:first-child{max-width:620px}.neural-validation p{margin-top:9px}
      .neural-validation-state{max-width:300px;min-width:230px;display:grid;grid-template-columns:12px 1fr;gap:8px;align-items:center;padding:14px;border-radius:13px;background:var(--surface-2)}
      .neural-validation-state strong{font-size:.78rem}.neural-validation-state small{grid-column:2;color:var(--muted);font-size:.7rem;line-height:1.5}
      @media(max-width:760px){.neural-stage{height:410px;margin:12px}.neural-cube{transform-origin:center}.neural-node-label{font-size:.52rem}.neural-layer-label strong{font-size:.57rem}.neural-layer-label small{font-size:.55rem}.neural-info-grid{grid-template-columns:1fr}.neural-validation{display:grid}.neural-validation-state{max-width:none;min-width:0}.neural-legend{gap:10px;font-size:.65rem}.neural-detail{align-items:flex-start}.neural-index{margin-left:auto}}
      @media(prefers-reduced-motion:reduce){.neural-cube{transition:none}}
    `}</style>
  </div>;
}
