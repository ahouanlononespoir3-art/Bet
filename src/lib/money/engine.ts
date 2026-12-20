import type { MoneyEvent, Pick, Prediction, Vote } from "./types";
import { sports } from "./types";

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
function poisson(lambda: number, max = 16) {
  const p = [Math.exp(-lambda)];
  for (let i=1;i<=max;i++) p.push(p[i-1]*lambda/i);
  return p;
}
function sigmoid(x: number) { return 1/(1+Math.exp(-x)); }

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
  handball: {homeAdvantage:35, formWeight:.60, eloWeight:.40, confidenceCap:70}
};
export function analyze(event: MoneyEvent, history: MoneyEvent[], votes: Vote[] = [], now = new Date(), weights: Record<string,number> = {}): Prediction {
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
  const modelVotes: Vote[]=[
    {source:modelName,selection:modelSelection(modelHome,d),weight:weights[modelName]??(modelName==="Poisson"?.75:.55)},
    {source:"Elo",selection:modelSelection(elo*(1-d),d),weight:weights.Elo??(modelName==="Poisson"?.25:.45)}
  ];
  const external=votes.filter(v=>v.weight>0 && ["home","draw","away"].includes(v.selection) && !modelVotes.some(m=>m.source===v.source));
  if(external.length) {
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
  const result = [
    {selection:"home", label:event.home, probability:h},
    ...(sports[event.sport].draw ? [{selection:"draw",label:"Match nul",probability:d}] : []),
    {selection:"away",label:event.away,probability:a}
  ].sort((x,y)=>y.probability-x.probability);
  const picks: Pick[] = [{market:"result",...result[0]}];
  if (event.sport==="football") {
    const doubles=[{selection:"home-draw",label:event.home+" ou nul",probability:h+d},
      {selection:"draw-away",label:"Nul ou "+event.away,probability:d+a},
      {selection:"home-away",label:"Sans match nul",probability:h+a}].sort((x,y)=>y.probability-x.probability);
    picks.push({market:"double",...doubles[0]});
    picks.push({market:"total25",selection:over>=.5?"over":"under",label:over>=.5?"+ de 2,5 buts":"− de 2,5 buts",probability:Math.max(over,1-over)});
    picks.push({market:"btts",selection:btts>=.5?"yes":"no",label:btts>=.5?"Les deux équipes marquent":"Au moins une équipe sans but",probability:Math.max(btts,1-btts)});
  } else if(event.sport==="basketball"||event.sport==="baseball"||event.sport==="hockey"||event.sport==="american-football"||event.sport==="australian-football"||event.sport==="rugby"||event.sport==="volleyball"||event.sport==="table-tennis"||event.sport==="handball") {
    const leagueMean=past.length?past.reduce((n,e)=>n+e.score![0]+e.score![1],0)/past.length:(event.sport==="basketball"?220:event.sport==="baseball"?8.5:event.sport==="hockey"?5.5:event.sport==="australian-football"?160:event.sport==="rugby"?46:event.sport==="volleyball"?4.5:event.sport==="table-tennis"?4.5:event.sport==="handball"?54:44);
    const spread=event.sport==="basketball"?28:event.sport==="baseball"?4:event.sport==="hockey"?2.8:event.sport==="australian-football"?38:event.sport==="rugby"?22:event.sport==="volleyball"?1.6:event.sport==="table-tennis"?1.4:event.sport==="handball"?8:18;
    const totalMean=Math.max(1,past.length ? (hs[0]+as[0]) : leagueMean);
    const line=event.sport==="basketball"?220.5:event.sport==="baseball"?8.5:event.sport==="hockey"?5.5:event.sport==="australian-football"?160.5:event.sport==="rugby"?45.5:event.sport==="volleyball"?3.5:event.sport==="table-tennis"?3.5:event.sport==="handball"?54.5:44.5;
    const over=1-sigmoid((line+.5-totalMean)/(spread*.55));
    const totalLabel=event.sport==="volleyball"||event.sport==="table-tennis"?"sets":event.sport==="handball"?"buts":event.sport==="basketball"||event.sport==="american-football"||event.sport==="australian-football"||event.sport==="rugby"||event.sport==="baseball"?"points":"buts";
    picks.push({market:"total",selection:over>=.5?"over":"under",label:(over>=.5?"+ de ":"− de ")+line.toString().replace(".",",")+" "+totalLabel,probability:Math.max(over,1-over)});
    const homeEdge=hs[0]-as[0];
    const handicapLine=event.sport==="basketball"?5.5:event.sport==="baseball"?1.5:event.sport==="hockey"?1.5:event.sport==="australian-football"?12.5:event.sport==="rugby"?5.5:event.sport==="volleyball"?1.5:event.sport==="table-tennis"?1.5:event.sport==="handball"?4.5:3.5;
    const cover=sigmoid((homeEdge-handicapLine)/(spread*.2));
    picks.push({market:"handicap",selection:cover>=.5?"home":"away",label:(cover>=.5?event.home+" − ":"")+handicapLine.toString().replace(".",",")+(cover>=.5?" points": " · "+event.away+" + "+handicapLine.toString().replace(".",",")),probability:Math.max(cover,1-cover)});
  }
  const valid=[...modelVotes,...external].filter(v=>v.weight>0 && ["home","draw","away"].includes(v.selection));
  const weight=valid.reduce((s,v)=>s+v.weight,0);
  const agreement=weight ? valid.filter(v=>v.selection===picks[0].selection).reduce((s,v)=>s+v.weight,0)/weight : null;
  const baseline=outcomeBaseline;
  const edge=Math.max(0,picks[0].probability-baseline);
  const confidence=Math.round(clamp(15+Math.min(sample,12)*3+(agreement===null?0:Math.max(0,agreement-.5)*10)+edge*25,15,Math.min(profile.confidenceCap,sample<5?35:sample<8?55:profile.confidenceCap)));
  const warnings:string[]=[];
  if(sample<5) warnings.push("Historique trop limité : les probabilités sont fortement rapprochées d'une estimation neutre.");
  else if(sample<8) warnings.push("Échantillon encore réduit : interpréter les probabilités avec prudence.");
  warnings.push("Les cotes 1xBet disponibles sont affichées comme référence de marché et utilisées pour calculer les cotes combinées; elles ne modifient pas les probabilités MONEY. Les absences, blessures, compositions et météo ne sont pas intégrées faute de flux vérifiés.");
  if(!external.length) warnings.push("Aucun pronostic externe indépendant vérifié n'a été reçu pour cette rencontre.");
  return {eventId:event.id,generatedAt:now.toISOString(),picks,outcomes:result,confidence,sample,agreement,votes:valid,
    dataQuality:sample>=10?"good":sample>=5?"medium":"low",
    warnings,
    explanation:sample<5 ? "Estimation prudente : moins de cinq matchs récents par équipe dans cette compétition. Le modèle réduit volontairement les écarts de probabilité." :
    "Estimation issue des résultats antérieurs au coup d'envoi, de la forme récente, d'un classement Elo et, si disponibles, de pronostics externes. Probabilités non garanties et non encore calibrées sur un échantillon indépendant."};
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
  const unique=[...new Map(items.map(x=>[x.event.id,x])).values()];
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
  for(const [name,s] of stats) if(s.total>=20) {
    const rate=(s.wins+3)/(s.total+6);
    const prior=name==="Poisson"?.75:name==="Elo"?.25:.55;
    result[name]=Math.max(.1,prior*(.5+rate));
  }
  return result;
}
