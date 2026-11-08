"use client";

import { FormEvent, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await response.json();
      if (!response.ok) { setError(data.error ?? "Connexion impossible."); return; }
      const next = searchParams.get("next");
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
      router.refresh();
    } catch {
      setError("Le serveur ne répond pas. Réessaie dans quelques instants.");
    } finally { setLoading(false); }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-12">
      <section className="panel w-full max-w-md p-7 sm:p-9">
        <div className="mb-8 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-300 text-xl text-slate-950">⌁</span>
          <div><p className="text-lg font-extrabold">SportPredict <span className="text-emerald-300">AI</span></p><p className="text-[10px] uppercase tracking-[.2em] text-slate-400">Espace administrateur privé</p></div>
        </div>
        <p className="eyebrow">Authentification</p>
        <h1 className="mt-2 text-2xl font-bold">Connexion</h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">Cet espace est réservé à son administrateur.</p>
        <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
          <label className="block text-sm font-medium" htmlFor="username">Identifiant</label>
          <input id="username" autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} className="w-full rounded-xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm outline-none focus:border-emerald-300" />
          <label className="block text-sm font-medium" htmlFor="password">Mot de passe</label>
          <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm outline-none focus:border-emerald-300" />
          {error && <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>}
          <button type="submit" disabled={loading} className="w-full rounded-xl bg-emerald-300 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-200 disabled:cursor-not-allowed disabled:opacity-60">{loading ? "Connexion…" : "Se connecter"}</button>
        </form>
        <p className="mt-6 text-center text-xs text-slate-500">Connexion sécurisée · Accès individuel</p>
      </section>
    </main>
  );
}
