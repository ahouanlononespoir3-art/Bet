import snapshot from "../../../data/snapshot.json";
import type { Snapshot, MoneyEvent, Prediction } from "./types";
import { analyze, learnedTemperature, learnedWeights, settle } from "./engine";
export const data = snapshot as unknown as Snapshot;

function beninDayStart(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Porto-Novo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return new Date(`${values.year}-${values.month}-${values.day}T00:00:00+01:00`);
}

export function upcoming(days = 2, now = new Date(), calculateMissing = true): {event:MoneyEvent; prediction:Prediction}[] {
  const saved = new Map(data.forecasts.map(p => [p.eventId, {...p,picks:p.picks.filter(x=>x.probability>0.46),outcomes:p.outcomes?.filter(x=>x.probability>0.46)}]));
  const start = beninDayStart(now).getTime();
  const end = start + Math.max(1, days) * 86400000;
  return data.events.filter(e => e.status === "scheduled" &&
    Date.parse(e.startsAt) >= start && Date.parse(e.startsAt) < end)
    .sort((a,b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .map(event => ({
      event,
      prediction: saved.get(event.id) ?? (calculateMissing ? analyze(
        event, data.events, [], now, learnedWeights(data.events, data.forecasts, event.sport, now),
        learnedTemperature(data.events, data.forecasts, event.sport, now)
      ) : {
        eventId: event.id, generatedAt: now.toISOString(), picks: [], confidence: 0,
        sample: 0, agreement: null, votes: [],
        explanation: "Analyse non calculée dans le calendrier afin d'accélérer son affichage.",
      }),
    }));
}

export function history(now = new Date()) {
  const events = new Map(data.events.map(e => [e.id, e]));
  return data.forecasts.flatMap(prediction => {
    const event = events.get(prediction.eventId);
    if (!event || event.status !== "finished") return [];
    const score = event.score;
    if (!score || !Number.isFinite(score[0]) || !Number.isFinite(score[1])) return [];
    const kickoff = Date.parse(event.startsAt);
    if (!Number.isFinite(kickoff) || kickoff > now.getTime()) return [];
    const visiblePrediction={...prediction,picks:prediction.picks.filter(x=>x.probability>0.46),outcomes:prediction.outcomes?.filter(x=>x.probability>0.46)};
    if(!visiblePrediction.picks.length) return [];
    return [{event, prediction:visiblePrediction, outcome: settle(event, visiblePrediction.picks[0])}];
  }).sort((a,b) => Date.parse(b.event.startsAt) - Date.parse(a.event.startsAt));
}
