import type { MoneyEvent, NeuralTrace, Pick, Prediction, Vote } from "./types";
import { sports } from "./types";
import learnedRegistry from "../../../data/learned-models.json";

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
function poisson(lambda: number, max = 16) {
  const p = [Math.exp(-lambda)];
  for (let i=1;i<=max;i++) p.push(p[i-1]*lambda/i);
  return p;
}
function sigmoid(x: number) { return 1/(1+Math.exp(-x)); }

type LearnedNetwork = { w1:number[][]; b1:number[]; w2:number[][]; b2:number[] };
type LearnedEntry = { status?:string; network?:LearnedNetwork|null; architecture?:{inputSize:number;hiddenSize?:number;classes?:string[]}; validationBrier?:number; baselineBrier?:number; observations?:number };
const learnedModels = (learnedRegistry as {models?:Record<string,LearnedEntry>}).models ?? {};
function neuralProbabilities(event:MoneyEvent, past:MoneyEvent[]): {probabilities:number[];trace:NeuralTrace} | null {
  const entry=learnedModels[event.sport+":result"];
  const net=entry?.network;
  if(entry?.status!=="challenger-approved" || !net || entry.observations===undefined ||
     entry.observations<200 || !Number.isFinite(entry.validationBrier) ||
     !Number.isFinite(entry.baselineBrier) || (entry.validationBrier as number)>=(entry.baselineBrier as number)*.98) return null;
  const stats=(team:string) => {
    const rows=past.filter(e=>e.home===team||e.away===team).slice(0,12);
    if(!rows.length) return [0.5,0,0,0];
    let pts=0,gf=0,ga=0;
    for(const e of rows) {
      const home=e.home===team, own=e.score![home?0:1], opp=e.score![home?1:0];
      gf+=own; ga+=opp; pts+=own===opp?1:own>opp?3:0;
    }
    return [pts/(rows.length*3),gf/rows.length/4,ga/rows.length/4,Math.min(rows.length,12)/12];
  };
  const hs=stats(event.home), aw=stats(event.away);
  const h2h=past.filter(e=>new Set([e.home,e.away]).size===2 && e.home!==e.away &&
    ((e.home===event.home&&e.away===event.away)||(e.home===event.away&&e.away===event.home))).slice(0,8);
  const h2hHome:number[]=h2h.map(e=> {
    const winner=e.score![0]>e.score![1]?"home":e.score![0]<e.score![1]?"away":"draw";
    return winner==="draw"?.5:((winner==="home"&&e.home===event.home)||(winner==="away"&&e.away===event.home)?1:0);
  });
  const x=[...hs,...aw,hs[0]-aw[0],hs[1]-aw[2],aw[1]-hs[2],
    h2hHome.length?h2hHome.reduce((a,b)=>a+b,0)/h2hHome.length:.5,
    Math.min(h2h.length,8)/8,Math.min(past.length,100)/100];
  const expectedClasses=sports[event.sport].draw?["home","draw","away"]:["home","away"];
  if(x.length!==entry.architecture?.inputSize || (entry.architecture.hiddenSize!==undefined&&entry.architecture.hiddenSize!==net.w1.length) ||
     (entry.architecture.classes!==undefined&&JSON.stringify(entry.architecture.classes)!==JSON.stringify(expectedClasses)) ||
     net.w1.length!==net.b1.length || net.w1.some(row=>row.length!==x.length) ||
     net.w2.length!==expectedClasses.length || net.b2.length!==expectedClasses.length ||
     net.w2.some(row=>row.length!==net.w1.length) ||
     [...net.w1.flat(),...net.b1,...net.w2.flat(),...net.b2].some(value=>!Number.isFinite(value))) return null;
  const hidden=net.w1.map((row,i)=>Math.tanh(row.reduce((s,w,j)=>s+w*x[j],net.b1[i]??0)));
  const logits=net.w2.map((row,i)=>row.reduce((s,w,j)=>s+w*hidden[j],net.b2[i]??0));
  const max=Math.max(...logits), ex=logits.map(v=>Math.exp(Math.max(-40,Math.min(40,v-max))));
  const sum=ex.reduce((a,b)=>a+b,0);
  if(!Number.isFinite(sum)||sum<=0)return null;
  const probabilities=ex.map(v=>v/sum);
  const outputNames=expectedClasses.map((selection)=>selection==="home"?"Victoire domicile":selection==="draw"?"Match nul":"Victoire extérieur");
  const trace:NeuralTrace={
    sport:event.sport,observations:entry.observations!,
    validationBrier:entry.validationBrier!,baselineBrier:entry.baselineBrier!,
    improvement:1-entry.validationBrier!/entry.baselineBrier!,
    inputs:NEURAL_FEATURE_NAMES.map((name,index)=>({name,value:x[index]})),
    hidden:net.w1.map((row,index)=>({
      index:index+1,activation:hidden[index],bias:net.b1[index],weights:[...row],
      signals:[...x],contributions:row.map((weight,j)=>weight*x[j])
    })),
    outputs:probabilities.map((probability,index)=>({
      selection:expectedClasses[index],name:outputNames[index],logit:logits[index],probability,
      bias:net.b2[index],weights:[...net.w2[index]],
      signals:hidden.map(value=>value),
      contributions:net.w2[index].map((weight,j)=>weight*hidden[j])
    }))
  };
  return {probabilities,trace};
}


