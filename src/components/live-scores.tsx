"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { TeamLogo } from "@/components/team-logo";

type LiveMatch = {
  id: string; sourceId: string; eventStartAt?: string; competition: string;
  home: string; away: string; score: [number, number]; halfTimeScore?: [number, number];
  status: "live" | "halftime" | "finished"; statusLabel: string;
  eventSources: string[]; sourceLinks?: { name: string; url: string }[];
  detailAvailable?: boolean; scoreConflict?: boolean;
  goalEvents: { player: string; minute: string }[];
};
type Feed = {
  source: string; sourceUrl: string; sources?: { name: string; url: string }[];
  updatedAt: string; refreshSeconds: number; primaryAvailable?: boolean; matches: LiveMatch[];
};
type MatchDetails = {
  source?: string; sourceUrl: string; updatedAt: string; halfTimeScore?: [number, number];
  summary?: { goals: number; cards: number };
  events: { player: string; minute: string; type: "goal" | "yellow-card" | "red-card"; team: string }[];
  stats: { label: string; home: string; away: string }[];
};
type StatusFilter = "all" | "live" | "halftime" | "finished";

export function LiveScores() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [competition, setCompetition] = useState("Toutes");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, MatchDetails>>({});
  const [detailErrors, setDetailErrors] = useState<Record<string, string>>({});
  const [detailLoading, setDetailLoading] = useState<Record<string, boolean>>({});

  const refresh = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const response = await fetch("/api/v1/live", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Les scores sont indisponibles.");
      if (!Array.isArray(payload.matches)) throw new Error("Le flux reçu est incomplet.");
      setFeed(payload as Feed);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Les scores sont momentanément indisponibles.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, Math.max(15, feed?.refreshSeconds ?? 30) * 1000);
    return () => window.clearInterval(timer);
  }, [refresh, feed?.refreshSeconds]);

  const competitions = useMemo(
    () => ["Toutes", ...Array.from(new Set((feed?.matches ?? []).map((match) => match.competition))).sort((a, b) => a.localeCompare(b, "fr"))],
    [feed],
  );
  const counts = useMemo(() => ({
    all: feed?.matches.length ?? 0,
    live: feed?.matches.filter((match) => match.status === "live").length ?? 0,
    halftime: feed?.matches.filter((match) => match.status === "halftime").length ?? 0,
    finished: feed?.matches.filter((match) => match.status === "finished").length ?? 0,
  }), [feed]);
  const matches = useMemo(() => (feed?.matches ?? []).filter((match) => {
    const matchesCompetition = competition === "Toutes" || match.competition === competition;
    const needle = query.trim().toLocaleLowerCase("fr");
    const matchesQuery = !needle || [match.home, match.away, match.competition].some((value) => value.toLocaleLowerCase("fr").includes(needle));
    return matchesCompetition && matchesQuery && (status === "all" || match.status === status);
  }), [feed, competition, query, status]);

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

  const updatedAt = feed?.updatedAt ? new Date(feed.updatedAt) : null;
  const stale = updatedAt ? Date.now() - updatedAt.getTime() > Math.max(90, (feed?.refreshSeconds ?? 30) * 3) * 1000 : false;
  const timeLabel = updatedAt && Number.isFinite(updatedAt.getTime())
    ? updatedAt.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Africa/Porto-Novo" })
    : null;

  return <div className="live-page">
    <section className="live-toolbar panel" aria-label="Filtres des rencontres en direct">
      <div className="live-toolbar-heading">
        <div>
          <strong className="live-total">{counts.all} rencontres suivies</strong>
          <p className="muted">Scores publics · 1xBet en source principale, vérifications secondaires lorsqu’elles sont disponibles.</p>
          <p className="live-updated" aria-live="polite">
            {timeLabel ? `Dernière lecture : ${timeLabel} (heure du Bénin)` : "En attente de la première lecture"}
            {stale && <span className="live-stale"> · données potentiellement anciennes</span>}
          </p>
        </div>
        <button className="live-refresh" type="button" onClick={() => void refresh(true)} disabled={refreshing} aria-label="Actualiser les scores">
          {refreshing ? "Actualisation…" : "↻ Actualiser"}
        </button>
      </div>
      <div className="live-status-tabs" role="group" aria-label="Filtrer par état du match">
        {([
          ["all", "Tous"], ["live", "En direct"], ["halftime", "Mi-temps"], ["finished", "Terminés"],
        ] as [StatusFilter, string][]).map(([key, label]) => (
          <button key={key} type="button" className={status === key ? "active" : ""} aria-pressed={status === key} onClick={() => setStatus(key)}>
            {label}<span>{counts[key]}</span>
          </button>
        ))}
      </div>
      <div className="live-filters-row">
        <label className="live-search">Rechercher une équipe
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom d’une équipe…" />
        </label>
        <label className="live-filter">Compétition
          <select value={competition} onChange={(event) => setCompetition(event.target.value)}>
            {competitions.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      </div>
    </section>

    {error && <div className="notice live-error" role="status">
      <span>{feed ? "La dernière actualisation a échoué. Les derniers scores reçus sont conservés. " : ""}{error}</span>
      <button className="live-retry" onClick={() => void refresh(true)} disabled={refreshing}>Réessayer</button>
    </div>}
    {loading && !feed && <div className="panel muted" role="status">Chargement des scores en direct…</div>}
    {!loading && matches.length === 0 && <div className="panel live-empty">
      <strong>{query || competition !== "Toutes" || status !== "all" ? "Aucune rencontre ne correspond aux filtres." : "Aucune rencontre disponible pour le moment."}</strong>
      <p className="muted">Les matchs apparaissent uniquement lorsqu’une source publique fournit des données exploitables.</p>
      {(query || competition !== "Toutes" || status !== "all") && <button type="button" className="live-reset" onClick={() => { setQuery(""); setCompetition("Toutes"); setStatus("all"); }}>Effacer les filtres</button>}
    </div>}

    {matches.length > 0 && <div className="live-grid">
      {matches.map((match) => <article className="panel live-match" key={match.id}>
        <div className="live-match-meta"><span>{match.competition}</span><span className={`live-status ${match.status}`}>
          {match.status === "live" ? `● ${match.statusLabel}` : match.statusLabel}
        </span></div>
        <div className="live-teams">
          <div className="live-team"><TeamLogo team={match.home} competition={match.competition} sport="football" size={34}/><strong>{match.home}</strong></div>
          <span className="live-result" aria-label={`Score ${match.score[0]} à ${match.score[1]}`}>{match.score[0]} – {match.score[1]}</span>
          <div className="live-team"><TeamLogo team={match.away} competition={match.competition} sport="football" size={34}/><strong>{match.away}</strong></div>
        </div>
        <p className="live-halftime">
          {match.halfTimeScore ? `Mi-temps : ${match.halfTimeScore[0]} – ${match.halfTimeScore[1]}` : "Score fourni par la source"}
          {match.eventSources.length > 1 && <> · vérifié par {match.eventSources.length} sources</>}
          {match.scoreConflict && <> · <strong className="live-conflict">⚠ Scores divergents entre les sources</strong></>}
        </p>
        {match.sourceLinks && <p className="live-match-sources">Sources : {match.sourceLinks.map((source, index) => <span key={source.name}>{index > 0 && " · "}{source.name}</span>)}</p>}
        {match.goalEvents.length > 0 && <ul className="live-goals" aria-label="Buts">{match.goalEvents.map((goal, index) => <li key={`${goal.player}-${goal.minute}-${index}`}>⚽ {goal.player} · {goal.minute}</li>)}</ul>}
        {match.detailAvailable !== false && <button className="live-details-toggle" type="button" aria-expanded={expandedId === match.id}
          onClick={() => expandedId === match.id ? setExpandedId(null) : void loadDetails(match)}>
          {expandedId === match.id ? "Masquer les faits" : "Faits marquants et statistiques"}
        </button>}
        {expandedId === match.id && <div className="live-details" id={`details-${match.id}`}>
          {detailLoading[match.id] && <p className="muted" role="status">Chargement des faits de la rencontre…</p>}
          {detailErrors[match.id] && <div className="live-detail-error" role="status"><span>{detailErrors[match.id]}</span><button type="button" onClick={() => void loadDetails(match, true)}>Réessayer</button></div>}
          {details[match.id] && <>
            {details[match.id].halfTimeScore && <p className="live-detail-summary">Mi-temps : {details[match.id].halfTimeScore![0]} – {details[match.id].halfTimeScore![1]}</p>}
            {details[match.id].summary && <p className="live-detail-summary">{details[match.id].summary!.goals} buts · {details[match.id].summary!.cards} cartons</p>}
            {details[match.id].events.length > 0 && <ul className="live-detail-events" aria-label="Événements du match">{details[match.id].events.map((event, index) => <li key={`${event.minute}-${event.player}-${index}`}>
              <span>{event.type === "goal" ? "⚽ But" : event.type === "red-card" ? "🟥 Carton rouge" : "🟨 Carton jaune"}</span><strong>{event.player}</strong><span>{event.team} · {event.minute}</span>
            </li>)}</ul>}
            {details[match.id].stats.length > 0 && <div className="live-detail-stats" aria-label="Statistiques du match">
              <div className="live-detail-stats-head"><strong>{match.home}</strong><span>Statistique</span><strong>{match.away}</strong></div>
              {details[match.id].stats.map((stat) => <div className="live-detail-stat" key={stat.label}><strong>{stat.home}</strong><span>{stat.label}</span><strong>{stat.away}</strong></div>)}
            </div>}
            {details[match.id].events.length === 0 && details[match.id].stats.length === 0 && <p className="muted">La source ne fournit actuellement aucun événement ni statistique détaillée pour ce match.</p>}
            <p className="live-detail-source">Données : {details[match.id].source || "1xBet"} · {new Date(details[match.id].updatedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Porto-Novo" })} (Bénin)</p>
          </>}
        </div>}
      </article>)}
    </div>}
    <p className="live-attribution">Sources consultées : {(feed?.sources ?? []).map((source, index) => <span key={source.name}>{index > 0 && " · "}{source.name}</span>)}
      {feed?.sources?.length === 0 && "Aucune source n’a confirmé sa disponibilité."}
      {feed && <> · intervalle automatique : {feed.refreshSeconds || 30} s</>}
    </p>
  </div>;
}
