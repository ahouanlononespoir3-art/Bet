import { readFileSync, writeFileSync } from "node:fs";
import { analyze, learnedTemperature, learnedWeights, settle } from "../src/lib/money/engine";
import type { MoneyEvent, Sport, Snapshot } from "../src/lib/money/types";
import { sports } from "../src/lib/money/types";

const snapshot = JSON.parse(readFileSync("data/snapshot.json", "utf8")) as Snapshot;
const finished = snapshot.events
  .filter(event => event.status === "finished" && event.score)
  .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
const selections = (sport: Sport) => sports[sport].draw ? ["home", "draw", "away"] : ["home", "away"];
type Row = {
  event: MoneyEvent;
  prediction: ReturnType<typeof analyze>;
  actual: string;
  won: boolean;
  actualProbability: number;
  baselineProbability: number;
  baselineWon: boolean;
  baselineOutcomes: {selection:string;probability:number}[];
};
const rowsBySport = new Map<Sport, Row[]>();

// Rolling-origin evaluation: each match is evaluated using only information
// that existed before its kickoff. Same-time matches never train each other.
for (const sport of Object.keys(sports) as Sport[]) {
  const allSportResults = finished.filter(event => event.sport === sport);
  const candidates = allSportResults.slice(-1000);
  const classes = selections(sport);
  const counts = Object.fromEntries(classes.map(key => [key, 1])) as Record<string, number>;
  const firstKickoff = candidates.length ? Date.parse(candidates[0].startsAt) : Number.POSITIVE_INFINITY;
  for (const old of allSportResults.filter(event => Date.parse(event.startsAt) < firstKickoff)) {
    const key = old.score![0] > old.score![1] ? "home" : old.score![0] === old.score![1] ? "draw" : "away";
    if (key in counts) counts[key]++;
  }
  const rows: Row[] = [];
  let index = 0;
  while (index < candidates.length) {
    const kickoff = Date.parse(candidates[index].startsAt);
    let end = index + 1;
    while (end < candidates.length && Date.parse(candidates[end].startsAt) === kickoff) end++;
    const totalPrior = classes.reduce((sum,key) => sum + counts[key],0);
    const baselineOutcomes = classes.map(selection => ({selection,probability:counts[selection]/totalPrior}));
    const baseline = [...baselineOutcomes].sort((a,b)=>b.probability-a.probability)[0];
    for (const event of candidates.slice(index,end)) {
      if (!Number.isFinite(kickoff)) continue;
      const trainingCutoff = new Date(kickoff);
      const weights = learnedWeights(snapshot.events, snapshot.forecasts, sport, trainingCutoff);
      const temperature = learnedTemperature(snapshot.events, snapshot.forecasts, sport, trainingCutoff);
      const predictionAt = new Date(kickoff + (event.timeKnown ? 5 : 24) * 3600000);
      const prediction = analyze(event, snapshot.events, [], predictionAt, weights, temperature, {disableNeural:true});
      const actual = event.score![0] > event.score![1] ? "home"
        : event.score![0] === event.score![1] ? "draw" : "away";
      const actualProbability = prediction.outcomes?.find(outcome => outcome.selection === actual)?.probability;
      const picked = prediction.picks[0];
      if (!picked || actualProbability === undefined || !Number.isFinite(actualProbability)) continue;
      rows.push({
        event, prediction, actual, won:settle(event,picked)==="win", actualProbability,
        baselineProbability:counts[actual]/totalPrior, baselineWon:baseline.selection===actual,
        baselineOutcomes
      });
    }
    // Add results only after every match at this kickoff has been evaluated.
    for (const event of candidates.slice(index,end)) {
      const key = event.score![0] > event.score![1] ? "home" : event.score![0] === event.score![1] ? "draw" : "away";
      if (key in counts) counts[key]++;
    }
    index = end;
  }
  rowsBySport.set(sport,rows);
}

