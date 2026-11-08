import { LogoutButton } from "@/components/logout-button";

type DashboardData = {
  generated_at: string;
  metrics: { events_analyzed: number; reliable_predictions: number; settled_predictions: number; wins: number; win_rate: number | null };
  sports: { key: string; name: string; enabled: boolean; events: number }[];
  predictions: { id: string; sport: string; competition: string; home: string; away: string; starts_at: string; market: string; selection: string; probability: number; confidence: string }[];
  message: string;
};

async function getDashboard(): Promise<DashboardData | null> {
  const apiUrl = process.env.BACKEND_API_URL;
  const token = process.env.INTERNAL_API_TOKEN;
  if (!apiUrl || !token) return null;
  try {
    const response = await fetch(`${apiUrl.replace(/\/$/, "")}/api/v1/dashboard`, {
      headers: { "X-Internal-Token": token }, cache: "no-store", signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) return null;
    return (await response.json()) as DashboardData;
  } catch { return null; }
}

function StatCard({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className="panel p-5"><p className="muted text-sm">{label}</p><p className="mt-3 text-3xl font-bold tracking-tight">{value}</p><p className="mt-2 text-xs muted">{detail}</p></div>;
}

export default async function Home() {
  const data = await getDashboard();
  const metrics = data?.metrics;
  const updatedAt = data?.generated_at ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(data.generated_at)) : "Indisponible";
  const sports = data?.sports ?? [
    { key: "football", name: "Football", enabled: false, events: 0 },
    { key: "tennis", name: "Tennis", enabled: false, events: 0 },
    { key: "basketball", name: "Basketball", enabled: false, events: 0 },
    { key: "baseball", name: "Baseball", enabled: false, events: 0 },
  ];

  return (
    <main className="min-h-screen pb-12">
      <header className="border-b border-white/10"><div className="shell flex min-h-[76px] items-center justify-between gap-4">
        <a href="/" className="flex items-center gap-3 no-underline"><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-300 text-xl text-slate-950">⌁</span><span><span className="block text-base font-extrabold tracking-tight">SportPredict <span className="text-emerald-300">AI</span></span><span className="block text-[10px] uppercase tracking-[.2em] text-slate-400">Sports intelligence</span></span></a>
        <div className="flex items-center gap-3"><span className="hidden rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1.5 text-xs text-emerald-200 sm:inline-flex">Session privée</span><LogoutButton /></div>
      </div></header>
      <div className="shell pt-9">
        <section className="flex flex-col justify-between gap-5 md:flex-row md:items-end"><div><p className="eyebrow">Tableau de bord</p><h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Bonjour, bienvenue.</h1><p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">Analyse les rencontres, consulte les probabilités et suis les performances de tes pronostics.</p></div>
          <div className="rounded-xl border border-white/10 bg-white/[.03] px-4 py-3 text-sm text-slate-300"><span className={`mr-2 inline-block h-2 w-2 rounded-full ${data ? "bg-emerald-300" : "bg-amber-300"}`} />{data ? "API connectée" : "API non configurée ou indisponible"}</div>
        </section>
        <section className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Rencontres analysées" value={metrics ? String(metrics.events_analyzed) : "—"} detail="Données reçues de l'API" />
          <StatCard label="Pronostics fiables" value={metrics ? String(metrics.reliable_predictions) : "—"} detail="Pronostics validés par le moteur" />
          <StatCard label="Taux de réussite" value={(metrics?.win_rate === null || metrics?.win_rate === undefined) ? "—" : `${metrics.win_rate.toFixed(1)} %`} detail={metrics ? `${metrics.wins} gagnés sur ${metrics.settled_predictions} terminés` : "Statistiques indisponibles"} />
          <StatCard label="Dernière actualisation" value={updatedAt} detail="Horodatage du backend" />
        </section>
        <section className="mt-10"><div className="mb-4 flex items-end justify-between"><div><p className="eyebrow">Explorer</p><h2 className="mt-2 text-xl font-bold">Sports suivis</h2></div><span className="text-xs text-slate-500">4 disciplines prévues</span></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{sports.map((sport) => <div key={sport.key} className={`panel p-5 ${sport.enabled ? "border-emerald-300/30" : "opacity-80"}`}><div className="flex items-center justify-between"><span className="text-2xl">{sport.key === "football" ? "⚽" : sport.key === "tennis" ? "🎾" : sport.key === "basketball" ? "🏀" : "⚾"}</span><span className="rounded-full bg-white/5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{sport.enabled ? "Actif" : "À configurer"}</span></div><h3 className="mt-5 font-semibold">{sport.name}</h3><p className="mt-1 text-xs text-slate-400">{sport.events} rencontre(s) chargée(s)</p></div>)}</div>
        </section>
        <section className="mt-10"><div className="mb-4"><p className="eyebrow">Centre d'analyse</p><h2 className="mt-2 text-xl font-bold">Pronostics du jour</h2></div>
          {data?.predictions?.length ? <div className="space-y-3">{data.predictions.map((match) => <article key={match.id} className="panel grid gap-4 p-5 md:grid-cols-[1.1fr_1fr_auto] md:items-center"><div><p className="text-[10px] font-bold tracking-[.13em] text-slate-400">{match.sport} · {match.competition}</p><p className="mt-2 font-semibold">{match.home} <span className="mx-1 text-slate-500">vs</span> {match.away}</p><p className="mt-1 text-xs text-slate-500">{new Date(match.starts_at).toLocaleString("fr-FR")}</p></div><div className="rounded-xl bg-white/[.035] px-4 py-3"><p className="text-[10px] uppercase tracking-wider text-slate-500">{match.market}</p><p className="mt-1 text-sm font-semibold">{match.selection}</p><p className="mt-1 text-xs text-slate-400">Confiance : {match.confidence}</p></div><div className="md:text-right"><p className="text-2xl font-bold text-emerald-200">{match.probability.toFixed(1)} %</p><p className="text-[10px] uppercase tracking-wider text-slate-500">Probabilité estimée</p></div></article>)}</div> : <div className="panel p-7 text-center"><p className="font-semibold">Aucun pronostic fiable disponible pour le moment.</p><p className="mt-2 text-sm leading-6 text-slate-400">{data?.message ?? "Connecte le backend et configure ses accès pour afficher les données."}</p></div>}
        </section>
        <footer className="mt-12 border-t border-white/10 pt-6 text-xs text-slate-500">SportPredict AI · Espace privé · Les probabilités ne garantissent jamais un résultat.</footer>
      </div>
    </main>
  );
}
