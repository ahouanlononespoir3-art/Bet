import { NextResponse } from "next/server";
import { data } from "@/lib/money/data";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const now = Date.now();
  const latest = now + 30 * 60_000;
  const events = data.events
    .filter(event => {
      if (event.status !== "scheduled") return false;
      const startsAt = Date.parse(event.startsAt);
      return Number.isFinite(startsAt) && startsAt >= now && startsAt <= latest;
    })
    .map(event => ({
      id: event.id,
      home: event.home,
      away: event.away,
      competitionName: event.competitionName,
      startsAt: event.startsAt,
    }));

  return NextResponse.json(
    { events },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } },
  );
}
