"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type LiveMatch = {
  id: string;
  sourceId: string;
  eventStartAt?: string;
  competition: string;
  home: string;
  away: string;
  score: [number, number];
  halfTimeScore?: [number, number];
  status: "live" | "halftime" | "finished";
  statusLabel: string;
  eventSources: string[];
  sourceLinks?: { name: string; url: string }[];
  detailAvailable?: boolean;
  scoreConflict?: boolean;
  goalEvents: { player: string; minute: string }[];
};
type Feed = { source: string; sourceUrl: string; sources?: { name: string; url: string }[]; updatedAt: string; refreshSeconds: number; matches: LiveMatch[] };
type MatchDetails = {
  source?: string;
  sourceUrl: string;
  updatedAt: string;
  halfTimeScore?: [number, number];
  summary?: { goals: number; cards: number };
  events: { player: string; minute: string; type: "goal" | "yellow-card" | "red-card"; team: string }[];
  stats: { label: string; home: string; away: string }[];
};

export function LiveScores() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [competition, setCompetition] = useState("Toutes");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, MatchDetails>>({});
  const [detailErrors, setDetailErrors] = useState<Record<string, string>>({});
  const [detailLoading, setDetailLoading] = useState<Record<string, boolean>>({});

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/v1/live", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Les scores sont indisponibles.");
      setFeed(payload as Feed);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Les scores sont indisponibles.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const competitions = useMemo(() => ["Toutes", ...new Set((feed?.matches ?? []).map((match) => match.competition))], [feed]);
  const matches = (feed?.matches ?? []).filter((match) => competition === "Toutes" || match.competition === competition);

  const loadDetails = useCallback(async (match: LiveMatch, retry = false) => {
    setExpandedId(match.id);
    if (details[match.id] || (detailErrors[match.id] && !retry)) return;
    setDetailLoading((current) => ({ ...current, [match.id]: true }));
    setDetailErrors((current) => ({ ...current, [match.id]: "" }));
    try {
      const response = await fetch(`/api/v1/live/${encodeURIComponent(match.sourceId || match.id)}/details`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Les faits détaillés sont indisponibles.");
      setDetails((current) => ({ ...current, [match.id]: payload as MatchDetails }));
    } catch (cause) {
      setDetailErrors((current) => ({ ...current, [match.id]: cause instanceof Error ? cause.message : "Les faits détaillés sont indisponibles." }));
    } finally {
      setDetailLoading((current) => ({ ...current, [match.id]: false }));
    }
  }, [details, detailErrors]);

  return <div className="live-page">
    <div className="live-toolbar panel">
      <div>
        <strong>{feed?.matches.length ?? 0} rencontres en direct</strong>
        <p className="muted">1xBet en source principale, autres sources utilisées pour vérifier les scores · actualisation toutes les 15 secondes.</p>
      </div>
      <label className="live-filter">Compétition
        <select value={competition} onChange={(event) => setCompetition(event.target.value)}>
          {competitions.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
    </div>

    {error && <div className="notice" role="status">{error} {feed && <button className="live-retry" onClick={() => void refresh()}>Réessayer</button>}</div>}
    {loading && !feed && <div className="panel muted" role="status">Chargement des scores en direct…</div>}
    {!loading && !error && matches.length === 0 && <div className="panel muted">Aucun match en cours dans les sources pour le moment.</div>}

    {matches.length > 0 && <div className="live-grid">
      {matches.map((match) => <article className="panel live-match" key={match.id}>
        <div className="live-match-meta"><span>{match.competition}</span><span className={match.status === "finished" ? "live-status finished" : "live-status"}>
          {match.status === "live" ? `● ${match.statusLabel}` : match.statusLabel}
        </span></div>
        <div className="live-teams">
          <strong>{match.home}</strong>
          <span className="live-result" aria-label={`Score ${match.score[0]} à ${match.score[1]}`}>{match.score[0]} – {match.score[1]}</span>
          <strong>{match.away}</strong>
        </div>
        <p className="live-halftime">
          {match.halfTimeScore ? `Mi-temps : ${match.halfTimeScore[0]} – ${match.halfTimeScore[1]}` : "Score courant"}
          {match.eventSources.length > 1 && <> · confirmé par {match.eventSources.length} sources</>}
          {match.scoreConflict && <> · <strong>écart de score entre sources</strong></>}
        </p>
        {match.sourceLinks && <p className="live-match-sources">Sources : {match.sourceLinks.map((source, index) => <span key={source.name}>
          {index > 0 && " · "}{source.name}
        </span>)}</p>}
        {match.goalEvents.length > 0 && <ul className="live-goals" aria-label="Buts">
          {match.goalEvents.map((goal, index) => <li key={`${goal.player}-${goal.minute}-${index}`}><span>⚽</span> {goal.player} · {goal.minute}</li>)}
        </ul>}
        {match.detailAvailable !== false && <button className="live-details-toggle" type="button" aria-expanded={expandedId === match.id}
          onClick={() => expandedId === match.id ? setExpandedId(null) : void loadDetails(match)}>
          {expandedId === match.id ? "Masquer les faits" : "Faits marquants et statistiques"}
        </button>}
        {expandedId === match.id && <div className="live-details" id={`details-${match.id}`}>
          {detailLoading[match.id] && <p className="muted" role="status">Chargement des faits de la rencontre…</p>}
          {detailErrors[match.id] && <div className="live-detail-error" role="status">
            <span>{detailErrors[match.id]}</span>
            <button type="button" onClick={() => void loadDetails(match, true)}>Réessayer</button>
          </div>}
          {details[match.id] && <>
            {details[match.id].halfTimeScore && <p className="live-detail-summary">Mi-temps : {details[match.id].halfTimeScore![0]} – {details[match.id].halfTimeScore![1]}</p>}
            {details[match.id].summary && <p className="live-detail-summary">{details[match.id].summary!.goals} buts · {details[match.id].summary!.cards} cartons</p>}
            {details[match.id].events.length > 0 && <ul className="live-detail-events" aria-label="Événements du match">
              {details[match.id].events.map((event, index) => <li key={`${event.minute}-${event.player}-${index}`}>
                <span>{event.type === "goal" ? "⚽ But" : event.type === "red-card" ? "🟥 Carton rouge" : "🟨 Carton jaune"}</span>
                <strong>{event.player}</strong><span>{event.team} · {event.minute}</span>
              </li>)}
            </ul>}
            {details[match.id].stats.length > 0 && <div className="live-detail-stats" aria-label="Statistiques du match">
              <div className="live-detail-stats-head"><strong>{match.home}</strong><span>Statistique</span><strong>{match.away}</strong></div>
              {details[match.id].stats.map((stat) => <div className="live-detail-stat" key={stat.label}>
                <strong>{stat.home}</strong><span>{stat.label}</span><strong>{stat.away}</strong>
              </div>)}
            </div>}
            {details[match.id].events.length === 0 && details[match.id].stats.length === 0 && <p className="muted">Aucun autre fait n’est affiché par la source.</p>}
            <p className="live-detail-source">Source des faits : {details[match.id].source || "PariFoot"}
              {" · "}{new Date(details[match.id].updatedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })} (Paris)</p>
          </>}
        </div>}
      </article>)}
    </div>}

    <p className="live-attribution">Source principale 1xBet · vérifications : {(feed?.sources ?? [{ name: "PariFoot", url: feed?.sourceUrl ?? "https://www.parifoot.com/live/" }]).map((source, index) => <span key={source.name}>
      {index > 0 && " · "}{source.name}
    </span>)}
      {feed && <> · dernière lecture {new Date(feed.updatedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Europe/Paris" })} (Paris)</>}
    </p>
  </div>;
}
