"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { BookmakerOdd, MoneyEvent, Pick, Prediction } from "@/lib/money/types";
import { percent } from "@/lib/money/types";

type Item = {event:MoneyEvent; prediction:Prediction};
type PreparedItem = Item & {pick:Pick; quote?:BookmakerOdd};

function latestResultQuote(event:MoneyEvent, pick:Pick, odds:BookmakerOdd[]) {
  if (pick.market !== "result") return undefined;
  const selectionId = pick.selection === "home" ? "1" : pick.selection === "draw" ? "2" : pick.selection === "away" ? "3" : "";
  if (!selectionId) return undefined;
  return odds
    .filter(odd => odd.eventId === event.id && odd.marketId === "1" &&
      odd.selectionId === selectionId && !/suspend|closed|inactive/i.test(odd.status))
    .sort((a,b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
}

function prepare(items:Item[], odds:BookmakerOdd[]):PreparedItem[] {
  return items.flatMap(item => {
    const resultPick = item.prediction.picks.find(pick => pick.market === "result");
    const quote = resultPick ? latestResultQuote(item.event, resultPick, odds) : undefined;
    const pick = quote && resultPick ? resultPick : item.prediction.picks[0];
    return pick ? [{...item, pick, quote}] : [];
  });
}

function combinedProbability(items:PreparedItem[]) {
  return items.reduce((value,item)=>value*item.pick.probability,1);
}

function combinedOdds(items:PreparedItem[]) {
  if (!items.length || items.some(item=>!item.quote)) return null;
  return items.reduce((value,item)=>value*(item.quote?.odds??1),1);
}

function build(items:PreparedItem[],legs:number,mode:string) {
  const sorted=[...items].sort((a,b)=>a.pick.probability-b.pick.probability);
  const ordered=mode==="prudent"?sorted.reverse():mode==="risque"?sorted:
    sorted.sort((a,b)=>Math.abs(.65-a.pick.probability)-Math.abs(.65-b.pick.probability));
  const output:PreparedItem[][]=[];
  const walk=(start:number,current:PreparedItem[])=>{
    if(output.length>=12)return;
    if(current.length===legs){output.push(current);return;}
    for(let i=start;i<ordered.length;i++){walk(i+1,[...current,ordered[i]]);if(output.length>=12)return;}
  };
  walk(0,[]);
  return output.sort((a,b)=>combinedProbability(b)-combinedProbability(a));
}

type TargetCombo = {items:PreparedItem[];odds:number;probability:number;score:number};

function targetCombo(items:PreparedItem[],target:number):TargetCombo|null {
  const quoted=items.filter(item=>item.quote);
  const byProbability=[...quoted].sort((a,b)=>b.pick.probability-a.pick.probability).slice(0,24);
  const byOdds=[...quoted].sort((a,b)=>(b.quote?.odds??0)-(a.quote?.odds??0)).slice(0,16);
  const pool=[...new Map([...byProbability,...byOdds].map(item=>[item.event.id,item])).values()].slice(0,40);
  const best:{current:TargetCombo|null}={current:null};
  const walk=(start:number,current:PreparedItem[],odds:number)=>{
    if(current.length>=2){
      const ratio=odds/target;
      if(ratio>=.75&&ratio<=1.35){
        const probability=combinedProbability(current);
        const score=Math.abs(Math.log(ratio))+(ratio<1?.35:0);
        if(!best.current||score<best.current.score||(Math.abs(score-best.current.score)<1e-9&&probability>best.current.probability)){
          best.current={items:current,odds,probability,score};
        }
      }
    }
    if(current.length===4)return;
    for(let i=start;i<pool.length;i++){
      walk(i+1,[...current,pool[i]],odds*(pool[i].quote?.odds??1));
    }
  };
  walk(0,[],1);
  return best.current;
}

function ComboCard({items,title,target}:{items:PreparedItem[];title:string;target?:number}) {
  const probability=combinedProbability(items);
  const odds=combinedOdds(items);
  const coverage=items.filter(item=>item.quote).length;
  return <article className="combo-card">
    <div className="market-row"><span className="pill">{title}</span><strong>{percent(probability)}</strong></div>
    <ul style={{paddingLeft:20,margin:"12px 0"}}>
      {items.map(item=><li key={item.event.id} style={{marginBottom:8}}>
        <Link className="text-link" href={"/matches/"+item.event.id}>{item.event.home} — {item.event.away}</Link><br/>
        <span className="muted">{item.pick.label} · {percent(item.pick.probability)}</span>
        <br/><small className="muted">{item.quote ? "Cote 1xBet : "+item.quote.odds.toFixed(2) : "Cote 1xBet indisponible"}</small>
      </li>)}
    </ul>
    <div className="market-row"><span>Cote cumulée 1xBet</span><strong>{odds ? odds.toFixed(2) : "Disponible pour "+coverage+"/"+items.length}</strong></div>
    {target!==undefined?<small className="muted">Objectif {target.toFixed(0)} · cote réelle indicative {odds?.toFixed(2)??"non calculable"}.</small>:null}
  </article>;
}

export function CombinationLab({items,bookmakerOdds=[]}:{items:Item[];bookmakerOdds?:BookmakerOdd[]}) {
  const [legs,setLegs]=useState("2"),[mode,setMode]=useState("prudent");
  const prepared=useMemo(()=>prepare(items,bookmakerOdds),[items,bookmakerOdds]);
  const combos=useMemo(()=>build(prepared,Number(legs),mode),[prepared,legs,mode]);
  const normalCombos=useMemo(()=>build(prepared,2,"prudent").slice(0,6),[prepared]);
  const targets=useMemo(()=>[10,20,30].map(target=>({target,result:targetCombo(prepared,target)})),[prepared]);

  return <div className="stack">
    <section className="panel">
      <h2>Combinés standards du jour</h2>
      <p className="muted" style={{margin:"7px 0 14px"}}>Jusqu’à six combinés de deux matchs distincts, classés par probabilité estimée. Les cotes cumulées sont calculées uniquement lorsque chaque sélection possède une cote 1xBet vérifiée.</p>
      <div className="market-row"><span>{prepared.length} rencontres · {prepared.filter(item=>item.quote).length} avec cote 1x2</span><span className="pill">{normalCombos.length} combinés</span></div>
    </section>
    {normalCombos.length?normalCombos.map((combo,index)=><ComboCard key={combo.map(item=>item.event.id).join("|")} items={combo} title={"Standard "+(index+1)}/>):<div className="empty"><h3>Pas assez de rencontres</h3><p>Les combinés apparaîtront lorsque plusieurs rencontres auront des pronostics.</p></div>}

    <section className="panel">
      <h2>Objectifs de cote 1xBet</h2>
      <p className="muted" style={{margin:"7px 0 0"}}>Associations de 2 à 4 matchs, sans répétition d’une même rencontre. Les objectifs sont indicatifs et ne constituent pas un ticket de pari.</p>
    </section>
    {targets.map(({target,result})=>result?<ComboCard key={target} items={result.items} title={"Objectif "+target} target={target}/>:<div className="empty" key={target}><h3>Objectif {target} indisponible</h3><p>Pas assez de cotes 1xBet vérifiées pour composer un combiné proche de cette cote.</p></div>)}

    <div className="panel">
      <h2>Simulateur de combinés</h2>
      <p className="muted" style={{margin:"7px 0 14px"}}>Composez des sélections de rencontres distinctes. MONEY estime la probabilité indicative en multipliant les probabilités individuelles, sous une hypothèse d’indépendance.</p>
      <div className="filters">
        <label>Nombre de matchs <select value={legs} onChange={e=>setLegs(e.target.value)}><option value="2">2 matchs</option><option value="3">3 matchs</option><option value="4">4 matchs</option></select></label>
        <label>Profil <select value={mode} onChange={e=>setMode(e.target.value)}><option value="prudent">Prudent · probabilités élevées</option><option value="equilibre">Équilibré · autour de 65 %</option><option value="risque">Risque élevé · plus spéculatif</option></select></label>
      </div>
      <p className="muted">{prepared.length} rencontres disponibles · maximum 12 simulations affichées</p>
    </div>
    {combos.length?combos.map((combo,index)=><ComboCard key={combo.map(item=>item.event.id).join("|")} items={combo} title={"Simulation "+(index+1)}/>):<div className="empty"><h3>Pas assez de rencontres</h3><p>Il faut au moins {legs} matchs avec des pronostics pour lancer cette simulation.</p></div>}
    <p className="notice">Les probabilités combinées supposent l’indépendance des événements et peuvent surestimer les chances réelles. Les cotes peuvent évoluer avant le coup d’envoi. MONEY ne place aucun pari et ne garantit aucun résultat.</p>
  </div>;
}