export type NeuralInspection = {
  status: "active" | "waiting";
  reason: string;
  sport: MoneyEvent["sport"];
  architecture?: { inputSize:number; hiddenSize:number; outputSize:number; classes:string[] };
  metrics?: { observations:number; validationBrier:number; baselineBrier:number; improvement:number };
  inputs?: { name:string; value:number }[];
  hidden?: { index:number; bias:number; activation:number; weights:number[]; contributions:number[]; signals:number[] }[];
  outputs?: { name:string; bias:number; logit:number; probability:number; weights:number[]; contributions:number[]; signals:number[] }[];
};
const NEURAL_FEATURE_NAMES = [
  "Forme domicile","Attaque domicile","Défense domicile","Échantillon domicile",
  "Forme extérieur","Attaque extérieur","Défense extérieur","Échantillon extérieur",
  "Différence de forme","Attaque domicile vs défense extérieure",
  "Attaque extérieure vs défense domicile","Taux H2H domicile",
  "Échantillon H2H","Profondeur historique"
];
export function inspectNeuralNetwork(event:MoneyEvent, history:MoneyEvent[], now=new Date()):NeuralInspection {
  const cutoff=Math.min(now.getTime(),Date.parse(event.startsAt));
  const past=history.filter(e=>e.id!==event.id&&e.sport===event.sport&&e.competition===event.competition&&
    e.status==="finished"&&e.score&&Date.parse(e.startsAt)<cutoff&&
    (e.timeKnown?Date.parse(e.startsAt)+4*3600000<cutoff:Date.parse(e.startsAt)+86400000<cutoff))
    .sort((a,b)=>Date.parse(b.startsAt)-Date.parse(a.startsAt));
  const entry=learnedModels[event.sport+":result"], net=entry?.network;
  const waiting=(reason:string):NeuralInspection=>({status:"waiting",reason,sport:event.sport});
  if(entry?.status!=="challenger-approved"||!net) return waiting("Aucun challenger neuronal approuvé pour ce sport. L'incumbent MONEY reste utilisé.");
  if((entry.observations??0)<200||!Number.isFinite(entry.validationBrier)||!Number.isFinite(entry.baselineBrier)||
    (entry.validationBrier as number)>=(entry.baselineBrier as number)*.98)
    return waiting("Le candidat ne satisfait plus les critères de validation indépendants.");
  const stats=(team:string)=>{
    const rows=past.filter(e=>e.home===team||e.away===team).slice(0,12);
    if(!rows.length)return[.5,0,0,0];
    let pts=0,gf=0,ga=0;
    for(const e of rows){const home=e.home===team,own=e.score![home?0:1],opp=e.score![home?1:0];gf+=own;ga+=opp;pts+=own===opp?1:own>opp?3:0;}
    return[pts/(rows.length*3),gf/rows.length/4,ga/rows.length/4,Math.min(rows.length,12)/12];
  };
  const hs=stats(event.home),as=stats(event.away);
  const h2h=past.filter(e=>e.home!==e.away&&((e.home===event.home&&e.away===event.away)||(e.home===event.away&&e.away===event.home))).slice(0,8);
  const h2hHome:number[]=h2h.map(e=>{const winner=e.score![0]>e.score![1]?"home":e.score![0]<e.score![1]?"away":"draw";return winner==="draw"?.5:((winner==="home"&&e.home===event.home)||(winner==="away"&&e.away===event.home)?1:0);});
  const x=[...hs,...as,hs[0]-as[0],hs[1]-as[2],as[1]-hs[2],h2hHome.length?h2hHome.reduce((a,b)=>a+b,0)/h2hHome.length:.5,Math.min(h2h.length,8)/8,Math.min(past.length,100)/100];
  const classNames=sports[event.sport].draw?["Victoire domicile","Match nul","Victoire extérieur"]:["Victoire domicile","Victoire extérieur"];
  const expectedClasses=sports[event.sport].draw?["home","draw","away"]:["home","away"];
  const shapeOk=entry.architecture?.inputSize===x.length&&
    (entry.architecture.hiddenSize===undefined||entry.architecture.hiddenSize===net.w1.length)&&
    (entry.architecture.classes===undefined||JSON.stringify(entry.architecture.classes)===JSON.stringify(expectedClasses))&&
    net.w1.length===net.b1.length&&net.w1.every(row=>row.length===x.length)&&
    net.w2.length===classNames.length&&net.b2.length===classNames.length&&net.w2.every(row=>row.length===net.w1.length)&&
    [...net.w1.flat(),...net.b1,...net.w2.flat(),...net.b2].every(Number.isFinite);
  if(!shapeOk)return waiting("Architecture du modèle incompatible avec les variables de cette rencontre.");
  const hidden=net.w1.map((row,i)=>({index:i+1,bias:net.b1[i],activation:Math.tanh(row.reduce((sum,w,j)=>sum+w*x[j],net.b1[i])),weights:row,contributions:row.map((weight,j)=>weight*x[j]),signals:x}));
  const logits=net.w2.map((row,i)=>row.reduce((sum,w,j)=>sum+w*hidden[j].activation,net.b2[i]));
  const max=Math.max(...logits),ex=logits.map(v=>Math.exp(Math.max(-40,Math.min(40,v-max)))),sum=ex.reduce((a,b)=>a+b,0);
  if(!Number.isFinite(sum)||sum<=0)return waiting("Calcul neuronal invalide : sortie non finie.");
  return {status:"active",reason:"Activations et poids calculés à partir du modèle approuvé et de l'historique antérieur au coup d'envoi.",sport:event.sport,
    architecture:{inputSize:x.length,hiddenSize:hidden.length,outputSize:classNames.length,classes:classNames},
    metrics:{observations:entry.observations!,validationBrier:entry.validationBrier!,baselineBrier:entry.baselineBrier!,improvement:1-entry.validationBrier!/entry.baselineBrier!},
    inputs:x.map((value,i)=>({name:NEURAL_FEATURE_NAMES[i],value})),
    hidden,
    outputs:classNames.map((name,i)=>({name,bias:net.b2[i],logit:logits[i],probability:ex[i]/sum,weights:net.w2[i],contributions:net.w2[i].map((weight,j)=>weight*hidden[j].activation),signals:hidden.map(node=>node.activation)}))
  };
}


