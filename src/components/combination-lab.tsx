"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { BookmakerOdd, MoneyEvent, Pick, Prediction } from "@/lib/money/types";
import { percent } from "@/lib/money/types";
import { settle } from "@/lib/money/engine";

type Item = {event:MoneyEvent; prediction:Prediction};
type PreparedItem = Item & {pick:Pick; quote?:BookmakerOdd};
type Combo = {items:PreparedItem[]; probability:number; odds:number|null; score:number};
type StoredCombo = {id:string;title:string;createdAt:string;items:Array<{event:MoneyEvent;pick:Pick;confidence:number;quote?:BookmakerOdd}>;probability:number;odds:number|null};
const COMBO_HISTORY_KEY = "money-combination-history-v1";

const clean=(value:string)=>value.normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
function stableComboId(value:string){let a=2166136261,b=2246822519;for(let i=0;i<value.length;i++){const n=value.charCodeAt(i);a=Math.imul(a^n,16777619);b=Math.imul(b^n,3266489917);}return "combo-"+(a>>>0).toString(16).padStart(8,"0")+(b>>>0).toString(16).padStart(8,"0");}

function quoteFor(event:MoneyEvent,pick:Pick,odds:BookmakerOdd[]) {
  const active=odds.filter(o=>o.eventId===event.id&&!/suspend|closed|inactive/i.test(o.status)&&Number.isFinite(o.odds)&&o.odds>1);
  if(pick.market==="result"){
    const id=pick.selection==="home"?"1":pick.selection==="draw"?"2":pick.selection==="away"?"3":"";
    return active.filter(o=>o.marketId==="1"&&o.selectionId===id).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0];
  }
  // Other markets are matched only when both the market and selection are explicitly recognizable.
  const marketTerms:Record<string,string[]>={double:["double chance","1x","12","x2"],total25:["over under 2.5","total goals","total buts"],btts:["both teams to score","les deux equipes marquent","btts"],total:["total","over under"],handicap:["handicap","spread"]};
  const wanted=clean(pick.label);
  const candidates=active.filter(o=>{
    const market=clean(o.market),selection=clean(o.selection);
    const known=(marketTerms[pick.market]??[]).some(term=>market.includes(clean(term)));
    let exactSelection=selection===wanted||wanted.includes(selection)||selection.includes(wanted);
    if(pick.selection==="over") exactSelection=/\b(over|more|plus)\b/.test(selection)||selection.startsWith("+");
    if(pick.selection==="under") exactSelection=/\b(under|less|moins)\b/.test(selection)||selection.startsWith("-");
    if(pick.selection==="yes") exactSelection=/\b(yes|oui)\b/.test(selection);
    if(pick.selection==="no") exactSelection=/\b(no|non)\b/.test(selection);
    if(pick.market==="double") {
      const aliases:Record<string,string[]>={"home-draw":["1x","home or draw"],"draw-away":["x2","draw or away"],"home-away":["12","no draw"]};
      exactSelection=(aliases[pick.selection]??[]).some(alias=>selection.includes(clean(alias)));
    }
    if(pick.market==="handicap") exactSelection=selection.includes(clean(pick.selection==="home"?event.home:event.away));
    return known&&exactSelection;
  });
  return candidates.sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0];
}

function prepare(items:Item[],odds:BookmakerOdd[]):PreparedItem[] {
  return items.flatMap(item=>item.prediction.picks
    .filter(p=>Number.isFinite(p.probability)&&p.probability>0&&p.probability<1)
    .map(pick=>({...item,pick,quote:quoteFor(item.event,pick,odds)})));
}
const combinedProbability=(items:PreparedItem[])=>items.reduce((v,item)=>v*item.pick.probability,1);
const combinedOdds=(items:PreparedItem[])=>items.length&&items.every(x=>x.quote)?items.reduce((v,x)=>v*(x.quote?.odds??1),1):null;

function rankCombo(items:PreparedItem[]):Combo {
  const probability=combinedProbability(items),odds=combinedOdds(items);
  const quality=items.reduce((n,x)=>n+x.prediction.confidence/100,0)/items.length;
  return {items,probability,odds,score:probability*(.8+quality*.2)};
}

