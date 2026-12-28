import { data } from "@/lib/money/data";
import { neuralTrace } from "@/lib/money/engine";
import type { MoneyEvent } from "@/lib/money/types";
import learnedRegistry from "../../../../../data/learned-models.json";

export const dynamic = "force-dynamic";


type ModelRecord = {
  status?: string; observations?: number; trainingObservations?: number;
  tuningObservations?: number; validationObservations?: number;
  validationBrier?: number; baselineBrier?: number; improvement?: number;
  architecture?: { type?: string; inputSize?: number; hiddenSize?: number; classes?: string[] };
};

function publicRegistry() {
  const registry = learnedRegistry as { trainedAt?: string | null; summary?: Record<string, unknown>; models?: Record<string, ModelRecord> };
  return {
    trainedAt: registry.trainedAt ?? null,
    summary: registry.summary ?? {},
    models: Object.entries(registry.models ?? {}).map(([key, model]) => ({
      key, sport: key.endsWith(":result") ? key.slice(0, -7) : key,
      status: model.status ?? "unknown", observations: model.observations ?? 0,
      trainingObservations: model.trainingObservations ?? 0,
      tuningObservations: model.tuningObservations ?? 0,
      validationObservations: model.validationObservations ?? 0,
      validationBrier: Number.isFinite(model.validationBrier) ? model.validationBrier : null,
      baselineBrier: Number.isFinite(model.baselineBrier) ? model.baselineBrier : null,
      improvement: Number.isFinite(model.improvement) ? model.improvement : null,
      architecture: model.architecture ?? null,
    })),
  };
}

export async function GET(request: Request) {
  const now = Date.now();
  const requestedId = new URL(request.url).searchParams.get("eventId");
  const upcoming = data.events
    .filter(event => event.status === "scheduled" && Number.isFinite(Date.parse(event.startsAt)) && Date.parse(event.startsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const registryModels = (learnedRegistry as { models?: Record<string, ModelRecord> }).models ?? {};
  const event = (requestedId ? upcoming.find(item => item.id === requestedId) : undefined)
    ?? upcoming.find(item => registryModels[item.sport + ":result"]?.status === "challenger-approved")
    ?? upcoming[0];
  const choicePool = upcoming.slice(0, 100);
  if (event && !choicePool.some(item => item.id === event.id)) choicePool.push(event);
  const eventChoices = choicePool.map(item => ({
    id: item.id, sport: item.sport, competition: item.competitionName,
    home: item.home, away: item.away, startsAt: item.startsAt,
  }));

  if (!event) {
    return Response.json({ registry: publicRegistry(), events: eventChoices, status: "no-upcoming-event", event: null, trace: null,
      note: "Aucun match futur disponible dans le snapshot actuel." },
      { headers: { "Cache-Control": "no-store" } });
  }

  // Keep exactly the same sport, competition and time cut-off as MONEY's
  // production analysis. No post-kickoff result can enter the trace.
  const cutoff = Math.min(now, Date.parse(event.startsAt));
  const history = data.events.filter((item: MoneyEvent) =>
    item.id !== event.id && item.sport === event.sport &&
    item.competition === event.competition && item.status === "finished" && item.score &&
    Date.parse(item.startsAt) < cutoff &&
    (item.timeKnown ? Date.parse(item.startsAt) + 4 * 3600000 < cutoff
      : Date.parse(item.startsAt) + 86400000 < cutoff)
  ).sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));

  const trace = neuralTrace(event, history);
  return Response.json({
    registry: publicRegistry(),
    events: eventChoices,
    status: trace ? "active-model-trace" : "no-approved-model",
    event: { id: event.id, sport: event.sport, competition: event.competitionName,
      home: event.home, away: event.away, startsAt: event.startsAt },
    trace,
    note: trace
      ? "Activations et contributions calculées à partir du réseau approuvé et des données disponibles avant le coup d'envoi."
      : "Aucun challenger neuronal approuvé et compatible pour ce sport. Aucune activation réelle ne peut être affichée.",
  }, { headers: { "Cache-Control": "no-store" } });
}
