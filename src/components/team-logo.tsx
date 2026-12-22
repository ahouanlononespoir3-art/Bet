"use client";
import { useEffect, useState } from "react";

type LogoResult = { name: string; url: string; source: string | null };
const logoCache = new Map<string, LogoResult | null>();
const pending = new Map<string, Promise<LogoResult | null>>();
function loadLogo(team: string, competition: string, sport: string) {
  const key = [sport, competition, team].join("|");
  if (logoCache.has(key)) return Promise.resolve(logoCache.get(key) ?? null);
  const existing = pending.get(key);
  if (existing) return existing;
  const params = new URLSearchParams({ team, competition, sport });
  const request = fetch(`/api/logos/footylogos?${params.toString()}`)
    .then(async response => {
      if (!response.ok) throw new Error("Logo service unavailable");
      const data = await response.json() as { logo?: LogoResult | null };
      return data.logo ?? null;
    })
    .catch(() => null)
    .then(result => { logoCache.set(key, result); pending.delete(key); return result; });
  pending.set(key, request);
  return request;
}
export function TeamLogo({ team, competition = "", sport = "football", size = 42, logoUrl, lookup = false }: { team: string; competition?: string; sport?: string; size?: number; logoUrl?: string; lookup?: boolean }) {
  const [logo, setLogo] = useState<LogoResult | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false);
    setLogo(null);
    if (logoUrl || !lookup) return () => { active = false; };
    void loadLogo(team, competition, sport).then(result => { if (active) setLogo(result); });
    return () => { active = false; };
  }, [team, competition, sport, logoUrl, lookup]);
  const initials = team.trim().split(/\s+/).slice(0, 2).map(part => part[0] ?? "").join("").toUpperCase() || "—";
  return <span className="team-logo" style={{ width: size, height: size }} role="img" aria-label={`Logo de ${team}`} title={team}>
    {(logoUrl || logo?.url) && !failed ? <img src={logoUrl || logo?.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} /> : <span>{initials}</span>}
  </span>;
}
