"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function LogoutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  async function logout() {
    setLoading(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }
  return <button type="button" onClick={logout} disabled={loading} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 transition hover:border-white/25 hover:text-white disabled:opacity-50">{loading ? "Déconnexion…" : "Se déconnecter"}</button>;
}
