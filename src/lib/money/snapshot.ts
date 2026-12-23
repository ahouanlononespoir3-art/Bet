import type { MoneyEvent } from "./types";

/**
 * Merge provider observations without allowing an incomplete refresh to erase
 * a previously verified final score, kickoff time, or team badge.
 */
export function mergeEvents(previous: MoneyEvent[], incoming: MoneyEvent[]): MoneyEvent[] {
  const merged = new Map(previous.map(event => [event.id,event]));
  for (const next of incoming) {
    const old = merged.get(next.id);
    if (!old) {
      merged.set(next.id,next);
      continue;
    }
    const keepFinal = old.status === "finished" && Boolean(old.score) &&
      (next.status !== "finished" || !next.score);
    merged.set(next.id,{
      ...next,
      sources:[...new Set([...(old.sources ?? []),...(next.sources ?? [])])],
      ...(keepFinal ? {status:"finished" as const,score:old.score} : {}),
      ...(!next.timeKnown && old.timeKnown ? {startsAt:old.startsAt,timeKnown:true} : {}),
      homeLogo:next.homeLogo ?? old.homeLogo,
      awayLogo:next.awayLogo ?? old.awayLogo,
    });
  }
  return [...merged.values()];
}

/** Reject malformed provider snapshots before they can replace the last good dataset. */
export function validateFreshSnapshot(value: unknown): asserts value is {
  events: MoneyEvent[];
  providers: unknown[];
} {
  if (!value || typeof value !== "object") throw new Error("Instantané fournisseur invalide.");
  const snapshot = value as {events?:unknown;providers?:unknown};
  if (!Array.isArray(snapshot.events) || !Array.isArray(snapshot.providers) || snapshot.providers.length === 0) {
    throw new Error("Instantané incomplet : événements ou état des sources manquants.");
  }
  for (const [index,raw] of snapshot.events.entries()) {
    if (!raw || typeof raw !== "object") throw new Error(`Rencontre invalide à l'index ${index}.`);
    const event = raw as Partial<MoneyEvent>;
    const kickoff = typeof event.startsAt === "string" ? Date.parse(event.startsAt) : Number.NaN;
    if (!event.id || !event.sport || !event.competition || !event.home || !event.away ||
        event.home === event.away || !Number.isFinite(kickoff) ||
        !["scheduled","live","finished","postponed"].includes(String(event.status)) ||
        !Array.isArray(event.sources)) {
      throw new Error(`Rencontre mal formée à l'index ${index}; ancien instantané conservé.`);
    }
    if (event.status === "finished" && (!Array.isArray(event.score) || event.score.length !== 2 ||
        event.score.some(score => !Number.isFinite(score) || score < 0))) {
      throw new Error(`Score final invalide pour ${event.id}; ancien instantané conservé.`);
    }
    if (event.score && (event.score.length !== 2 || event.score.some(score => !Number.isFinite(score) || score < 0))) {
      throw new Error(`Score invalide pour ${event.id}; ancien instantané conservé.`);
    }
  }
}
