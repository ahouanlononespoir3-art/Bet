const sports = [
  { name: "Football", short: "FOOT", icon: "⚽", events: "12 matchs suivis", active: true },
  { name: "Tennis", short: "TENNIS", icon: "🎾", events: "8 matchs suivis", active: false },
  { name: "Basketball", short: "BASKET", icon: "🏀", events: "6 matchs suivis", active: false },
  { name: "Baseball", short: "BASEBALL", icon: "⚾", events: "4 matchs suivis", active: false },
];

const examples = [
  { league: "PREMIER LEAGUE · EXEMPLE", time: "Aujourd'hui · 18:30", home: "Arsenal", away: "Chelsea", pick: "Plus de 1,5 buts", probability: "76%", confidence: "Élevée" },
  { league: "LIGA · EXEMPLE", time: "Aujourd'hui · 20:00", home: "Real Madrid", away: "Sevilla", pick: "Victoire Real Madrid", probability: "68%", confidence: "Modérée" },
  { league: "SERIE A · EXEMPLE", time: "Aujourd'hui · 20:45", home: "Inter", away: "Roma", pick: "Aucun choix fiable", probability: "—", confidence: "Données insuffisantes" },
];

function StatCard({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="panel p-5">
      <p className="muted text-sm">{label}</p>
      <p className="mt-3 text-3xl font-bold tracking-tight">{value}</p>
      <p className="mt-2 text-xs muted">{detail}</p>
    </div>
  );
}

export default function Home() {
  return (
    <main className="min-h-screen pb-12">
      <header className="border-b border-white/10">
        <div className="shell flex min-h-[76px] items-center justify-between gap-4">
          <a href="#" className="flex items-center gap-3 no-underline">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-300 text-xl text-slate-950">⌁</span>
            <span>
              <span className="block text-base font-extrabold tracking-tight">SportPredict <span className="text-emerald-300">AI</span></span>
              <span className="block text-[10px] uppercase tracking-[.2em] text-slate-400">Sports intelligence</span>
            </span>
          </a>
          <div className="flex items-center gap-3">
            <span className="hidden rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1.5 text-xs text-emerald-200 sm:inline-flex">Espace privé</span>
            <div className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-slate-700 text-sm font-bold">A</div>
          </div>
        </div>
      </header>

      <div className="shell pt-9">
        <section className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div>
            <p className="eyebrow">Tableau de bord</p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Bonjour, bienvenue.</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">Analyse les rencontres, consulte les probabilités et suis les performances de tes pronostics.</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[.03] px-4 py-3 text-sm text-slate-300">
            <span className="mr-2 inline-block h-2 w-2 rounded-full bg-amber-300" />
            Mode démonstration · données fictives
          </div>
        </section>

        <section className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Rencontres analysées" value="—" detail="En attente de connexion aux données" />
          <StatCard label="Pronostics fiables" value="—" detail="Aucun modèle actif pour le moment" />
          <StatCard label="Taux de réussite" value="—" detail="Sera calculé sur les résultats vérifiés" />
          <StatCard label="Dernière actualisation" value="—" detail="Automatisation à configurer" />
        </section>

        <section className="mt-10">
          <div className="mb-4 flex items-end justify-between">
            <div>
              <p className="eyebrow">Explorer</p>
              <h2 className="mt-2 text-xl font-bold">Sports suivis</h2>
            </div>
            <span className="text-xs text-slate-500">4 disciplines prévues</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {sports.map((sport) => (
              <div key={sport.short} className={`panel p-5 ${sport.active ? "border-emerald-300/30" : "opacity-75"}`}>
                <div className="flex items-center justify-between">
                  <span className="text-2xl">{sport.icon}</span>
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${sport.active ? "bg-emerald-300/10 text-emerald-200" : "bg-white/5 text-slate-400"}`}>
                    {sport.active ? "Prioritaire" : "À venir"}
                  </span>
                </div>
                <h3 className="mt-5 font-semibold">{sport.name}</h3>
                <p className="mt-1 text-xs text-slate-400">{sport.events}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-10">
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Centre d'analyse</p>
              <h2 className="mt-2 text-xl font-bold">Exemples de pronostics</h2>
            </div>
            <span className="text-xs text-slate-500">Aperçu de l'interface</span>
          </div>
          <div className="space-y-3">
            {examples.map((match) => (
              <article key={match.home} className="panel grid gap-4 p-5 md:grid-cols-[1.1fr_1fr_auto] md:items-center">
                <div>
                  <p className="text-[10px] font-bold tracking-[.13em] text-slate-400">{match.league}</p>
                  <p className="mt-2 font-semibold">{match.home} <span className="mx-1 text-slate-500">vs</span> {match.away}</p>
                  <p className="mt-1 text-xs text-slate-500">{match.time}</p>
                </div>
                <div className="rounded-xl bg-white/[.035] px-4 py-3">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Sélection illustrative</p>
                  <p className="mt-1 text-sm font-semibold">{match.pick}</p>
                  <p className="mt-1 text-xs text-slate-400">Confiance : {match.confidence}</p>
                </div>
                <div className="md:text-right">
                  <p className="text-2xl font-bold text-emerald-200">{match.probability}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">Probabilité fictive</p>
                </div>
              </article>
            ))}
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-500">Les matchs et pourcentages ci-dessus sont uniquement des exemples d'affichage. Ils ne proviennent pas d'une source sportive et ne constituent pas des conseils de pari.</p>
        </section>

        <footer className="mt-12 border-t border-white/10 pt-6 text-xs text-slate-500">
          SportPredict AI · Projet privé en construction · Les probabilités ne garantissent jamais un résultat.
        </footer>
      </div>
    </main>
  );
}
