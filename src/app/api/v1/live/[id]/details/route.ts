import { NextResponse } from "next/server";

export const revalidate = 15;
const LIVE_URL = "https://1xbet.bj/service-api/main-live-feed/v3/games1x2?cfView=3&count=50&country=25&fcountry=25&gr=662&grMode=4&lng=fr&ref=242";
const HEADERS = { "User-Agent": "MONEY/1.0 (+https://money-sportpredict.vercel.app)", Accept: "application/json", "Accept-Language": "fr" };
type JsonObject = Record<string, unknown>;
function object(value: unknown): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
}
function text(value: unknown) { return String(value ?? "").replace(/\s+/g, " ").trim(); }
function statRows(scores: JsonObject): {label:string;home:string;away:string}[] {
  const tablo = object(scores.tabloStats);
  const allowed = new Set(["xg","possession %","tirs cadrés","tirs non cadrés","corners","corner","cartons jaunes","carton rouge","fautes","offsides","arrêts","saves","attaques","attaques dangereuses"]);
  const result: {label:string;home:string;away:string}[] = [];
  for (const group of Object.values(tablo)) {
    if (!Array.isArray(group)) continue;
    for (const value of group) {
      const row = object(value);
      const label = text(row.name);
      if (!allowed.has(label.toLowerCase())) continue;
      const home = text(row.s1), away = text(row.s2);
      if (home || away) result.push({label,home,away});
    }
  }
  return result;
}
export async function GET(_request: Request, context: {params: Promise<{id:string}>}) {
  const {id} = await context.params;
  if (!/^\d{1,20}$/.test(id)) return NextResponse.json({error:"Identifiant 1xBet invalide."},{status:400});
  try {
    const response = await fetch(LIVE_URL,{headers:HEADERS,next:{revalidate:15},signal:AbortSignal.timeout(7000)});
    if (!response.ok) return NextResponse.json({error:"Le flux 1xBet est momentanément indisponible."},{status:502});
    const payload: unknown = await response.json();
    const payloadObject = object(payload);
    const rows: unknown[] = Array.isArray(payload) ? payload : Array.isArray(payloadObject.games) ? payloadObject.games : [];
    const row = rows.map(object).find((item) => text(item.id) === id);
    if (!row) return NextResponse.json({error:"Cette rencontre n'est plus dans le flux direct 1xBet."},{status:404});
    const scores = object(row.scores);
    const homeTeam = object(row.opponent1), awayTeam = object(row.opponent2), sport = object(row.sport);
    const events: {player:string;minute:string;type:"goal"|"yellow-card"|"red-card";team:string}[] = [];
    // Only expose event records when the provider supplies explicit, typed event data.
    const rawEvents = Array.isArray(scores.events) ? scores.events : Array.isArray(row.events) ? row.events : [];
    for (const value of rawEvents) {
      const event = object(value);
      const kind = text(event.type || event.eventType).toLowerCase();
      const type = /goal|score|but/.test(kind) ? "goal" : /red.?card|carton rouge/.test(kind) ? "red-card" : /yellow.?card|carton jaune/.test(kind) ? "yellow-card" : null;
      const playerObject = object(event.player), teamObject = object(event.team);
      const player = text(playerObject.name || event.playerName || event.name);
      const minute = text(event.minute || event.time || event.period);
      const team = text(teamObject.name || event.teamName || "");
      if (type && player && minute) events.push({type,player,minute,team});
    }
    const goalCount = events.filter((event)=>event.type==="goal").length;
    const summary = events.length ? {goals:goalCount,cards:events.filter((event)=>event.type!=="goal").length} : undefined;
    return NextResponse.json({
      match:{home:text(homeTeam.fullName || homeTeam.fullNameEng),away:text(awayTeam.fullName || awayTeam.fullNameEng),score:[Number(scores.scoreOpp1),Number(scores.scoreOpp2)],statusLabel:text(scores.statusLineStr || scores.currentPeriodName || sport.timeName || "En cours")},
      source:"1xBet",sourceUrl:"https://1xbet.bj/fr",updatedAt:new Date().toISOString(),
      ...(summary ? {summary} : {}),
      events,
      stats:statRows(scores),
    },{headers:{"Cache-Control":"public, s-maxage=12, stale-while-revalidate=15"}});
  } catch {
    return NextResponse.json({error:"Impossible de charger les faits et statistiques 1xBet."},{status:502});
  }
}
