import { data } from "@/lib/money/data";
import { neuralTrace } from "@/lib/money/engine";
import type { MoneyEvent } from "@/lib/money/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const now = Date.now();
  const requestedId = new URL(request.url).searchParams.get("eventId");
  const upcoming = data.events
    .filter(event => event.status === "scheduled" && Number.isFinite(Date.parse(event.startsAt)) && Date.parse(event.startsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const event = (requestedId ? upcoming.find(item => item.id === requestedId) : undefined) ?? upcoming[0];

  if (!event) {
    return Response.json({ status: "no-upcoming-event", event: null, trace: null,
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
    status: trace ? "active-model-trace" : "no-approved-model",
    event: { id: event.id, sport: event.sport, competition: event.competitionName,
      home: event.home, away: event.away, startsAt: event.startsAt },
    trace,
    note: trace
      ? "Activations et contributions calculées à partir du réseau approuvé et des données disponibles avant le coup d'envoi."
      : "Aucun challenger neuronal approuvé et compatible pour ce sport. Aucune activation réelle ne peut être affichée.",
  }, { headers: { "Cache-Control": "no-store" } });
}
