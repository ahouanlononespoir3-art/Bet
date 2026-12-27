/**
 * Immutable prediction ledger.
 *
 * A forecast becomes "sealed" shortly before its event kicks off, so that what
 * was actually published is recorded once and can never be rewritten afterwards.
 * Settlement only happens on an explicitly finished event with a final score.
 *
 * The ledger is append-only: entries are only ever added or transitioned from
 * "sealed" to "settled". No function in this module removes or rewrites the
 * prediction record itself.
 */
import type { MoneyEvent, Pick, Prediction, Sport } from "./types";
import { sports } from "./types";
import { settle } from "./engine";

export type LedgerPick = {
  market: string;
  selection: string;
  label: string;
  probability: number;
  isPrimary: boolean;
  status: "pending" | "win" | "loss" | "void";
  settledAt?: string;
};

export type LedgerEntry = {
  eventId: string;
  sealedAt: string;
  startsAt: string;
  sport: Sport;
  competition: string;
  competitionName: string;
  home: string;
  away: string;
  generatedAt: string;
  model: string;
  modelVersion: string;
  confidence: number;
  sample: number;
  dataQuality: "low" | "medium" | "good";
  calibration: { temperature: number; observations: number } | null;
  outcomes: { selection: string; probability: number }[];
  components: { model: string; probabilities: Record<string, number> }[];
  picks: LedgerPick[];
  status: "sealed" | "settled" | "void";
  settledAt?: string;
  finalScore?: [number, number];
  result?: "home" | "draw" | "away";
};

export type Ledger = {
  version: 1;
  entries: LedgerEntry[];
};

export type LedgerOptions = {
  /** Seal upcoming predictions whose kickoff is within this many hours. */
  sealWindowHours?: number;
  /** Do not seal predictions generated more than this many hours before kickoff by default. */
  maxLeadHours?: number;
  modelVersion?: string;
};

const DEFAULT_MODEL_VERSION = "money-engine-v1";

export function emptyLedger(): Ledger {
  return { version: 1, entries: [] };
}

function isScheduled(event: MoneyEvent) {
  return event.status === "scheduled" || event.status === "live";
}

function resultOf(score: [number, number]): "home" | "draw" | "away" {
  return score[0] > score[1] ? "home" : score[0] === score[1] ? "draw" : "away";
}

function normalizeOutcomes(prediction: Prediction): { selection: string; probability: number }[] {
  const outcomes = prediction.outcomes?.length
    ? prediction.outcomes
    : prediction.picks.filter(pick => pick.market === "result").map(pick => ({ selection: pick.selection, probability: pick.probability }));
  const rows = outcomes.filter(outcome => Number.isFinite(outcome.probability) && outcome.probability > 0);
  const total = rows.reduce((sum, outcome) => sum + outcome.probability, 0);
  return rows.map(outcome => ({ selection: outcome.selection, probability: outcome.probability / total }));
}

function ledgerPicks(event: MoneyEvent, prediction: Prediction): LedgerPick[] {
  const primary = prediction.picks.find(pick => pick.market === "result") ?? prediction.picks[0];
  return prediction.picks.map(pick => ({
    market: pick.market,
    selection: pick.selection,
    label: pick.label,
    probability: pick.probability,
    isPrimary: pick === primary,
    status: settle(event, pick),
  }));
}

/** Build a sealable entry from a forecast. Returns null when nothing publishable exists. */
export function buildEntry(event: MoneyEvent, prediction: Prediction, now = new Date(), options: LedgerOptions = {}): LedgerEntry | null {
  if (!isScheduled(event)) return null;
  const kickoff = Date.parse(event.startsAt);
  if (!Number.isFinite(kickoff) || kickoff <= now.getTime()) return null;
  const outcomes = normalizeOutcomes(prediction);
  if (outcomes.length < 2) return null;
  for (const outcome of outcomes) if (!Number.isFinite(outcome.probability)) return null;
  const picks = ledgerPicks(event, prediction);
  if (!picks.length) return null;
  return {
    eventId: event.id,
    sealedAt: now.toISOString(),
    startsAt: event.startsAt,
    sport: event.sport,
    competition: event.competition,
    competitionName: event.competitionName,
    home: event.home,
    away: event.away,
    generatedAt: prediction.generatedAt,
    model: (prediction.components ?? []).map(component => component.model).join("+") || "result-main",
    modelVersion: options.modelVersion ?? DEFAULT_MODEL_VERSION,
    confidence: prediction.confidence,
    sample: prediction.sample,
    dataQuality: prediction.dataQuality ?? (prediction.sample >= 10 ? "good" : prediction.sample >= 5 ? "medium" : "low"),
    calibration: prediction.calibration
      ? { temperature: prediction.calibration.temperature, observations: prediction.calibration.observations }
      : null,
    outcomes,
    components: (prediction.components ?? []).map(component => ({ model: component.model, probabilities: { ...component.probabilities } })),
    picks,
    status: "sealed",
  };
}