// Sport-specific priors: Elo home advantage and form/Elo blend are deliberately
// different by sport. Tennis and table tennis use neutral-court Elo by default.
const SPORT_MODEL_CONFIG: Record<MoneyEvent["sport"], {homeAdvantage:number; formWeight:number; eloWeight:number; confidenceCap:number}> = {
  football: {homeAdvantage:55, formWeight:.75, eloWeight:.25, confidenceCap:80},
  basketball: {homeAdvantage:45, formWeight:.60, eloWeight:.40, confidenceCap:75},
  tennis: {homeAdvantage:0, formWeight:.25, eloWeight:.75, confidenceCap:65},
  baseball: {homeAdvantage:20, formWeight:.75, eloWeight:.25, confidenceCap:65},
  hockey: {homeAdvantage:30, formWeight:.70, eloWeight:.30, confidenceCap:70},
  "american-football": {homeAdvantage:48, formWeight:.60, eloWeight:.40, confidenceCap:70},
  "australian-football": {homeAdvantage:35, formWeight:.60, eloWeight:.40, confidenceCap:70},
  rugby: {homeAdvantage:35, formWeight:.60, eloWeight:.40, confidenceCap:70},
  volleyball: {homeAdvantage:25, formWeight:.45, eloWeight:.55, confidenceCap:65},
  "table-tennis": {homeAdvantage:0, formWeight:.25, eloWeight:.75, confidenceCap:60},
  handball: {homeAdvantage:35, formWeight:.60, eloWeight:.40, confidenceCap:70},
  mma: {homeAdvantage:0, formWeight:.25, eloWeight:.75, confidenceCap:55}
};
export function analyze(event: MoneyEvent, history: MoneyEvent[], votes: Vote[] = [], now = new Date(), weights: Record<string,number> = {}, calibration: {temperature:number; observations:number} = {temperature:1,observations:0}, options: {disableNeural?:boolean} = {}): Prediction {
  // Date-only fixtures are treated as starting at midnight to avoid hindsight.
  const cutoff = Math.min(now.getTime(), Date.parse(event.startsAt));
  const past = history.filter(e => e.id !== event.id && e.sport === event.sport &&
    e.competition === event.competition && e.status === "finished" && e.score &&
    Date.parse(e.startsAt) < cutoff && (e.timeKnown ? Date.parse(e.startsAt)+4*3600000 < cutoff : Date.parse(e.startsAt)+86400000 < cutoff))
    .sort((a,b) => Date.parse(b.startsAt)-Date.parse(a.startsAt));
  const teamRows = (name: string) => past.filter(e => e.home === name || e.away === name).slice(0,12);
  const homeRows = teamRows(event.home), awayRows = teamRows(event.away);
  const sample = Math.min(homeRows.length, awayRows.length);
  const total = past.reduce((v,e) => [v[0]+e.score![0],v[1]+e.score![1]], [0,0]);
  const defaults = event.sport === "football" ? [1.45,1.15] : event.sport === "baseball" ? [4.6,4.3] : event.sport === "basketball" ? [111,110] : event.sport === "american-football" ? [22,21] : event.sport === "australian-football" ? [82,78] : event.sport === "rugby" ? [24,22] : event.sport === "hockey" ? [2.8,2.7] : event.sport === "volleyball" ? [2.5,2] : event.sport === "table-tennis" ? [3,2] : event.sport === "handball" ? [27,25] : [1,1];
  const baseH = past.length ? total[0]/past.length : defaults[0];
  const baseA = past.length ? total[1]/past.length : defaults[1];
  function strength(rows: MoneyEvent[], team: string) {
    let scored=0, conceded=0, weight=0;
    rows.forEach((e,i) => { const w=Math.pow(.93,i); const h=e.home===team;
      scored+=w*e.score![h?0:1]; conceded+=w*e.score![h?1:0]; weight+=w; });
    const prior=(baseH+baseA)/2;
    return [(scored+5*prior)/(weight+5), (conceded+5*prior)/(weight+5)];
  }
  const hs=strength(homeRows,event.home), as=strength(awayRows,event.away);
  const profile = SPORT_MODEL_CONFIG[event.sport];
  const ratings = new Map<string,number>();
  for (const e of [...past].reverse()) {
    const h=ratings.get(e.home)??1500, a=ratings.get(e.away)??1500;
    const expected=1/(1+Math.pow(10,(a-h-profile.homeAdvantage)/400));
    const actual=e.score![0]===e.score![1] ? .5 : e.score![0]>e.score![1] ? 1 : 0;
    ratings.set(e.home,h+24*(actual-expected)); ratings.set(e.away,a+24*(expected-actual));
  }
  const elo=1/(1+Math.pow(10,((ratings.get(event.away)??1500)-(ratings.get(event.home)??1500)-profile.homeAdvantage)/400));
  let h: number, d=0, a: number, over=0, btts=0;
  let modelHome=elo;
  const modelName=event.sport==="football"||event.sport==="baseball"||event.sport==="hockey"?"Poisson":"Forme";
  if (event.sport === "football" || event.sport === "baseball" || event.sport === "hockey") {
    const muH=clamp((hs[0]+as[1]+baseH)/3,.15, event.sport==="baseball"?12:6);
    const muA=clamp((as[0]+hs[1]+baseA)/3,.15, event.sport==="baseball"?12:6);
    const hp=poisson(muH,40), ap=poisson(muA,40); h=0; a=0;
    for(let i=0;i<hp.length;i++) for(let j=0;j<ap.length;j++) {
      const p=hp[i]*ap[j]; if(i>j) h+=p; else if(i===j) d+=p; else a+=p;
      if(i+j>=3) over+=p; if(i>0 && j>0) btts+=p;
    }
    if (!sports[event.sport].draw) { h+=d*.5; a+=d*.5; d=0; }
    const decisive=1-d;
    modelHome=h;
    const w1=weights[modelName]??profile.formWeight, w2=weights.Elo??profile.eloWeight;
    h=(w1*h+w2*elo*decisive)/(w1+w2); a=decisive-h;
  } else {
    const hm=hs[0]-hs[1], am=as[0]-as[1];
    const spread=event.sport==="basketball"?12:event.sport==="american-football"?10:event.sport==="australian-football"?18:event.sport==="rugby"?8:1.5;
    const decisiveHome=sigmoid((hm-am)/spread+.15);
    const drawPrior=event.sport==="rugby"?.07:.015;
    const drawCount=past.filter(e=>e.score![0]===e.score![1]).length;
    d=sports[event.sport].draw?(drawCount+drawPrior*20)/(past.length+20):0;
    modelHome=decisiveHome*(1-d);
    const w1=weights[modelName]??profile.formWeight, w2=weights.Elo??profile.eloWeight;
    h=(w1*modelHome+w2*elo*(1-d))/(w1+w2); a=1-d-h;
  }
  const modelSelection=(x:number, draw:number)=>x>=Math.max(draw,1-x-draw)?"home":draw>=1-x-draw?"draw":"away";
  // Raw distributions from each internal component, before blending and
  // shrinkage. They are published in the prediction and stored in the
  // immutable ledger so each model can be evaluated on its own later.
  const drawSport = sports[event.sport].draw;
  const modelComponents: {model:string; probabilities:Record<string,number>}[] = [
    {model:modelName, probabilities: drawSport ? {home:modelHome,draw:d,away:Math.max(0,1-d-modelHome)} : {home:modelHome,away:Math.max(0,1-modelHome)}},
    {model:"Elo", probabilities: drawSport ? {home:elo*(1-d),draw:d,away:(1-elo)*(1-d)} : {home:elo,away:1-elo}}
  ];
  const modelVotes: Vote[]=[
    {source:modelName,selection:modelSelection(modelHome,d),weight:weights[modelName]??profile.formWeight},
    {source:"Elo",selection:modelSelection(elo*(1-d),d),weight:weights.Elo??profile.eloWeight}
  ];
  const internalLeader=modelSelection(h,d);
  const external=votes.filter(v=>v.weight>0 && ["home","draw","away"].includes(v.selection) && !modelVotes.some(m=>m.source===v.source));
  const externalLeader=external.length
    ? (["home","draw","away"] as const).map(selection=>({selection,weight:external.filter(v=>v.selection===selection).reduce((n,v)=>n+v.weight,0)})).sort((x,y)=>y.weight-x.weight)[0].selection
    : null;
  const externalDisagrees=Boolean(externalLeader && externalLeader!==internalLeader);
  // External tips can corroborate and strengthen the model, but a single feed must
  // never reverse the direction unanimously selected by the internal models.
  if(external.length && !externalDisagrees) {
    const sum=external.reduce((n,v)=>n+v.weight,0), share=.2;
    const shareOf=(selection:string)=>external.filter(v=>v.selection===selection).reduce((n,v)=>n+v.weight,0)/sum;
    h=(1-share)*h+share*shareOf("home");
    d=(1-share)*d+share*shareOf("draw");
    a=(1-share)*a+share*shareOf("away");
  }
  // Conservative evidence shrinkage: small samples must not produce impressive-looking probabilities.
  // This is a regularization step, not a claim that probabilities are calibrated.
  const evidence = sample / (sample + 8);
  const outcomeBaseline = sports[event.sport].draw ? 1/3 : .5;
  h = outcomeBaseline + (h - outcomeBaseline) * evidence;
  d = sports[event.sport].draw ? outcomeBaseline + (d - outcomeBaseline) * evidence : 0;
  a = sports[event.sport].draw ? 1 - h - d : 1 - h;
  over = .5 + (over - .5) * evidence;
  btts = .5 + (btts - .5) * evidence;
  // Neural challenger runs only after the offline chronological holdout gate passes.
  // It is blended conservatively with the incumbent; it never replaces the incumbent on its own.
  const neuralResult = options.disableNeural ? null : neuralProbabilities(event,past);
  if(neuralResult) {
    const neural=neuralResult.probabilities;
    const neuralDraw = sports[event.sport].draw ? neural[1] : 0;
    const neuralHome = neural[0];
    modelComponents.push({model:"Neural challenger", probabilities: sports[event.sport].draw
      ? {home:neuralHome,draw:neuralDraw,away:neural[2]}
      : {home:neuralHome,away:neural[1]}});
    h = h*.85 + neuralHome*.15;
    if(sports[event.sport].draw) d = d*.85 + neuralDraw*.15;
    a = sports[event.sport].draw ? 1-h-d : 1-h;
    // Keep the challenger visible in the model vote audit trail.
    modelVotes.push({source:"Neural challenger",selection:modelSelection(neuralHome,neuralDraw),weight:.15});
  }
  // Temperature scaling calibrates the complete outcome distribution without changing its ordering.
  if (calibration.observations >= 60 && Number.isFinite(calibration.temperature) && calibration.temperature > 0) {
    const raw = sports[event.sport].draw ? [h,d,a] : [h,a];
    const powered = raw.map(p => Math.pow(Math.max(1e-9,p), 1 / calibration.temperature));
    const sum = powered.reduce((total,p) => total + p, 0);
    const scaled = powered.map(p => p / sum);
    h = scaled[0];
    if (sports[event.sport].draw) d = scaled[1];
    a = scaled[scaled.length - 1];
  }
  const result = [
    {selection:"home", label:event.home, probability:h},
    ...(sports[event.sport].draw ? [{selection:"draw",label:"Match nul",probability:d}] : []),
    {selection:"away",label:event.away,probability:a}
  ].sort((x,y) => {
    // Floating-point noise must not turn a mathematically neutral forecast
    // into an arbitrary draw/away pick. Preserve the explicit home/draw/away order.
    const delta = y.probability - x.probability;
    return Math.abs(delta) < 1e-9 ? 0 : delta;
  });
  const picks: Pick[] = result.filter(x=>x.probability>0.46).map(x=>({market:"result",...x}));
  if (event.sport==="football") {
    const doubles=[{selection:"home-draw",label:event.home+" ou nul",probability:h+d},
      {selection:"draw-away",label:"Nul ou "+event.away,probability:d+a},
      {selection:"home-away",label:"Sans match nul",probability:h+a}].sort((x,y)=>y.probability-x.probability);
    // A double chance is neutral at 2/3 when the three 1X2 outcomes are equal.
    // Do not publish it as a useful pick unless it beats that baseline by 4 points.
    if(doubles[0].probability>0.46) picks.push({market:"double",...doubles[0]});
    const totalPick={market:"total25" as const,selection:over>=.5?"over":"under",label:over>=.5?"+ de 2,5 buts":"− de 2,5 buts",probability:Math.max(over,1-over)};
    const bttsPick={market:"btts" as const,selection:btts>=.5?"yes":"no",label:btts>=.5?"Les deux équipes marquent":"Au moins une équipe sans but",probability:Math.max(btts,1-btts)};
    if(totalPick.probability>0.46) picks.push(totalPick);
    if(bttsPick.probability>0.46) picks.push(bttsPick);
  }
  const valid=[...modelVotes,...external].filter(v=>v.weight>0 && ["home","draw","away"].includes(v.selection));
  const weight=valid.reduce((s,v)=>s+v.weight,0);
  // A market can legitimately have no selection above the strict 46% display threshold.
  // Keep the forecast calculable without publishing a below-threshold pick.
  const leader=picks[0]??result[0];
  const agreement=weight ? valid.filter(v=>v.selection===leader.selection).reduce((s,v)=>s+v.weight,0)/weight : null;
  const baseline=outcomeBaseline;
  const edge=Math.max(0,leader.probability-baseline);
  const confidence=Math.round(clamp(15+Math.min(sample,12)*3+(agreement===null?0:Math.max(0,agreement-.5)*10)+edge*25,15,Math.min(profile.confidenceCap,sample<5?35:sample<8?55:profile.confidenceCap)));
  const warnings:string[]=[];
  if(sample<5) warnings.push("Historique trop limité : les probabilités sont fortement rapprochées d'une estimation neutre.");
  else if(sample<8) warnings.push("Échantillon encore réduit : interpréter les probabilités avec prudence.");
  warnings.push("Les cotes 1xBet disponibles sont affichées comme référence de marché et utilisées pour calculer les cotes combinées; elles ne modifient pas les probabilités MONEY. Les absences, blessures, compositions et météo ne sont pas intégrées faute de flux vérifiés.");
  if(event.sport!=="football") warnings.push("Seul le marché vainqueur est publié pour ce sport : aucune ligne de total ou de handicap propre à cette rencontre n'a été vérifiée. Les marchés correspondants sont masqués plutôt que calculés avec une ligne générique.");
  if(event.sport==="football" && !picks.some(p=>p.market==="double")) warnings.push("Double chance masquée : sa probabilité ne dépasse pas suffisamment le niveau neutre de 66,7 %. Un taux élevé sans avantage mesurable n'est pas présenté comme un signal utile.");
  if(externalDisagrees) warnings.push("Les pronostics externes contredisent le consensus des modèles internes : ils sont signalés mais ne renversent pas seuls la sélection MONEY.");
  if(!external.length) warnings.push("Aucun pronostic externe indépendant vérifié n'a été reçu pour cette rencontre.");
  if(calibration.observations >= 60) warnings.push("Probabilités ajustées par calibration chronologique sur "+calibration.observations+" prévisions historiques réglées.");
  return {eventId:event.id,generatedAt:now.toISOString(),picks,outcomes:result,confidence,sample,agreement,votes:valid,
    ...(calibration.observations >= 60 ? {calibration:{method:"temperature-scaling" as const,temperature:calibration.temperature,observations:calibration.observations}} : {}),
    components:modelComponents,
    ...(neuralResult ? {neuralTrace:neuralResult.trace} : {}),
    dataQuality:sample>=10?"good":sample>=5?"medium":"low",
    warnings,
    explanation:sample<5 ? "Estimation prudente : moins de cinq matchs récents par équipe dans cette compétition. Le modèle réduit volontairement les écarts de probabilité." :
    "Estimation issue des résultats antérieurs au coup d'envoi, de la forme récente, d'un classement Elo et, si disponibles, de pronostics externes. " +
    (calibration.observations >= 60 ? "Les probabilités ont été recalibrées sur un historique de prévisions réglées." : "Les probabilités ne sont pas encore calibrées sur un échantillon indépendant.") + " Elles ne garantissent aucun résultat."};
}
export function learnedTemperature(events: MoneyEvent[], forecasts: Prediction[], sport: MoneyEvent["sport"], now = new Date()): {temperature:number;observations:number} {
  const byId = new Map(events.map(event => [event.id,event]));
  const rows: {probabilities:number[];actual:number}[] = [];
  for (const forecast of forecasts) {
    const event = byId.get(forecast.eventId);
    const kickoff = event ? Date.parse(event.startsAt) : Number.NaN;
    const generated = Date.parse(forecast.generatedAt);
    if (!event || event.sport !== sport || event.status !== "finished" || !event.score ||
        !Number.isFinite(kickoff) || !Number.isFinite(generated) || generated >= kickoff || kickoff >= now.getTime()) continue;
    const outcomes = forecast.outcomes;
    if (!outcomes || outcomes.length !== (sports[sport].draw ? 3 : 2)) continue;
    const actualSelection = event.score[0] > event.score[1] ? "home" : event.score[0] === event.score[1] ? "draw" : "away";
    const actual = outcomes.findIndex(outcome => outcome.selection === actualSelection);
    const probabilities = outcomes.map(outcome => outcome.probability);
    const total = probabilities.reduce((sum,p) => sum + p, 0);
    if (actual < 0 || probabilities.some(p => !Number.isFinite(p) || p <= 0) || !Number.isFinite(total) || total <= 0) continue;
    rows.push({probabilities:probabilities.map(p => p / total),actual});
  }
  if (rows.length < 60) return {temperature:1,observations:rows.length};
  let bestTemperature = 1;
  let bestLoss = Number.POSITIVE_INFINITY;
  for (let step = 20; step <= 100; step++) {
    const temperature = step / 40;
    let loss = 0;
    for (const row of rows) {
      const powered = row.probabilities.map(p => Math.pow(Math.max(1e-9,p),1/temperature));
      const total = powered.reduce((sum,p) => sum + p,0);
      loss -= Math.log(Math.max(1e-12,powered[row.actual] / total));
    }
    loss = loss / rows.length + 0.02 * Math.pow(Math.log(temperature),2);
    if (loss < bestLoss) { bestLoss = loss; bestTemperature = temperature; }
  }
  return {temperature:bestTemperature,observations:rows.length};
}

