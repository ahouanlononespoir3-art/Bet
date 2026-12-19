import { NextResponse } from "next/server";
import { data } from "@/lib/money/data";
import { parsePariFootLive } from "@/lib/money/parifoot-live";

export const revalidate = 30;

function normalizeTeam(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\b(fc|afc|cf|sc|club)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function sameFixture(homeA: string, awayA: string, homeB: string, awayB: string) {
  const aHome = normalizeTeam(homeA);
  const aAway = normalizeTeam(awayA);
  const bHome = normalizeTeam(homeB);
  const bAway = normalizeTeam(awayB);
  return (aHome === bHome && aAway === bAway) || (aHome === bAway && aAway === bHome);
}

export async function GET() {
  try {
    const response = await fetch("https://www.parifoot.com/live/", {
      headers: {
        "User-Agent": "MoneySports/2.0 (+https://money-sportpredict.vercel.app; authorized sports data scraping)",
        Accept: "text/html",
      },
      next: { revalidate: 30 },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      return NextResponse.json({ error: "La source des scores est momentanément indisponible." }, { status: 502 });
    }

    const html = await response.text();
    if (!html.includes("Matchs en Direct")) {
      return NextResponse.json({ error: "La page des scores a changé de format." }, { status: 502 });
    }

    const now = Date.now();
    const matches = parsePariFootLive(html).map((match) => {
      const linkedEvent = data.events.filter((event) => {
        if (event.sport !== "football" || !sameFixture(event.home, event.away, match.home, match.away)) return false;
        return Math.abs(Date.parse(event.startsAt) - now) <= 36 * 60 * 60 * 1000;
      }).sort((a, b) => Math.abs(Date.parse(a.startsAt) - now) - Math.abs(Date.parse(b.startsAt) - now))[0];
      const sources = [...new Set([...(linkedEvent?.sources ?? []), "parifoot-live"])];
      return {
        ...match,
        sourceId: match.id,
        id: linkedEvent?.id ?? match.id,
        competition: linkedEvent?.competitionName ?? match.competition,
        eventSources: sources,
        ...(linkedEvent ? { eventStartAt: linkedEvent.startsAt } : {}),
      };
    });

    return NextResponse.json({
      source: "PariFoot",
      sourceUrl: "https://www.parifoot.com/live/",
      updatedAt: new Date().toISOString(),
      refreshSeconds: 30,
      matches,
    }, { headers: { "Cache-Control": "public, s-maxage=25, stale-while-revalidate=30" } });
  } catch {
    return NextResponse.json({ error: "Impossible de joindre la source des scores en direct." }, { status: 502 });
  }
}
