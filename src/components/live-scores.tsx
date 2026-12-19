"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type LiveMatch = {
  id: string;
  competition: string;
  home: string;
  away: string;
  score: [number, number];
  halfTimeScore?: [number, number];
  status: "live" | "halftime" | "finished";
  statusLabel: string;
  eventSources: string[];
  goalEvents: { player: string; minute: string }[];
};
type Feed = { source: string; sourceUrl: string; updatedAt: string; refreshSeconds: number; matches: LiveMatch[] };

export function LiveScores() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [competition, setCompetition] = useState("Toutes");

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

  return <div className="live-page">
    <div className="live-toolbar panel">
      <div>
        <strong>{feed?.matches.length ?? 0} rencontres en direct</strong>
        <p className="muted">Scores et phases de jeu actualisés automatiquement toutes les 30 secondes.</p>
      </div>
      <label className="live-filter">Compétition
        <select value={competition} onChange={(event) => setCompetition(event.target.value)}>
          {competitions.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
    </div>

    {error && <div className="notice" role="status">{error} {feed && <button className="live-retry" onClick={() => void refresh()}>Réessayer</button>}</div>}
    {loading && !feed && <div className="panel muted" role="status">Chargement des scores en direct…</div>}
    {!loading && !error && matches.length === 0 && <div className="panel muted">Aucun match en cours dans la source pour le moment.</div>}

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
          {match.eventSources.length > 1 && <> · recoupé par {match.eventSources.length} sources</>}
        </p>
        {match.goalEvents.length > 0 && <ul className="live-goals" aria-label="Buts">
          {match.goalEvents.map((goal, index) => <li key={`${goal.player}-${goal.minute}-${index}`}><span>⚽</span> {goal.player} · {goal.minute}</li>)}
        </ul>}
      </article>)}
    </div>}

    <p className="live-attribution">Données de la page publique <a href="https://www.parifoot.com/live/" target="_blank" rel="noreferrer">PariFoot Live</a>
      {feed && <> · dernière lecture {new Date(feed.updatedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Europe/Paris" })} (Paris)</>}
    </p>
  </div>;
}