function build(items:PreparedItem[],legs:number,mode:string,limit=12):Combo[] {
  const groups=new Map<string,PreparedItem[]>();
  for(const item of items){const list=groups.get(item.event.id)??[];list.push(item);groups.set(item.event.id,list);}
  const events=[...groups.values()].map(list=>list.sort((a,b)=>b.pick.probability-a.pick.probability).slice(0,3))
    .sort((a,b)=>b[0].pick.probability-a[0].pick.probability).slice(0,40);
  const candidates:Combo[]=[];
  const walk=(start:number,current:PreparedItem[])=>{
    if(candidates.length>=10000)return;
    if(current.length===legs){candidates.push(rankCombo(current));return;}
    for(let i=start;i<events.length&&candidates.length<10000;i++){
      for(const option of events[i])walk(i+1,[...current,option]);
    }
  };
  walk(0,[]);
  const score=(c:Combo)=>{
    if(mode==="risque")return c.odds??(1/c.probability);
    if(mode==="equilibre")return Math.abs(c.probability-Math.pow(.65,legs))*-1+c.score*.1;
    return c.score;
  };
  candidates.sort((a,b)=>score(b)-score(a));
  const seen=new Set<string>(),result:Combo[]=[];
  for(const c of candidates){
    const key=c.items.map(x=>x.event.id+":"+x.pick.market+":"+x.pick.selection).sort().join("|");
    if(seen.has(key))continue;
    seen.add(key);result.push(c);if(result.length>=limit)break;
  }
  return result;
}

function targetCombo(items:PreparedItem[],target:number):Combo|null {
  const quoted=items.filter(x=>x.quote).sort((a,b)=>b.pick.probability-a.pick.probability).slice(0,48);
  const best:{combo:Combo|null;distance:number}={combo:null,distance:Infinity};
  const walk=(start:number,current:PreparedItem[],odds:number)=>{
    if(current.length>=2){
      const ratio=odds/target;
      if(ratio>=.8&&ratio<=1.25){
        const combo=rankCombo(current),distance=Math.abs(Math.log(ratio));
        if(distance<best.distance||(Math.abs(distance-best.distance)<1e-9&&combo.score>(best.combo?.score??0))){best.combo=combo;best.distance=distance;}
      }
    }
    if(current.length===4)return;
    for(let i=start;i<quoted.length;i++){
      if(current.some(x=>x.event.id===quoted[i].event.id))continue;
      const next=odds*(quoted[i].quote?.odds??1);
      if(next<=target*1.25)walk(i+1,[...current,quoted[i]],next);
    }
  };
  walk(0,[],1);return best.combo;
}

