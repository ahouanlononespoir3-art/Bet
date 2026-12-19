import { NextResponse } from "next/server";
import { data } from "@/lib/money/data";
import { normalizeMatchTeam, parsePariFootMatchDetails } from "@/lib/money/parifoot-details";
import { parsePariFootLive } from "@/lib/money/parifoot-live";

export const revalidate = 60;

function sameFixture(homeA: string, awayA: string, homeB: string, awayB: string) {
  const aHome = normalizeMatchTeam(homeA);
  const aAway = normalizeMatchTeam(awayA);
  const bHome = normalizeMatchTeam(homeB);
  const bAway = normalizeMatchTeam(awayB);
  return (aHome === bHome && aAway === bAway) || (aHome === bAway && aAway === bHome);
}

function slug(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function parisDate(value: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(value);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[a-z0-9-]{1,180}$/i.test(id)) {
    return NextResponse.json({ error: "Identifiant de match invalide." }, { status: 400 });
  }

  try {
    const liveResponse = await fetch("https://www.parifoot.com/live/", {
      headers: {
        "User-Agent": "MoneySports/2.0 (+https://money-sportpredict.vercel.app; authorized sports data scraping)",
        Accept: "text/html",
      },
      next: { revalidate: 30 },
      signal: AbortSignal.timeout(8_000),
    });
    if (!liveResponse.ok) return NextResponse.json({ error: "La source des scores est momentanément indisponible." }, { status: 502 });
    const liveHtml = await liveResponse.text();
    const match = parsePariFootLive(liveHtml).find((candidate) => candidate.id === id);
    if (!match) return NextResponse.json({ error: "Cette rencontre n'est plus dans le flux en direct." }, { status: 404 });

    const now = Date.now();
    const linkedEvent = data.events.filter((event) => event.sport === "football" &&
      sameFixture(event.home, event.away, match.home, match.away) &&
      Math.abs(Date.parse(event.startsAt) - now) <= 36 * 60 * 60 * 1000)
      .sort((a, b) => Math.abs(Date.parse(a.startsAt) - now) - Math.abs(Date.parse(b.startsAt) - now))[0];
    const dates = [...new Set([
      ...(linkedEvent ? [parisDate(new Date(linkedEvent.startsAt))] : []),
      parisDate(new Date(now)),
    ])];
    const urlCandidates = dates.flatMap((date) => [
      `https://www.parifoot.com/pronostics/${slug(match.home)}-vs-${slug(match.away)}-${date}/`,
      `https://www.parifoot.com/pronostics/${slug(match.away)}-vs-${slug(match.home)}-${date}/`,
    ]);

    for (const sourceUrl of urlCandidates) {
      let response: Response;
      try {
        response = await fetch(sourceUrl, {
          headers: {
            "User-Agent": "MoneySports/2.0 (+https://money-sportpredict.vercel.app; authorized sports data scraping)",
            Accept: "text/html",
          },
          next: { revalidate: 60 },
          signal: AbortSignal.timeout(8_000),
        });
      } catch {
        continue;
      }
      if (!response.ok) continue;
      const details = parsePariFootMatchDetails(await response.text());
      if (!details) continue;

      const articleHomeIsMatchHome = normalizeMatchTeam(details.articleHome) === normalizeMatchTeam(match.home);
      const articleAwayIsMatchHome = normalizeMatchTeam(details.articleAway) === normalizeMatchTeam(match.home);
      const articleNamesMatch = articleHomeIsMatchHome && normalizeMatchTeam(details.articleAway) === normalizeMatchTeam(match.away) ||
        articleAwayIsMatchHome && normalizeMatchTeam(details.articleHome) === normalizeMatchTeam(match.away);
      if (!articleNamesMatch) continue;

      const homeGoals = details.events.filter((event) => event.type === "goal" && event.side === "home").length;
      const awayGoals = details.events.filter((event) => event.type === "goal" && event.side === "away").length;
      const pageHomeScore = articleHomeIsMatchHome ? match.score[0] : match.score[1];
      const pageAwayScore = articleHomeIsMatchHome ? match.score[1] : match.score[0];
      if (homeGoals !== pageHomeScore || awayGoals !== pageAwayScore) continue;

      const events = details.events.map(({ side, ...event }) => ({
        ...event,
        team: side === "home" ? details.articleHome : details.articleAway,
      }));
      return NextResponse.json({
        match: { home: match.home, away: match.away, score: match.score, statusLabel: match.statusLabel },
        source: "PariFoot",
        sourceUrl,
        updatedAt: new Date().toISOString(),
        ...(details.halfTimeScore ? {
          halfTimeScore: articleHomeIsMatchHome ? details.halfTimeScore : [details.halfTimeScore[1], details.halfTimeScore[0]],
        } : {}),
        ...(details.summary ? { summary: details.summary } : {}),
        events,
        stats: details.stats.map(({ home, away, ...stat }) => ({
          ...stat,
          home: articleHomeIsMatchHome ? home : away,
          away: articleHomeIsMatchHome ? away : home,
        })),
      }, { headers: { "Cache-Control": "public, s-maxage=55, stale-while-revalidate=60" } });
    }

    return NextResponse.json({ error: "Les faits détaillés ne sont pas publiés pour ce match ou ne concordent pas avec le score actuel." }, { status: 404 });
  } catch {
    return NextResponse.json({ error: "Impossible de charger les faits détaillés de cette rencontre." }, { status: 502 });
  }
}
