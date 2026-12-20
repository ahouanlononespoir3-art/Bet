import { NextResponse } from "next/server";
import { data } from "@/lib/money/data";
import { parsePariFootLive } from "@/lib/money/parifoot-live";
import { parseRueDesJoueursLive, RUE_DES_JOUEURS_LIVE_URL } from "@/lib/money/ruedesjoueurs-live";

export const revalidate = 30;

const PARIFOOT_LIVE_URL = "https://www.parifoot.com/live/";
const SOURCE_HEADERS = {
  "User-Agent": "MoneySports/2.0 (+https://money-sportpredict.vercel.app; public sports scores collector)",
  Accept: "text/html",
};
type LiveApiMatch = ReturnType<typeof parsePariFootLive>[number] & {
  sourceId: string;
  eventSources: string[];
  sourceLinks: { name: string; url: string }[];
  eventStartAt?: string;
  detailAvailable?: boolean;
};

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

function sameScore(primary: { home: string; away: string; score: [number, number] }, secondary: { home: string; away: string; score: [number, number] }) {
  const sameOrder = normalizeTeam(primary.home) === normalizeTeam(secondary.home);
  const secondaryScore = sameOrder ? secondary.score : [secondary.score[1], secondary.score[0]];
  return primary.score[0] === secondaryScore[0] && primary.score[1] === secondaryScore[1];
}

async function fetchHtml(url: string) {
  try {
    const response = await fetch(url, {
      headers: SOURCE_HEADERS,
      next: { revalidate: 30 },
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}

export async function GET() {
  const [pariFootHtml, rueDesJoueursHtml] = await Promise.all([
    fetchHtml(PARIFOOT_LIVE_URL),
    fetchHtml(RUE_DES_JOUEURS_LIVE_URL),
  ]);
  const pariFootMatches = pariFootHtml?.includes("Matchs en Direct") ? parsePariFootLive(pariFootHtml) : [];
  const rueDesJoueursMatches = rueDesJoueursHtml?.includes("Football en direct") ? parseRueDesJoueursLive(rueDesJoueursHtml) : [];

  if (!pariFootHtml && !rueDesJoueursHtml) {
    return NextResponse.json({ error: "Les sources des scores sont momentanément indisponibles." }, { status: 502 });
  }

  const now = Date.now();
  const matches: LiveApiMatch[] = pariFootMatches.map((match) => {
    const linkedEvent = data.events.filter((event) => {
      if (event.sport !== "football" || !sameFixture(event.home, event.away, match.home, match.away)) return false;
      return Math.abs(Date.parse(event.startsAt) - now) <= 36 * 60 * 60 * 1000;
    }).sort((a, b) => Math.abs(Date.parse(a.startsAt) - now) - Math.abs(Date.parse(b.startsAt) - now))[0];
    const linkedCompetition = linkedEvent?.competitionName?.trim();
    return {
      ...match,
      sourceId: match.id,
      id: linkedEvent?.id ?? match.id,
      competition: linkedCompetition && normalizeTeam(linkedCompetition) !== "football" ? linkedCompetition : match.competition,
      eventSources: [...new Set([...(linkedEvent?.sources ?? []), "parifoot-live"])],
      sourceLinks: [{ name: "PariFoot", url: PARIFOOT_LIVE_URL }],
      ...(linkedEvent ? { eventStartAt: linkedEvent.startsAt } : {}),
    };
  });

  for (const match of rueDesJoueursMatches) {
    const existing = matches.find((candidate) => sameFixture(candidate.home, candidate.away, match.home, match.away));
    if (existing) {
      if (sameScore(existing, match)) {
        existing.eventSources = [...new Set([...existing.eventSources, "ruedesjoueurs-live"])];
        existing.sourceLinks = [...existing.sourceLinks, { name: "RueDesJoueurs", url: RUE_DES_JOUEURS_LIVE_URL }];
        if (existing.competition.toLowerCase() === "football" && match.competition.toLowerCase() !== "football") {
          existing.competition = match.competition;
        }
      }
      continue;
    }
    matches.push({
      ...match,
      id: `ruedesjoueurs-${match.id}`,
      sourceId: `ruedesjoueurs-${match.id}`,
      goalEvents: [],
      eventSources: ["ruedesjoueurs-live"],
      sourceLinks: [{ name: "RueDesJoueurs", url: RUE_DES_JOUEURS_LIVE_URL }],
      detailAvailable: false,
    });
  }

  const sources = [
    ...(pariFootHtml ? [{ name: "PariFoot", url: PARIFOOT_LIVE_URL }] : []),
    ...(rueDesJoueursHtml ? [{ name: "RueDesJoueurs", url: RUE_DES_JOUEURS_LIVE_URL }] : []),
  ];

  return NextResponse.json({
    source: sources.map((item) => item.name).join(" + "),
    sourceUrl: PARIFOOT_LIVE_URL,
    sources,
    updatedAt: new Date().toISOString(),
    refreshSeconds: 30,
    matches,
  }, { headers: { "Cache-Control": "public, s-maxage=25, stale-while-revalidate=30" } });
}
