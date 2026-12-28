"use client";

const layers = [
  { title: "ENTRÉES", subtitle: "13 variables", x: 115, labels: ["Forme domicile", "Buts marqués", "Buts encaissés", "Échantillon", "Forme extérieur", "Attaque extérieur", "Défense extérieur", "Diff. de forme", "Diff. attaque", "Diff. défense", "Confrontations", "Historique H2H", "Historique ligue"], color: "#55a7ff" },
  { title: "COUCHE CACHÉE", subtitle: "8 neurones · tanh", x: 500, labels: Array.from({length:8},(_,i)=>"Neurone "+(i+1)), color: "#35c995" },
  { title: "SORTIES", subtitle: "3 probabilités", x: 885, labels: ["Victoire domicile", "Match nul", "Victoire extérieur"], color: "#f1b85b" },
] as const;
const yAt = (i:number,n:number) => 48 + (i+1)*(350/(n+1));
const edges = layers.slice(0,-1).flatMap((layer,li) => layer.labels.flatMap((_,i) =>
  layers[li+1].labels.map((__,j)=>({x1:layer.x+14,y1:yAt(i,layer.labels.length),x2:layers[li+1].x-14,y2:yAt(j,layers[li+1].labels.length),key:li+"-"+i+"-"+j}))));
export function NeuralNetworkView() {
  return <div className="neural-page">
    <header className="neural-heading">
      <div><p className="eyebrow">LABORATOIRE D’INTELLIGENCE</p><h1>Réseau neuronal 3D</h1><p className="lead">Visualisez comment les données sportives traversent le réseau avant de produire une estimation.</p></div>
      <span className="neural-status"><i/> Architecture prête · apprentissage à valider</span>
    </header>
    <section className="neural-stage-card">
      <div className="neural-stage-top"><div><span className="neural-kicker">MONEY NEURAL ENGINE</span><h2>Architecture du challenger neuronal</h2></div><span className="neural-chip">13 — 8 — 3</span></div>
      <div className="neural-stage" role="img" aria-label="Réseau neuronal en trois dimensions avec treize variables d'entrée, huit neurones cachés et trois probabilités de sortie">
        <div className="neural-grid-floor"/>
        <div className="neural-cube">
          <svg className="neural-wires" viewBox="0 0 1000 460" preserveAspectRatio="none" aria-hidden="true">
            {edges.map(edge=><line key={edge.key} x1={edge.x1} y1={edge.y1} x2={edge.x2} y2={edge.y2} className="neural-wire"><animate attributeName="opacity" values=".12;.48;.12" dur={(2+(Number(edge.key.split("-").at(-1))%5)*.35)+"s"} repeatCount="indefinite"/></line>)}
          </svg>
          {layers.map((layer,li)=><div className={"neural-layer neural-layer-"+li} key={layer.title} style={{left:(layer.x/10)+"%"}}>
            <div className="neural-layer-label"><strong>{layer.title}</strong><small>{layer.subtitle}</small></div>
            {layer.labels.map((label,i)=><div className="neural-node-wrap" key={label} style={{top:(yAt(i,layer.labels.length)/4.6)+"%"}}>
              <span className="neural-node" style={{"--node-color":layer.color} as React.CSSProperties}><i/></span>
              <span className="neural-node-label">{label}</span>
            </div>)}
          </div>)}
        </div>
      </div>
      <div className="neural-legend"><span><i className="input-dot"/> Variables historiques</span><span><i className="hidden-dot"/> Calculs internes</span><span><i className="output-dot"/> Probabilités finales</span></div>
    </section>
    <section className="neural-info-grid">
      <article className="neural-info-card"><span className="neural-info-number">01</span><h3>Entrées sportives</h3><p>Forme récente, production offensive et défensive, historique des confrontations et profondeur de l’échantillon.</p></article>
      <article className="neural-info-card"><span className="neural-info-number">02</span><h3>Apprentissage interne</h3><p>Une couche cachée transforme les variables avec une activation tanh. Les poids proviennent d’un entraînement hors ligne.</p></article>
      <article className="neural-info-card"><span className="neural-info-number">03</span><h3>Sorties probabilistes</h3><p>Le réseau renvoie les probabilités domicile, nul et extérieur, ensuite comparées au modèle MONEY existant.</p></article>
    </section>
    <section className="neural-validation">
      <div><span className="neural-kicker">GARDE-FOU DE QUALITÉ</span><h2>Le réseau ne prend pas la main sans preuve</h2><p>Le challenger est déjà prévu dans le moteur MONEY. Il ne contribue aux prévisions qu’après validation chronologique indépendante, avec au moins 200 observations et un score de Brier suffisamment meilleur que la référence.</p></div>
      <div className="neural-validation-state"><span className="neural-state-dot"/><strong>En attente d’un modèle entraîné approuvé</strong><small>La visualisation représente l’architecture cible ; elle ne prétend pas qu’un réseau est déjà entraîné ou actif.</small></div>
    </section>
    <style jsx>{`
      .neural-page{display:grid;gap:22px;color:var(--text)}
      .neural-heading{display:flex;justify-content:space-between;align-items:flex-end;gap:18px;flex-wrap:wrap}
      .neural-heading h1{font-size:clamp(1.8rem,4vw,2.55rem);letter-spacing:-.045em;margin:5px 0 8px}
      .neural-heading .lead{max-width:650px;margin:0;color:var(--muted);line-height:1.6}
      .neural-status{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--border);border-radius:999px;padding:9px 13px;font-size:.78rem;color:var(--muted);background:var(--surface)}
      .neural-status i,.neural-state-dot{width:8px;height:8px;border-radius:50%;background:#e3ad4f;box-shadow:0 0 0 4px #e3ad4f20}
      .neural-stage-card,.neural-info-card,.neural-validation{background:var(--surface);border:1px solid var(--border);border-radius:20px;overflow:hidden}
      .neural-stage-top{display:flex;justify-content:space-between;align-items:center;padding:20px 22px 0;gap:12px}
      .neural-kicker{font-size:.68rem;letter-spacing:.14em;font-weight:800;color:var(--muted)}
      .neural-stage-top h2,.neural-validation h2{font-size:1.08rem;margin:6px 0 0;letter-spacing:-.02em}
      .neural-chip{font-weight:800;font-size:.8rem;padding:8px 12px;border-radius:10px;background:var(--surface-2);color:var(--text)}
      .neural-stage{height:490px;position:relative;overflow:hidden;perspective:1100px;background:radial-gradient(ellipse at 50% 45%,#173c3820,transparent 62%),linear-gradient(145deg,#0b1725,#101f30 58%,#0b1926);margin:18px;border-radius:15px;isolation:isolate}
      .neural-grid-floor{position:absolute;inset:55% -10% -25%;transform:rotateX(66deg);transform-origin:top center;background-image:linear-gradient(#55a7ff19 1px,transparent 1px),linear-gradient(90deg,#55a7ff19 1px,transparent 1px);background-size:38px 38px;mask-image:linear-gradient(to bottom,black,transparent)}
      .neural-cube{position:absolute;inset:0;transform-style:preserve-3d;transform:rotateY(-9deg) rotateX(3deg);animation:neural-float 9s ease-in-out infinite}
      .neural-wires{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
      .neural-wire{stroke:#5caeac;stroke-width:1.05;opacity:.22;vector-effect:non-scaling-stroke}
      .neural-layer{position:absolute;top:0;bottom:0;width:1px;transform:translateX(-50%);transform-style:preserve-3d}
      .neural-layer-label{position:absolute;top:10px;left:50%;transform:translateX(-50%);text-align:center;white-space:nowrap;color:#e8f2fa}
      .neural-layer-label strong{display:block;font-size:.68rem;letter-spacing:.12em}
      .neural-layer-label small{display:block;color:#a8b9c9;font-size:.65rem;margin-top:4px}
      .neural-node-wrap{position:absolute;left:50%;transform:translate(-50%,-50%);display:flex;align-items:center;gap:11px;white-space:nowrap}
      .neural-node{width:17px;height:17px;border-radius:50%;display:grid;place-items:center;background:color-mix(in srgb,var(--node-color) 20%,#0d1b29);border:1px solid var(--node-color);box-shadow:0 0 12px color-mix(in srgb,var(--node-color) 60%,transparent),inset 0 0 8px color-mix(in srgb,var(--node-color) 50%,transparent);animation:neural-pulse 2.8s ease-in-out infinite}
      .neural-node i{width:5px;height:5px;border-radius:50%;background:var(--node-color);box-shadow:0 0 8px var(--node-color)}
      .neural-node-label{font-size:.61rem;color:#b9c8d6;text-shadow:0 1px 4px #07111d}
      .neural-layer-0 .neural-node-wrap{flex-direction:row-reverse;transform:translate(-100%,-50%)}
      .neural-layer-2 .neural-node-label{color:#f5d9a5}
      .neural-legend{display:flex;justify-content:center;gap:22px;flex-wrap:wrap;padding:0 15px 20px;color:var(--muted);font-size:.72rem}
      .neural-legend span{display:flex;align-items:center;gap:7px}
      .neural-legend i{width:8px;height:8px;border-radius:50%}
      .input-dot{background:#55a7ff}.hidden-dot{background:#35c995}.output-dot{background:#f1b85b}
      .neural-info-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
      .neural-info-card{padding:18px}
      .neural-info-number{font-size:.68rem;font-weight:800;color:#35b98b;letter-spacing:.12em}
      .neural-info-card h3{font-size:.95rem;margin:10px 0 7px}
      .neural-info-card p,.neural-validation p{font-size:.82rem;line-height:1.65;color:var(--muted);margin:0}
      .neural-validation{display:flex;justify-content:space-between;align-items:center;gap:24px;padding:22px}
      .neural-validation>div:first-child{max-width:620px}
      .neural-validation p{margin-top:9px}
      .neural-validation-state{max-width:300px;min-width:230px;display:grid;grid-template-columns:12px 1fr;gap:8px;align-items:center;padding:14px;border-radius:13px;background:var(--surface-2)}
      .neural-validation-state strong{font-size:.78rem}
      .neural-validation-state small{grid-column:2;color:var(--muted);font-size:.7rem;line-height:1.5}
      @keyframes neural-pulse{0%,100%{filter:brightness(.8);transform:scale(.9)}50%{filter:brightness(1.5);transform:scale(1.12)}}
      @keyframes neural-float{0%,100%{transform:rotateY(-9deg) rotateX(3deg) translateY(0)}50%{transform:rotateY(-5deg) rotateX(1deg) translateY(-5px)}}
      @media(max-width:760px){.neural-stage{height:410px;margin:12px}.neural-cube{transform:scale(.86) rotateY(-9deg) rotateX(3deg);transform-origin:center}.neural-node-label{font-size:.52rem}.neural-layer-label strong{font-size:.57rem}.neural-layer-label small{font-size:.55rem}.neural-info-grid{grid-template-columns:1fr}.neural-validation{display:grid}.neural-validation-state{max-width:none;min-width:0}.neural-legend{gap:10px;font-size:.65rem}}
      @media(prefers-reduced-motion:reduce){.neural-cube,.neural-node{animation:none}}
    `}</style>
  </div>;
}