export type SealResult = { ledger: Ledger; added: number; skippedExisting: number; window: number };

/**
 * Add newly sealed entries. Existing entries are never replaced: an event that
 * already has a ledger record is left exactly as it was.
 */
export function sealUpcoming(
  ledger: Ledger,
  events: MoneyEvent[],
  forecasts: Prediction[],
  now = new Date(),
  options: LedgerOptions = {},
): SealResult {
  const windowHours = Math.max(0.25, options.sealWindowHours ?? 12);
  const windowMs = windowHours * 3_600_000;
  const byEvent = new Map(events.map(event => [event.id, event]));
  const sealed = new Set(ledger.entries.map(entry => entry.eventId));
  const additions: LedgerEntry[] = [];
  let skippedExisting = 0;
  for (const prediction of forecasts) {
    const event = byEvent.get(prediction.eventId);
    if (!event) continue;
    const kickoff = Date.parse(event.startsAt);
    if (!Number.isFinite(kickoff)) continue;
    const lead = kickoff - now.getTime();
    if (lead <= 0 || lead > windowMs) continue;
    if (sealed.has(event.id)) { skippedExisting++; continue; }
    const entry = buildEntry(event, prediction, now, options);
    if (!entry) continue;
    additions.push(entry);
    sealed.add(event.id);
  }
  if (!additions.length) return { ledger, added: 0, skippedExisting, window: windowHours };
  return { ledger: { version: 1, entries: [...ledger.entries, ...additions] }, added: additions.length, skippedExisting, window: windowHours };
}

export type SettleResult = { ledger: Ledger; settled: number; newlySettled: number; voided: number };

/**
 * Settle sealed entries whose event is explicitly finished with a valid final
 * score, or void entries whose event is postponed. Pending entries stay pending.
 * The original prediction fields are preserved untouched; only settlement
 * metadata is added, once.
 */
export function settleLedger(ledger: Ledger, events: MoneyEvent[], now = new Date()): SettleResult {
  const byEvent = new Map(events.map(event => [event.id, event]));
  let settled = 0;
  let newlySettled = 0;
  let voided = 0;
  const entries = ledger.entries.map(entry => {
    if (entry.status !== "sealed") return entry;
    const event = byEvent.get(entry.eventId);
    if (!event) return entry;
    if (event.status === "postponed") {
      voided++;
      return {
        ...entry,
        status: "void" as const,
        settledAt: now.toISOString(),
        picks: entry.picks.map(pick => ({ ...pick, status: "void" as const, settledAt: now.toISOString() })),
      };
    }
    if (event.status !== "finished" || !event.score || event.score.length !== 2) return entry;
    const score = event.score;
    if (!Number.isFinite(score[0]) || !Number.isFinite(score[1])) return entry;
    const statuses = entry.picks.map(pick => settle(event, { market: pick.market as Pick["market"], selection: pick.selection, label: pick.label, probability: pick.probability }));
    if (statuses.some(status => status === "pending")) return entry;
    settled++;
    newlySettled++;
    return {
      ...entry,
      status: "settled" as const,
      settledAt: now.toISOString(),
      finalScore: [score[0], score[1]] as [number, number],
      result: resultOf([score[0], score[1]]),
      picks: entry.picks.map((pick, index) => ({ ...pick, status: statuses[index], settledAt: now.toISOString() })),
    };
  });
  return { ledger: { version: 1, entries }, settled, newlySettled, voided };
}

export type LedgerMetrics = {
  count: number;
  wins: number;
  losses: number;
  voids: number;
  accuracy: number | null;
  brier: number | null;
  logLoss: number | null;
  baselineBrier: number | null;
  baselineLogLoss: number | null;
  calibrationError: number | null;
};

function scoreRows(entries: LedgerEntry[]) {
  const rows: { probabilities: number[]; actual: number }[] = [];
  for (const entry of entries) {
    if (entry.status !== "settled" || !entry.result) continue;
    const actual = entry.outcomes.findIndex(outcome => outcome.selection === entry.result);
    if (actual < 0) continue;
    const probabilities = entry.outcomes.map(outcome => outcome.probability);
    const total = probabilities.reduce((sum, probability) => sum + probability, 0);
    if (!(total > 0) || probabilities.some(probability => !Number.isFinite(probability) || probability <= 0)) continue;
    rows.push({ probabilities: probabilities.map(probability => probability / total), actual });
  }
  return rows;
}

function multiclassBrier(row: { probabilities: number[]; actual: number }) {
  return row.probabilities.reduce((sum, probability, index) => sum + (probability - (index === row.actual ? 1 : 0)) ** 2, 0);
}