const pct = (value: number | null) => value === null ? "—" : (value*100).toFixed(1)+" %";
const metric = (value: number | null) => value === null ? "—" : value.toFixed(4);
const summarize = (rows: Row[]) => {
  if (!rows.length) return {count:0,accuracy:null,baselineAccuracy:null,brier:null,baselineBrier:null,logLoss:null,baselineLogLoss:null};
  const modelBrier = rows.reduce((sum,row) => sum + (row.prediction.outcomes ?? []).reduce((score,outcome) =>
    score + (outcome.probability-(outcome.selection===row.actual?1:0))**2,0),0)/rows.length;
  const baselineBrier = rows.reduce((sum,row) => sum + row.baselineOutcomes.reduce((score,outcome) =>
    score + (outcome.probability-(outcome.selection===row.actual?1:0))**2,0),0)/rows.length;
  return {
    count:rows.length,
    accuracy:rows.filter(row=>row.won).length/rows.length,
    baselineAccuracy:rows.filter(row=>row.baselineWon).length/rows.length,
    brier:modelBrier,baselineBrier,
    logLoss:rows.reduce((sum,row)=>sum-Math.log(Math.max(1e-12,row.actualProbability)),0)/rows.length,
    baselineLogLoss:rows.reduce((sum,row)=>sum-Math.log(Math.max(1e-12,row.baselineProbability)),0)/rows.length
  };
};

const report = (Object.keys(sports) as Sport[]).map(sport => ({sport,...summarize(rowsBySport.get(sport)??[])}));
const total = summarize([...rowsBySport.values()].flat());
const date = new Date().toISOString().slice(0,10);
const lines = [
  "# Performance MONEY", "",
  "## Évaluation chronologique multi-sports", "",
  "Chaque sport est évalué séparément, sur les 1 000 derniers résultats disponibles au maximum. Les paramètres appris et les fréquences de référence sont limités aux rencontres antérieures au coup d’envoi. Les rencontres ayant exactement le même horaire ne s’entraînent pas mutuellement.", "",
  "Le benchmark est une prévision simple fondée sur la fréquence historique des issues du même sport, avec lissage de Laplace. Le Brier et le log loss sont des scores probabilistes (plus bas = meilleur). Une absence de données suffisantes n’est pas interprétée comme une performance nulle.", "",
  "| Sport | Matchs | Réussite MONEY | Réussite fréquence | Brier MONEY | Brier fréquence | Log loss MONEY | Log loss fréquence |",
  "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ...report.map(row => "| "+sports[row.sport].name+" | "+row.count+" | "+pct(row.accuracy)+" | "+pct(row.baselineAccuracy)+" | "+metric(row.brier)+" | "+metric(row.baselineBrier)+" | "+metric(row.logLoss)+" | "+metric(row.baselineLogLoss)+" |"),
  "",
  "## Ensemble des sports", "",
  "| Indicateur | MONEY |",
  "| --- | ---: |",
  "| Rencontres évaluées | "+total.count+" |",
  "| Réussite du meilleur choix | "+pct(total.accuracy)+" |",
  "| Réussite du benchmark fréquence | "+pct(total.baselineAccuracy)+" |",
  "| Brier multiclasses | "+metric(total.brier)+" (benchmark "+metric(total.baselineBrier)+") |",
  "| Log loss | "+metric(total.logLoss)+" (benchmark "+metric(total.baselineLogLoss)+") |",
  "| Données disponibles jusqu’au | "+date+" |",
  "",
  "## Limites", "",
  "Ce backtest reconstruit les estimations avec le moteur actuel : il ne représente pas exactement les pronostics historiques affichés aux utilisateurs. Les volumes de données diffèrent fortement selon les sports. Les résultats avec moins de 50 rencontres restent exploratoires et ne justifient pas un réglage automatique des paramètres. Le challenger neuronal actuel est exclu de ce backtest historique : ses poids ont été entraînés sur les données les plus récentes et les appliquer aux anciennes rencontres créerait une fuite temporelle. Sa validation est rapportée séparément sur son holdout chronologique indépendant. Aucun modèle n’est déclaré supérieur sans amélioration cohérente des scores probabilistes sur un échantillon indépendant.", ""
].join("\n");
writeFileSync("PERFORMANCE.md",lines);
console.log("Bilan multi-sports calculé :",total.count,"rencontres.");
for (const row of report) console.log(sports[row.sport].name+":",row.count,"matchs | réussite",pct(row.accuracy),"| Brier",metric(row.brier),"| log loss",metric(row.logLoss));
