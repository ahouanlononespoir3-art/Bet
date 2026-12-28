export type Sport = "football" | "basketball" | "tennis" | "baseball" | "hockey" | "american-football" | "australian-football" | "rugby" | "volleyball" | "table-tennis" | "handball" | "mma";
export type EventStatus = "scheduled" | "live" | "finished" | "postponed";
export type MoneyEvent = {
  id: string; sport: Sport; competition: string; competitionName: string;
  home: string; away: string; homeLogo?: string; awayLogo?: string; startsAt: string; timeKnown: boolean;
  status: EventStatus; score?: [number, number]; sources: string[];
};
export type Pick = { market: "result" | "double" | "total25" | "btts" | "total" | "handicap"; selection: string; label: string; probability: number };
export type Vote = { source: string; selection: string; weight: number };
export type ModelComponent = { model: string; probabilities: Record<string, number> };
export type NeuralTrace = {
  sport: Sport; observations: number; validationBrier: number; baselineBrier: number; improvement: number;
  inputs: { name: string; value: number }[];
  hidden: { index: number; activation: number; bias: number; weights: number[]; signals: number[]; contributions: number[] }[];
  outputs: { selection: string; name: string; logit: number; probability: number; bias: number; weights: number[]; signals: number[]; contributions: number[] }[];
};
export type Prediction = {
  eventId: string; generatedAt: string; picks: Pick[]; outcomes?: {selection: string; label: string; probability: number}[]; confidence: number;
  sample: number; agreement: number | null; votes: Vote[]; explanation: string;
  dataQuality?: "low" | "medium" | "good"; warnings?: string[];
  calibration?: { method: "temperature-scaling"; temperature: number; observations: number };
  components?: ModelComponent[];\n  neuralTrace?: NeuralTrace;
};
export type ExternalTip = { eventId: string; source: string; market: string; selection: string; label: string; probability: number | null; publishedAt: string; url: string; weight: number };
export type Provider = { id: string; name: string; url: string; state: "ok" | "limited" | "error" | "disabled"; count: number; checkedAt: string; detail: string };
export type BookmakerOdd = {
  id: string; eventId: string; sourceEventId: string; sport: string; competition: string;
  home: string; away: string; startsAt: string; marketId: string; market: string;
  selectionId: string; selection: string; line: string | null; odds: number;
  status: string; updatedAt: string; bookmaker: string; reversedTeams: boolean;
};
export type BookmakerFeedMetadata = {
  provider: string; capturedAt: string; feedConfigured: boolean; eventCount: number; oddsCount: number;
};
export type PublicSourceRecord = {
  id: string; sourceId: string; source: string;
  category: "fixture" | "result" | "prediction" | "analysis" | "odds" | "stat" | "player";
  eventId: string | null; entity: string | null; metric: string | null; value: string | null;
  market: string | null; selection: string | null; probability: number | null; odds: number | null;
  label: string | null; startsAt: string | null; url: string; capturedAt: string;
};
export type Formula1Race = {id:string;name:string;country:string|null;circuit:string|null;startsAt:string;status:"scheduled"|"finished"|"postponed";season:number|string|null;type:string};
export type Snapshot = {
  updatedAt: string; events: MoneyEvent[]; forecasts: Prediction[]; providers: Provider[];
  externalTips?: ExternalTip[]; publicSourceData?: PublicSourceRecord[]; bookmakerOdds?: BookmakerOdd[]; bookmakerFeed?: BookmakerFeedMetadata; formula1Races?: Formula1Race[];
};
export const sports: Record<Sport, {name: string; icon: string; draw: boolean}> = {
  football: {name:"Football",icon:"⚽",draw:true},
  basketball: {name:"Basketball",icon:"🏀",draw:false},
  tennis: {name:"Tennis",icon:"🎾",draw:false},
  baseball: {name:"Baseball",icon:"⚾",draw:false},
  hockey: {name:"Hockey sur glace",icon:"🏒",draw:false},
  "american-football": {name:"Football américain",icon:"🏈",draw:false},
  "australian-football": {name:"Football australien (AFL)",icon:"🏉",draw:true},
  rugby: {name:"Rugby",icon:"🏉",draw:true},
  volleyball: {name:"Volleyball",icon:"🏐",draw:false},
  "table-tennis": {name:"Tennis de table",icon:"🏓",draw:false},
  handball: {name:"Handball",icon:"🤾",draw:true},
  mma: {name:"MMA",icon:"🥊",draw:false}
};
export function formatDate(e: MoneyEvent) {
  return new Intl.DateTimeFormat("fr-FR", e.timeKnown
    ? { day:"numeric", month:"short", hour:"2-digit", minute:"2-digit", timeZone:"Africa/Porto-Novo" }
    : { day:"numeric", month:"short", timeZone:"UTC" }).format(new Date(e.startsAt)) + (e.timeKnown ? "" : " · heure inconnue");
}
export function percent(n: number) { return Math.round(n * 100) + " %"; }