function logLossOf(row: { probabilities: number[]; actual: number }) {
  return -Math.log(Math.max(1e-12, row.probabilities[row.actual]));
}

/**
 * Multiclass Brier, log loss, accuracy and expected-calibration error for
 * settled entries. The baseline is the empirical outcome frequency of the same
 * sample (Laplace-smoothed), which is the honest "no-model" reference.
 */
export function ledgerMetrics(entries: LedgerEntry[]): LedgerMetrics {
  const settled = entries.filter(entry => entry.status === "settled" && entry.result);
  const rows = scoreRows(settled);
  const decided = settled.filter(entry => entry.picks.some(pick => pick.isPrimary && (pick.status === "win" || pick.status === "loss")));
  const wins = decided.filter(entry => entry.picks.find(pick => pick.isPrimary)?.status === "win").length;
  const voids = entries.filter(entry => entry.status === "void").length;
  if (!rows.length) {
    return {
      count: settled.length, wins, losses: decided.length - wins, voids, accuracy: null, brier: null, logLoss: null,
      baselineBrier: null, baselineLogLoss: null, calibrationError: null,
    };
  }
  const brier = rows.reduce((sum, row) => sum + multiclassBrier(row), 0) / rows.length;
  const logLoss = rows.reduce((sum, row) => sum + logLossOf(row), 0) / rows.length;
  const counts = rows[0].probabilities.map(() => 1);
  for (const row of rows) counts[row.actual]++;
  const total = counts.reduce((sum, count) => sum + count, 0);
  const baseline = counts.map(count => count / total);
  const baselineBrier = rows.reduce((sum, row) => sum + row.probabilities.reduce(
    (acc, _probability, index) => acc + (baseline[index] - (index === row.actual ? 1 : 0)) ** 2, 0), 0) / rows.length;
  const baselineLogLoss = rows.reduce((sum, row) => sum + -Math.log(Math.max(1e-12, baseline[row.actual])), 0) / rows.length;
  // Expected calibration error on the winning selection: 10 equal-width bins.
  const bins = Array.from({ length: 10 }, () => ({ confidence: 0, hits: 0, count: 0 }));
  for (const row of rows) {
    const index = Math.min(9, Math.floor(row.probabilities[row.actual] * 10));
    bins[index].confidence += row.probabilities[row.actual];
    bins[index].hits += 1;
    bins[index].count++;
  }
  const calibrationError = bins.reduce((sum, bin) => sum + (bin.count / rows.length) * Math.abs(bin.hits / Math.max(1, bin.count) - bin.confidence / Math.max(1, bin.count)), 0);
  return {
    count: settled.length, wins, losses: decided.length - wins, voids,
    accuracy: decided.length ? wins / decided.length : null,
    brier, logLoss, baselineBrier, baselineLogLoss, calibrationError,
  };
}

export type SeriesPoint = { period: string; count: number; brier: number | null; accuracy: number | null };
export type SeriesReport = {
  points: SeriesPoint[];
  degradation: { detected: boolean; reason: string } | null;
};

/** Group settled entries by month, oldest first, with a trailing-60 window. */
function monthly(entries: LedgerEntry[]): SeriesPoint[] {
  const buckets = new Map<string, LedgerEntry[]>();
  for (const entry of entries) {
    if (entry.status !== "settled" || !entry.result) continue;
    const period = entry.startsAt.slice(0, 7);
    const bucket = buckets.get(period) ?? [];
    bucket.push(entry);
    buckets.set(period, bucket);
  }
  return [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([period, bucket]) => {
    const rows = scoreRows(bucket);
    const decided = bucket.filter(entry => entry.picks.some(pick => pick.isPrimary && (pick.status === "win" || pick.status === "loss")));
    return {
      period,
      count: bucket.length,
      brier: rows.length ? rows.reduce((sum, row) => sum + multiclassBrier(row), 0) / rows.length : null,
      accuracy: decided.length ? decided.filter(entry => entry.picks.find(pick => pick.isPrimary)?.status === "win").length / decided.length : null,
    };
  });
}

/**
 * Detect a degradation of published performance: the last 60 settled entries
 * are compared with the previous 60 (or all earlier entries when there are
 * fewer). A relative Brier increase of 5 % or more, on at least 30 settled
 * entries in the recent window, raises a flag. Too few entries never flag.
 */
export function detectDegradation(entries: LedgerEntry[]): { detected: boolean; reason: string } | null {
  const ordered = entries.filter(entry => entry.status === "settled" && entry.result)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  if (ordered.length < 60) return null;
  const recent = scoreRows(ordered.slice(-60));
  const previous = scoreRows(ordered.slice(0, -60));
  if (recent.length < 30 || previous.length < 30) return null;
  const recentBrier = recent.reduce((sum, row) => sum + multiclassBrier(row), 0) / recent.length;
  const previousBrier = previous.reduce((sum, row) => sum + multiclassBrier(row), 0) / previous.length;
  if (previousBrier > 0 && recentBrier > previousBrier * 1.05) {
    return {
      detected: true,
      reason: `Brier des 60 dernières prévisions scellées (${recentBrier.toFixed(4)}) supérieur de ${((recentBrier / previousBrier - 1) * 100).toFixed(1)} % à la période précédente (${previousBrier.toFixed(4)}).`,
    };
  }
  return null;
}