export function settle(event: MoneyEvent, pick: Pick): "win" | "loss" | "pending" | "void" {
  if(event.status==="postponed") return "void";
  if(event.status!=="finished" || !event.score) return "pending";
  const [h,a]=event.score, r=h>a?"home":h===a?"draw":"away";
  let win=false;
  if(pick.market==="result") win=pick.selection===r;
  if(pick.market==="double") win=pick.selection.split("-").includes(r);
  if(pick.market==="total25") win=pick.selection===(h+a>=3?"over":"under");
  if(pick.market==="btts") win=pick.selection===(h>0&&a>0?"yes":"no");
  if(pick.market==="total") {
    const line=event.sport==="basketball"?220.5:event.sport==="baseball"?8.5:event.sport==="hockey"?5.5:event.sport==="australian-football"?160.5:event.sport==="rugby"?45.5:event.sport==="volleyball"?3.5:event.sport==="table-tennis"?3.5:event.sport==="handball"?54.5:44.5;
    win=pick.selection===(h+a>line?"over":"under");
  }
  if(pick.market==="handicap") {
    const line=event.sport==="basketball"?5.5:event.sport==="baseball"?1.5:event.sport==="hockey"?1.5:event.sport==="australian-football"?12.5:event.sport==="rugby"?5.5:event.sport==="volleyball"?1.5:event.sport==="table-tennis"?1.5:event.sport==="handball"?4.5:3.5;
    // The model's home selection means home -line; away means away +line.
    // With half-point lines there is no push: compare the adjusted away score directly.
    win=pick.selection==="home"?h>a+line:pick.selection==="away"?a+line>h:false;
  }
  return win?"win":"loss";
}
export function combinations(items: {event: MoneyEvent; prediction: Prediction}[]) {
  const unique=[...new Map(items.filter(x=>x.prediction.picks.length>0).map(x=>[x.event.id,x])).values()];
  const sorted=[...unique].sort((a,b)=>b.prediction.picks[0].probability-a.prediction.picks[0].probability);
  const result: {event:MoneyEvent; prediction:Prediction}[][]=[];
  const seen=new Set<string>();
  for(let offset=0;offset<Math.min(6,sorted.length-1);offset++) {
    const legs=[sorted[offset], sorted[offset+1]];
    const key=legs.map(x=>x.event.id).sort().join("|");
    if(!seen.has(key)) {seen.add(key); result.push(legs);}
  }
  return result;
}

