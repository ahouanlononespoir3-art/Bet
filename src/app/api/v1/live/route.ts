import { NextResponse } from "next/server";
import { parsePariFootLive } from "@/lib/money/parifoot-live";
import { data } from "@/lib/money/data";
import { parseRueDesJoueursLive, RUE_DES_JOUEURS_LIVE_URL } from "@/lib/money/ruedesjoueurs-live";

export const revalidate = 15;

const ONE_XBET_LIVE_URL = "https://1xbet.bj/service-api/main-live-feed/v3/games1x2?cfView=3&count=50&country=25&fcountry=25&gr=662&grMode=4&lng=fr&ref=242";
const PARIFOOT_LIVE_URL = "https://www.parifoot.com/live/";
const SOURCE_HEADERS = {
  "User-Agent": "MONEY/1.0 (+https://money-sportpredict.vercel.app)",
  Accept: "application/json,text/html",
  "Accept-Language": "fr",
};

type JsonObject = Record<string, unknown>;
function object(value: unknown): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
}

type SecondaryMatch = {
  id: string; competition: string; home: string; away: string;
  score: [number, number]; status: string; statusLabel: string;
  goalEvents?: { player: string; minute: string }[];
  startsAt?: string;
};

function clean(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}
function normalize(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\b(fc|afc|cf|sc|club)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}
function sameFixture(a: {home:string;away:string}, b: {home:string;away:string}) {
  const ah=normalize(a.home), aa=normalize(a.away), bh=normalize(b.home), ba=normalize(b.away);
  return (ah===bh && aa===ba) || (ah===ba && aa===bh);
}
function orientedScore(primary: {home:string;away:string}, secondary: {home:string;away:string;score:[number,number]}) {
  return normalize(primary.home)===normalize(secondary.home) ? secondary.score : [secondary.score[1], secondary.score[0]] as [number,number];
}
async function fetchText(url: string, accept = "text/html") {
  try {
    const response = await fetch(url, { headers: {...SOURCE_HEADERS, Accept: accept}, next: { revalidate: 15 }, signal: AbortSignal.timeout(7000) });
    return response.ok ? await response.text() : null;
  } catch { return null; }
}
async function fetchOneXbet() {
  const raw = await fetchText(ONE_XBET_LIVE_URL, "application/json");
  if (!raw) return null;
  try {
    const payload: unknown = JSON.parse(raw);
    const payloadObject = object(payload);
    const rows: unknown[] = Array.isArray(payload) ? payload : Array.isArray(payloadObject.games) ? payloadObject.games : [];
    return rows.map(object).filter((row) => Object.keys(row).length > 0);
  } catch { return null; }
}
function normalizeOneXbet(row: JsonObject) {
  const sportObject = object(row.sport);
  const homeObject = object(row.opponent1);
  const awayObject = object(row.opponent2);
  const leagueObject = object(row.liga);
  const scores = object(row.scores);
  const info = object(row.statisticInfo);
  const timer = object(scores.timer);
  const sport = clean(sportObject.nameEng || sportObject.name).toLowerCase();
  if (!["football","soccer"].includes(sport)) return null;
  const home = clean(homeObject.fullNameEng || homeObject.fullName);
  const away = clean(awayObject.fullNameEng || awayObject.fullName);
  const id = clean(row.id);
  if (!id || !home || !away) return null;
  const scoreA = Number(scores.scoreOpp1), scoreB = Number(scores.scoreOpp2);
  if (!Number.isInteger(scoreA) || !Number.isInteger(scoreB) || scoreA < 0 || scoreB < 0) return null;
  const statusLine = clean(scores.statusLineStr || scores.currentPeriodName || sportObject.timeName);
  const statusCode = String(info.status ?? "");
  const isHalftime = /mi[- ]?temps|half.?time|pause/i.test(statusLine);
  // Never infer "live" from the start time alone: require the provider's active status and timer.
  if (statusCode !== "3" || (!timer.timeRun && !isHalftime && !/\b\d{1,3}\s*(?:min|minutes|['’])/i.test(statusLine))) return null;
  const competition = clean(leagueObject.name || leagueObject.nameEng) || "Compétition non renseignée";
  const period = clean(scores.currentPeriodName || sportObject.timeName);
  const clock = statusLine || period || (isHalftime ? "Mi-temps" : "En cours");
  return {
    id: `1xbet-${id}`, sourceId: id, competition, home, away,
    score: [scoreA, scoreB] as [number,number],
    status: isHalftime ? "halftime" as const : "live" as const,
    statusLabel: isHalftime ? "Mi-temps" : clock,
    goalEvents: [] as {player:string;minute:string}[],
    eventSources: ["1xbet-live"], sourceLinks: [{name:"1xBet",url:"https://1xbet.bj/fr"}],
    detailAvailable: true,
    liveStats: scores.tabloStats ?? {},
  };
}

export async function GET() {
  const [oneXbetRows, pariFootHtml, rueHtml] = await Promise.all([
    fetchOneXbet(),
    fetchText(PARIFOOT_LIVE_URL),
    fetchText(RUE_DES_JOUEURS_LIVE_URL),
  ]);
  const primary = (oneXbetRows ?? []).flatMap((row) => {
    const match = normalizeOneXbet(row);
    return match ? [match] : [];
  });
  const pariFoot = pariFootHtml?.includes("Matchs en Direct") ? parsePariFootLive(pariFootHtml) as SecondaryMatch[] : [];
  const rue = rueHtml?.includes("Football en direct") ? parseRueDesJoueursLive(rueHtml) as SecondaryMatch[] : [];
  const secondary = [...pariFoot, ...rue];
  const livePrimary = primary.map((match) => {
    // Match by exact normalized team pair only when that pair is unique in both feeds.
    // Without a reliable kickoff timestamp, ambiguous same-name fixtures are never merged.
    const candidates = secondary.filter((item) => sameFixture(match, item));
    const primaryDuplicates = primary.filter((item) => sameFixture(match, item)).length;
    const confirmations = candidates.length === 1 && primaryDuplicates === 1 ? candidates : [];
    const confirmedSources = confirmations.filter((item) => {
      const score = orientedScore(match, item);
      return score[0] === match.score[0] && score[1] === match.score[1];
    });
    const disagreements = confirmations.filter((item) => !confirmedSources.includes(item));
    const moneyCandidates = data.events.filter((event) => event.sport === "football" && event.status !== "postponed" && sameFixture(match, event));
    const moneyEvent = moneyCandidates.length === 1 ? moneyCandidates[0] : undefined;
    return {
      ...match,
      ...(moneyEvent ? { eventId: moneyEvent.id } : {}),
      eventSources: [...new Set([...match.eventSources, ...confirmedSources.map((item) =>
        pariFoot.includes(item) ? "parifoot-live" : "ruedesjoueurs-live")])],
      sourceLinks: [
        ...match.sourceLinks,
        ...confirmedSources.map((item) => ({name: pariFoot.includes(item) ? "PariFoot" : "RueDesJoueurs", url: pariFoot.includes(item) ? PARIFOOT_LIVE_URL : RUE_DES_JOUEURS_LIVE_URL})),
      ],
      ...(disagreements.length ? { scoreConflict: true } : {}),
      goalEvents: [...new Map([
        ...match.goalEvents,
        ...confirmations.flatMap((item) => item.goalEvents ?? []).map((goal) => ({...goal})),
      ].map((goal) => [`${normalize(goal.player)}-${goal.minute}`, goal])).values()],
    };
  });
  const secondaryRows = secondary.map((item) => ({
        ...item, sourceId: item.id, eventSources: [pariFoot.includes(item) ? "parifoot-live" : "ruedesjoueurs-live"],
        sourceLinks: [{name: pariFoot.includes(item) ? "PariFoot" : "RueDesJoueurs", url: pariFoot.includes(item) ? PARIFOOT_LIVE_URL : RUE_DES_JOUEURS_LIVE_URL}],
        detailAvailable: false,
      }));
  // Keep finished fixtures visible in their own tab, without treating them as live.
  const finishedRows = secondaryRows.filter((item) => item.status === "finished");
  const fallback = primary.length === 0 ? secondaryRows : [];
  const matches = [...(primary.length ? livePrimary : fallback), ...(primary.length ? finishedRows : [])];
  const sources = [
    ...(oneXbetRows !== null ? [{name:"1xBet",url:"https://1xbet.bj/fr",role:"principale"}] : []),
    ...(pariFoot.length ? [{name:"PariFoot",url:PARIFOOT_LIVE_URL,role:"vérification"}] : []),
    ...(rue.length ? [{name:"RueDesJoueurs",url:RUE_DES_JOUEURS_LIVE_URL,role:"vérification"}] : []),
  ];
  return NextResponse.json({
    source: sources.map((item) => item.name).join(" + "),
    sourceUrl: "https://1xbet.bj/fr", sources,
    updatedAt: new Date().toISOString(), refreshSeconds: 30,
    primaryAvailable: oneXbetRows !== null,
    matches,
  }, {headers: {"Cache-Control":"public, s-maxage=10, stale-while-revalidate=20"}});
}