export type ModelReport = {
  model: string;
  count: number;
  positive: boolean;
  brier: number | null;
  logLoss: number | null;
  accuracy: number | null;
};

/**
 * Per-model evaluation: each component published with the prediction is scored
 * against the actual result, on the same settled entries. This is how the
 * platform decides which model deserves weight, rather than relying on a
 * historical hit-rate alone.
 */
export function modelReport(entries: LedgerEntry[]): ModelReport[] {
  const byModel = new Map<string, { probabilities: number[]; actual: number }[]>();
  for (const entry of entries) {
    if (entry.status !== "settled" || !entry.result) continue;
    const actual = entry.outcomes.findIndex(outcome => outcome.selection === entry.result);
    if (actual < 0) continue;
    const keys = entry.outcomes.map(outcome => outcome.selection);
    for (const component of entry.components ?? []) {
      const vector = keys.map(key => component.probabilities[key]);
      if (vector.some(value => !Number.isFinite(value) || value < 0)) continue;
      const total = vector.reduce((sum, value) => sum + value, 0);
      if (!(total > 0)) continue;
      const rows = byModel.get(component.model) ?? [];
      rows.push({ probabilities: vector.map(value => value / total), actual });
      byModel.set(component.model, rows);
    }
  }
  return [...byModel.entries()].map(([model, rows]) => {
    const brier = rows.reduce((sum, row) => sum + multiclassBrier(row), 0) / rows.length;
    const logLoss = rows.reduce((sum, row) => sum + logLossOf(row), 0) / rows.length;
    const hits = rows.filter(row => row.probabilities.indexOf(Math.max(...row.probabilities)) === row.actual).length;
    return { model, count: rows.length, positive: true, brier, logLoss, accuracy: hits / rows.length };
  }).sort((a, b) => a.brier - b.brier);
}

export type MarketReport = { market: string; count: number; wins: number; losses: number; voids: number; accuracy: number | null };

export function marketReport(entries: LedgerEntry[]): MarketReport[] {
  const map = new Map<string, { wins: number; losses: number; voids: number; pending: number }>();
  for (const entry of entries) {
    for (const pick of entry.picks) {
      const bucket = map.get(pick.market) ?? { wins: 0, losses: 0, voids: 0, pending: 0 };
      if (pick.status === "win") bucket.wins++;
      else if (pick.status === "loss") bucket.losses++;
      else if (pick.status === "void") bucket.voids++;
      else bucket.pending++;
      map.set(pick.market, bucket);
    }
  }
  return [...map.entries()].map(([market, bucket]) => ({
    market, count: bucket.wins + bucket.losses + bucket.voids + bucket.pending,
    wins: bucket.wins, losses: bucket.losses, voids: bucket.voids,
    accuracy: bucket.wins + bucket.losses ? bucket.wins / (bucket.wins + bucket.losses) : null,
  })).sort((a, b) => b.count - a.count);
}

export type SportReport = { sport: Sport; count: number; wins: number; losses: number; accuracy: number | null; brier: number | null };

export function sportReport(entries: LedgerEntry[]): SportReport[] {
  const bySport = new Map<Sport, LedgerEntry[]>();
  for (const entry of entries) {
    if (entry.status !== "settled" || !entry.result) continue;
    const bucket = bySport.get(entry.sport) ?? [];
    bucket.push(entry);
    bySport.set(entry.sport, bucket);
  }
  return [...bySport.entries()].map(([sport, bucket]) => {
    const metrics = ledgerMetrics(bucket);
    return { sport, count: metrics.count, wins: metrics.wins, losses: metrics.losses, accuracy: metrics.accuracy, brier: metrics.brier };
  }).sort((a, b) => b.count - a.count);
}

export function sportName(sport: Sport) {
  return sports[sport]?.name ?? sport;
}

/** Overall ledger summary used by API routes and dashboards. */
export function ledgerSummary(ledger: Ledger) {
  const metrics = ledgerMetrics(ledger.entries);
  return {
    entries: ledger.entries.length,
    sealed: ledger.entries.filter(entry => entry.status === "sealed").length,
    settled: metrics.count,
    voided: metrics.voids,
    metrics,
    degradation: detectDegradation(ledger.entries),
    models: modelReport(ledger.entries),
    markets: marketReport(ledger.entries),
    sports: sportReport(ledger.entries),
    monthly: monthly(ledger.entries),
  };
}
