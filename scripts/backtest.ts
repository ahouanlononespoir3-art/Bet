import { readFileSync, writeFileSync } from "node:fs";
import { analyze, settle } from "../src/lib/money/engine";
import type { Snapshot } from "../src/lib/money/types";

const snapshot = JSON.parse(readFileSync("data/snapshot.json", "utf8")) as Snapshot;
const finished = snapshot.events
  .filter(event => event.sport === "football" && event.status === "finished" && event.score)
  .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));

// Rolling-origin evaluation: each prediction only sees results available before its kickoff.
const rows = finished.slice(-1000).flatMap(event => {
  const at = new Date(Date.parse(event.startsAt) + (event.timeKnown ? 5 : 24) * 3600000);
  const prediction = analyze(event, snapshot.events, [], at);
  const actual = settle(event, prediction.picks[0]);
  if (actual !== "win" && actual !== "loss") return [];
  const actualSelection = event.score![0] > event.score![1] ? "home"
    : event.score![0] === event.score![1] ? "draw" : "away";
  const actualProbability = prediction.outcomes?.find(outcome => outcome.selection === actualSelection)?.probability ?? 0;
  const topProbability = prediction.picks[0].probability;
  return [{ event, prediction, actual, actualSelection, actualProbability, topProbability }];
});

const count = rows.length;
const wins = rows.filter(row => row.actual === "win").length;
const accuracy = count ? wins / count : null;
const homeBaseline = count ? rows.filter(row => row.actualSelection === "home").length / count : null;
const topPickBrier = count ? rows.reduce((sum, row) => sum + (row.topProbability - (row.actual === "win" ? 1 : 0)) ** 2, 0) / count : null;
const multiclassBrier = count ? rows.reduce((sum, row) => {
  const probabilities = row.prediction.outcomes ?? [];
  return sum + probabilities.reduce((score, outcome) => score + (outcome.probability - (outcome.selection === row.actualSelection ? 1 : 0)) ** 2, 0);
}, 0) / count : null;
const logLoss = count ? rows.reduce((sum, row) => sum - Math.log(Math.max(1e-12, row.actualProbability)), 0) / count : null;
const probabilityBands = [
  ["< 50 %", 0, .5], ["50–59 %", .5, .6], ["60–69 %", .6, .7],
  ["70–79 %", .7, .8], ["80–89 %", .8, .9], ["90–100 %", .9, 1.000001],
] as const;
const calibration = probabilityBands.map(([label, low, high]) => {
  const band = rows.filter(row => row.topProbability >= low && row.topProbability < high);
  return {
    label, count: band.length,
    predicted: band.length ? band.reduce((sum, row) => sum + row.topProbability, 0) / band.length : null,
    observed: band.length ? band.filter(row => row.actual === "win").length / band.length : null,
  };
});
const confidenceBands = [["Faible", 0, 55], ["Moyenne", 55, 75], ["Élevée", 75, 101]] as const;
const confidence = confidenceBands.map(([label, low, high]) => {
  const band = rows.filter(row => row.prediction.confidence >= low && row.prediction.confidence < high);
  return { label, count: band.length, rate: band.length ? band.filter(row => row.actual === "win").length / band.length : null };
});
const pct = (value: number | null) => value === null ? "Non calculable" : (value * 100).toFixed(1) + " %";
const metric = (value: number | null) => value === null ? "Non calculable" : value.toFixed(4);
const date = new Date().toISOString().slice(0, 10);
const lines = [
  "# Performance", "", "## Évaluation rétrospective", "",
  "Test chronologique à origine glissante sur les 1 000 dernières rencontres de football terminées disponibles. Chaque estimation est calculée à partir des seules données antérieures au coup d’envoi. Les probabilités historiques réellement publiées ne sont pas conservées : ce test mesure donc le modèle actuel sur un passé reconstruit et non les pronostics qui auraient été affichés à l’époque.", "",
  "| Indicateur | Valeur |", "| --- | ---: |",
  "| Rencontres évaluées | " + count + " |",
  "| Réussite du meilleur choix 1X2 | " + pct(accuracy) + " |",
  "| Référence : toujours choisir le domicile | " + pct(homeBaseline) + " |",
  "| Brier binaire du meilleur choix (référence 0,25 à 50 %) | " + metric(topPickBrier) + " |",
  "| Brier multiclasses 1X2 (référence uniforme ≈ 0,6667) | " + metric(multiclassBrier) + " |",
  "| Log loss 1X2 (plus bas est meilleur) | " + metric(logLoss) + " |",
  "| Données disponibles jusqu’au | " + date + " |", "",
  "## Calibration des probabilités du meilleur choix", "",
  "| Probabilité annoncée | Rencontres | Moyenne annoncée | Réussite observée |", "| --- | ---: | ---: | ---: |",
  ...calibration.map(row => "| " + row.label + " | " + row.count + " | " + pct(row.predicted) + " | " + pct(row.observed) + " |"), "",
  "## Résultats par niveau de confiance", "", "| Niveau | Rencontres | Réussite |", "| --- | ---: | ---: |",
  ...confidence.map(row => "| " + row.label + " | " + row.count + " | " + pct(row.rate) + " |"), "",
  "Le Brier multiclasses additionne les erreurs sur les trois issues (domicile, nul, extérieur). Le Brier binaire évalue la probabilité du meilleur choix comme événement réussite/échec. Les références indiquées sont des repères théoriques, pas des résultats garantis. Un échantillon plus large et une validation chronologique indépendante restent nécessaires.", ""
].join("\n");
writeFileSync("PERFORMANCE.md", lines);
console.log("Bilan chronologique calculé sur", count, "rencontres.");