function ComboCard({combo,title,target}:{combo:Combo;title:string;target?:number}) {
  const {items,probability,odds}=combo;
  return <article className="combo-card combo-card-v2">
    <div className="combo-card-head"><span className="pill">{title}</span><div className="combo-card-metrics"><strong>{percent(probability)}</strong><small>probabilité indicative</small></div></div>
    <div className="combo-leg-list">{items.map(item=><div className="combo-leg" key={item.event.id}>
      <div className="combo-leg-main"><Link className="text-link" href={"/matches/"+item.event.id}>{item.event.home} — {item.event.away}</Link><span className="muted">{item.event.competitionName} · {new Date(item.event.startsAt).toLocaleString("fr-FR",{timeZone:"Africa/Porto-Novo",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"})}</span><strong>{item.pick.label}</strong><small>{item.pick.market.toUpperCase()} · {percent(item.pick.probability)} · confiance {percent(item.prediction.confidence/100)}</small></div>
      <div className="combo-leg-odd">{item.quote?<><b>{item.quote.odds.toFixed(2)}</b><small>Cote disponible</small></>:<small>Cote<br/>indisponible</small>}</div>
    </div>)}</div>
    <div className="combo-total"><span>{items.length} matchs distincts</span><strong>{odds?odds.toFixed(2):"Cote incomplète"}</strong></div>
    {target!==undefined?<small className="muted">Objectif {target} · cote réelle {odds?.toFixed(2)??"non calculable"}.</small>:null}
  </article>;
}

export function CombinationLab({items,bookmakerOdds=[],results=[]}:{items:Item[];bookmakerOdds?:BookmakerOdd[];results?:MoneyEvent[]}) {
  const [saved,setSaved]=useState<StoredCombo[]>([]);
  const [historyReady,setHistoryReady]=useState(false);
  const [syncStatus,setSyncStatus]=useState("Synchronisation…");
  useEffect(()=>{
    let active=true;
    const sync=async()=>{
      let local:StoredCombo[]=[];
      try{const raw=localStorage.getItem(COMBO_HISTORY_KEY);const parsed=raw?JSON.parse(raw):[];if(Array.isArray(parsed))local=parsed;}catch{}
      try{
        const response=await fetch("/api/combination-history",{cache:"no-store"});
        if(!response.ok)throw new Error("remote");
        const data=await response.json();
        const remote=Array.isArray(data.items)?data.items as StoredCombo[]:[];
        const merged=new Map<string,StoredCombo>();
        [...remote,...local].forEach(item=>{if(item&&typeof item.id==="string")merged.set(item.id,item);});
        const all=[...merged.values()].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).slice(0,300);
        if(local.length)await fetch("/api/combination-history",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({items:local})});
        if(active){setSaved(all);setSyncStatus("Synchronisé sur tous tes appareils");}
      }catch{
        if(active){setSaved(local);setSyncStatus("Synchronisation indisponible · données locales conservées");}
      }finally{if(active)setHistoryReady(true);}
    };
    void sync();
    return()=>{active=false;};
  },[]);
  useEffect(()=>{if(historyReady)localStorage.setItem(COMBO_HISTORY_KEY,JSON.stringify(saved));},[saved,historyReady]);
  const [legs,setLegs]=useState("2"),[mode,setMode]=useState("prudent");
  const prepared=useMemo(()=>prepare(items,bookmakerOdds),[items,bookmakerOdds]);
  const normalCombos=useMemo(()=>build(prepared,2,"prudent",10),[prepared]);
  const combos=useMemo(()=>build(prepared,Number(legs),mode,12),[prepared,legs,mode]);
  const targets=useMemo(()=>[10,20,30].map(target=>({target,result:targetCombo(prepared,target)})),[prepared]);
  const withOdds=prepared.filter(x=>x.quote).length;
  const toStored=(combo:Combo,title:string):StoredCombo=>({id:stableComboId(combo.items.map(x=>x.event.id+":"+x.pick.market+":"+x.pick.selection).join("|")+"|"+title), title, createdAt:new Date().toISOString(), items:combo.items.map(x=>({event:x.event,pick:x.pick,confidence:x.prediction.confidence,quote:x.quote})),probability:combo.probability,odds:combo.odds});
  const saveDisplayed=async()=>{const candidates=[...normalCombos.map((x,i)=>toStored(x,"Standard "+(i+1))),...targets.flatMap(({target,result})=>result?[toStored(result,"Objectif "+target)]:[]),...combos.map((x,i)=>toStored(x,"Simulation "+(i+1)))];setSaved(previous=>{const known=new Set(previous.map(x=>x.id));const fresh=candidates.filter(x=>!known.has(x.id));return [...fresh,...previous].slice(0,300);});try{const response=await fetch("/api/combination-history",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({items:candidates})});if(!response.ok)throw new Error("sync");setSyncStatus("Combinés enregistrés et synchronisés");}catch{setSyncStatus("Enregistrés localement · synchronisation à réessayer");}};
  const statusOf=(combo:StoredCombo)=>{const settled=combo.items.map(leg=>{const event=results.find(x=>x.id===leg.event.id);return event?.status==="postponed"?"void":event?.status==="finished"?settle(event,leg.pick):"pending";});if(settled.includes("loss"))return "Perdu";if(settled.includes("pending"))return "En attente";if(settled.includes("void"))return "Annulé";return "Gagné";};
  const distinctEvents=new Set(prepared.map(x=>x.event.id)).size;
  return <div className="stack">
    <section className="panel combo-overview">
      <div><span className="eyebrow">Générateur intelligent</span><h2>Combinés du jour</h2><p className="muted">MONEY compare les différents marchés de chaque rencontre et construit des combinaisons sans jamais reprendre deux fois le même match.</p></div>
      <div className="combo-overview-stats"><div><strong>{distinctEvents}</strong><small>rencontres</small></div><div><strong>{prepared.length}</strong><small>sélections analysées</small></div><div><strong>{withOdds}</strong><small>sélections avec cote</small></div></div>
    </section>
    <section className="panel"><div className="section-title"><h2>Combinés standards</h2><span className="pill">{normalCombos.length} propositions</span></div><p className="muted">Jusqu’à dix propositions variées, construites à partir des marchés disponibles et classées selon la probabilité estimée et la qualité des données.</p></section>
    {normalCombos.length?normalCombos.map((combo,i)=><ComboCard key={combo.items.map(x=>x.event.id+ x.pick.market).join("|")} combo={combo} title={"Standard "+(i+1)}/>):<div className="empty"><h3>Pas assez de rencontres</h3><p>Il faut au moins deux rencontres avec des pronostics pour composer des combinés.</p></div>}
    <section className="panel"><h2>Objectifs de cote 10 · 20 · 30</h2><p className="muted">Le générateur explore les marchés pour rechercher une cote cumulée proche de chaque objectif. Une cote n’est affichée que si elle est effectivement disponible dans les données chargées.</p></section>
    {targets.map(({target,result})=>result?<ComboCard key={target} combo={result} title={"Objectif "+target} target={target}/>:<div className="empty" key={target}><h3>Objectif {target} non disponible</h3><p>Aucune combinaison de 2 à 4 sélections avec des cotes vérifiées ne se situe suffisamment près de cet objectif.</p></div>)}
    <section className="panel"><h2>Simulateur personnalisé</h2><p className="muted" style={{margin:"7px 0 14px"}}>Choisissez le nombre de rencontres et le profil de sélection. Chaque rencontre ne peut apparaître qu’une seule fois.</p><div className="filters">
      <label>Nombre de matchs <select value={legs} onChange={e=>setLegs(e.target.value)}><option value="2">2 matchs</option><option value="3">3 matchs</option><option value="4">4 matchs</option></select></label>
      <label>Profil <select value={mode} onChange={e=>setMode(e.target.value)}><option value="prudent">Prudent · probabilités élevées</option><option value="equilibre">Équilibré · autour de 65 % par sélection</option><option value="risque">Cote plus élevée · plus spéculatif</option></select></label>
    </div><p className="muted">{combos.length} simulations affichées · {prepared.length} sélections candidates</p></section>
    {combos.length?combos.map((combo,i)=><ComboCard key={combo.items.map(x=>x.event.id+x.pick.market).join("|")} combo={combo} title={"Simulation "+(i+1)}/>):<div className="empty"><h3>Pas assez de rencontres</h3><p>Il faut au moins {legs} matchs distincts avec des pronostics.</p></div>}
    <section className="panel combo-history-panel"><div className="section-title"><h2>Historique des combinés créés</h2><span className="pill">{saved.length} enregistrés</span></div><p className="muted">Tes combinés sont conservés dans ton compte MONEY et accessibles depuis tes autres appareils.</p><p className="muted" role="status">{syncStatus}</p><button type="button" className="button button-primary" onClick={saveDisplayed}>Enregistrer et synchroniser les combinés affichés</button>{saved.length?saved.map(combo=><article className="combo-history-entry" key={combo.id}><div className="combo-history-head"><strong>{combo.title}</strong><span className="pill">{statusOf(combo)}</span></div><small className="muted">Créé le {new Date(combo.createdAt).toLocaleString("fr-FR",{timeZone:"Africa/Porto-Novo"})}</small>{combo.items.map(leg=><div className="combo-history-leg" key={leg.event.id}><strong>{leg.event.home} — {leg.event.away}</strong><span>{leg.pick.label} · {percent(leg.pick.probability)}</span></div>)}<div className="combo-history-total"><span>{combo.items.length} matchs · probabilité indicative {percent(combo.probability)}</span><strong>{combo.odds?combo.odds.toFixed(2):"Cote indisponible"}</strong></div><button type="button" className="text-button" onClick={async()=>{setSaved(old=>old.filter(x=>x.id!==combo.id));try{await fetch("/api/combination-history",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:combo.id})});setSyncStatus("Suppression synchronisée");}catch{setSyncStatus("Suppression locale · synchronisation à réessayer");}}}>Supprimer de l’historique</button></article>):<div className="empty"><h3>Aucun combiné enregistré</h3><p>Appuie sur « Enregistrer les combinés affichés » pour conserver tes propositions et suivre leurs résultats.</p></div>}</section>
    <p className="notice">Les probabilités combinées sont le produit des probabilités individuelles et supposent l’indépendance des rencontres. Elles ne sont pas calibrées comme des probabilités de gain garanties. Les cotes évoluent et peuvent être absentes. MONEY ne place aucun pari.</p>
  </div>;
}