export function learnedWeights(events: MoneyEvent[], forecasts: Prediction[], sport: MoneyEvent["sport"], now=new Date()): Record<string,number> {
  const byId=new Map(events.map(e=>[e.id,e])), stats=new Map<string,{wins:number;total:number}>();
  for(const p of forecasts) {
    const e=byId.get(p.eventId);
    if(!e||e.sport!==sport||e.status!=="finished"||!e.score||Date.parse(p.generatedAt)>=Date.parse(e.startsAt)||Date.parse(e.startsAt)>=now.getTime()) continue;
    const actual=e.score[0]>e.score[1]?"home":e.score[0]===e.score[1]?"draw":"away";
    for(const v of p.votes) {
      const s=stats.get(v.source)??{wins:0,total:0};
      s.total++; if(v.selection===actual) s.wins++; stats.set(v.source,s);
    }
  }
  const result:Record<string,number>={};
  const profile=SPORT_MODEL_CONFIG[sport];
  const modelName=sport==="football"||sport==="baseball"||sport==="hockey"?"Poisson":"Forme";
  for(const [name,s] of stats) if(s.total>=20) {
    const rate=(s.wins+3)/(s.total+6);
    const prior=name==="Elo"?profile.eloWeight:name===modelName?profile.formWeight:.55;
    result[name]=Math.max(.1,prior*(.5+rate));
  }
  return result;
}
