import { NextResponse } from "next/server";

export const revalidate = 86400;
const INDEX_URL = "https://www.footylogos.com/data/crests/index.json";
const SPORTS_DB_URL = "https://www.thesportsdb.com/api/v1/json/123/";
const SPORTS_DB_LEAGUES: Record<string, string> = {
  "premier league": "English_Premier_League", "english premier league": "English_Premier_League",
  "la liga": "Spanish_La_Liga", "laliga": "Spanish_La_Liga", "spanish la liga": "Spanish_La_Liga",
  "bundesliga": "German_Bundesliga", "german bundesliga": "German_Bundesliga",
  "serie a": "Italian_Serie_A", "italian serie a": "Italian_Serie_A",
  "ligue 1": "French_Ligue_1", "french ligue 1": "French_Ligue_1",
  "eredivisie": "Dutch_Eredivisie", "primeira liga": "Portuguese_Primeira_Liga",
  "nba": "NBA", "nhl": "NHL", "mlb": "MLB",
};
const SPORT_NAMES: Record<string, string[]> = {
  football: ["soccer"], basketball: ["basketball"], tennis: ["tennis"], baseball: ["baseball"],
  hockey: ["ice hockey", "hockey"], "american-football": ["american football"],
  "australian-football": ["australian rules football"], rugby: ["rugby"],
  volleyball: ["volleyball"], "table-tennis": ["table tennis"], handball: ["handball"],
};
type JsonRecord = Record<string, unknown>;
type Logo = { name: string; url: string; source: string | null };

function textValues(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(textValues);
  if (value && typeof value === "object") return Object.values(value as JsonRecord).flatMap(textValues);
  return [];
}
function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\b(fc|cf|sc|afc|ac|club|the)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}
function getRecords(payload: unknown): JsonRecord[] {
  if (Array.isArray(payload)) return payload.filter((x): x is JsonRecord => !!x && typeof x === "object");
  if (!payload || typeof payload !== "object") return [];
  const root = payload as JsonRecord;
  for (const key of ["records", "crests", "logos", "items", "data"]) {
    if (Array.isArray(root[key])) return (root[key] as unknown[]).filter((x): x is JsonRecord => !!x && typeof x === "object");
  }
  return Object.values(root).filter((x): x is JsonRecord => !!x && typeof x === "object" && !Array.isArray(x));
}
function firstString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const obj = value as JsonRecord;
    for (const key of ["url", "src", "href", "downloadUrl"]) if (typeof obj[key] === "string") return obj[key] as string;
  }
  return null;
}
function assetUrl(record: JsonRecord): string | null {
  const primary = (record.primary && typeof record.primary === "object" ? record.primary : {}) as JsonRecord;
  const files = (primary.files && typeof primary.files === "object" ? primary.files : {}) as JsonRecord;
  const raw = firstString(files.svg) ?? firstString(files.png) ?? firstString(primary.preview) ?? firstString(record.preview);
  if (!raw) return null;
  try { const url = new URL(raw, "https://www.footylogos.com"); return ["https:", "http:"].includes(url.protocol) ? url.toString() : null; } catch { return null; }
}
function sourceUrl(record: JsonRecord): string | null {
  const raw = typeof record.record_url === "string" ? record.record_url : typeof record.path === "string" ? record.path : null;
  if (!raw) return null;
  try { return new URL(raw, "https://www.footylogos.com").toString(); } catch { return null; }
}

async function sportsDbLogo(team: string, competition: string, sport: string): Promise<Logo | null> {
  const allowedSports = SPORT_NAMES[sport] ?? [];
  if (!allowedSports.length) return null;
  try {
    const league = SPORTS_DB_LEAGUES[normalize(competition)];
    // The free searchteams endpoint is intentionally restricted to a single demo result.
    // Search the teams in the known competition instead, then match the exact club name.
    if (!league) return null;
    const url = new URL("search_all_teams.php", SPORTS_DB_URL);
    url.searchParams.set("l", league);
    const response = await fetch(url, { next: { revalidate: 86400 }, headers: { Accept: "application/json" }, signal: AbortSignal.timeout(6500) });
    if (!response.ok) return null;
    const payload = await response.json() as { teams?: JsonRecord[] | null };
    const target = normalize(team), comp = normalize(competition);
    const candidates = (payload.teams ?? []).flatMap(record => {
      const name = typeof record.strTeam === "string" ? record.strTeam : "";
      const badge = typeof record.strBadge === "string" ? record.strBadge : typeof record.strTeamBadge === "string" ? record.strTeamBadge : "";
      const recordSport = normalize(typeof record.strSport === "string" ? record.strSport : "");
      const recordLeague = normalize(typeof record.strLeague === "string" ? record.strLeague : "");
      if (!name || !badge || normalize(name) !== target || !allowedSports.some(s => normalize(s) === recordSport)) return [];
      return [{ name, badge, score: comp && recordLeague && (recordLeague.includes(comp) || comp.includes(recordLeague)) ? 2 : 1 }];
    }).sort((a, b) => b.score - a.score);
    if (!candidates.length || (candidates[1] && candidates[1].score === candidates[0].score && candidates[1].badge !== candidates[0].badge)) return null;
    return { name: candidates[0].name, url: candidates[0].badge, source: "TheSportsDB" };
  } catch { return null; }
}

async function footyLogosLogo(team: string, competition: string): Promise<Logo | null> {
  const response = await fetch(INDEX_URL, { next: { revalidate: 86400 }, headers: { Accept: "application/json" }, signal: AbortSignal.timeout(6500) });
  if (!response.ok) return null;
  const records = getRecords(await response.json());
  const target = normalize(team), comp = normalize(competition);
  const ranked = records.map(record => {
    const name = typeof record.name === "string" ? record.name : typeof record.title === "string" ? record.title : "";
    const terms = [name, ...textValues(record.terms), ...textValues(record.aliases)].map(normalize).filter(Boolean);
    const exact = terms.some(term => term === target);
    const partial = !exact && terms.some(term => term.length >= 4 && (term.includes(target) || target.includes(term)));
    const competitionText = normalize(textValues(record.competitions ?? record.competition).join(" "));
    const score = (exact ? 1 : partial ? 0.72 : 0) + (comp && competitionText.includes(comp) ? 0.12 : 0);
    return { record, score, name };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
  const best = ranked[0], runnerUp = ranked[1];
  if (!best || best.score < 0.72 || (runnerUp && runnerUp.score === best.score && sourceUrl(runnerUp.record) !== sourceUrl(best.record))) return null;
  const url = assetUrl(best.record);
  return url ? { name: best.name || team, url, source: sourceUrl(best.record) } : null;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const team = (params.get("team") ?? "").slice(0, 100).trim();
  const competition = (params.get("competition") ?? "").slice(0, 100);
  const sport = (params.get("sport") ?? "football").slice(0, 40);
  if (!team) return NextResponse.json({ logo: null });
  let logo: Logo | null = null;
  // FootyLogos is football-first; TheSportsDB is always attempted as a fallback,
  // including when FootyLogos is unavailable or has no exact club match.
  if (sport === "football") { try { logo = await footyLogosLogo(team, competition); } catch { /* fallback below */ } }
  if (!logo) logo = await sportsDbLogo(team, competition, sport);
  return NextResponse.json({ logo }, { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } });
}
