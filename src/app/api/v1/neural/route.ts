import { NextResponse } from "next/server";
import { data } from "@/lib/money/data";
import { inspectNeuralNetwork } from "@/lib/money/engine";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const eventId = url.searchParams.get("eventId");
  const now = Date.now();

  if (!eventId) {
    const rows = data.events
      .filter(event => event.status === "scheduled" && Date.parse(event.startsAt) >= now)
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
      .slice(0, 150)
      .map(event => ({
        id: event.id,
        sport: event.sport,
        competition: event.competitionName || event.competition,
        home: event.home,
        away: event.away,
        startsAt: event.startsAt,
      }));
    return NextResponse.json({ updatedAt: data.updatedAt, events: rows });
  }

  const event = data.events.find(item => item.id === eventId);
  if (!event) return NextResponse.json({ error: "Rencontre introuvable." }, { status: 404 });
  if (event.status !== "scheduled" || Date.parse(event.startsAt) <= now) {
    return NextResponse.json({
      event: { id: event.id, home: event.home, away: event.away, sport: event.sport },
      inspection: {
        status: "waiting",
        sport: event.sport,
        reason: "L'inspection neuronale pré-match est disponible uniquement avant le coup d'envoi.",
      },
    });
  }

  return NextResponse.json({
    event: {
      id: event.id,
      sport: event.sport,
      competition: event.competitionName || event.competition,
      home: event.home,
      away: event.away,
      startsAt: event.startsAt,
    },
    inspection: inspectNeuralNetwork(event, data.events),
  });
}
