"use client";
import { useEffect, useState } from "react";

type LogoResult = { name: string; url: string; source: string | null };
export function TeamLogo({ team, competition = "", sport = "football", size = 42 }: { team: string; competition?: string; sport?: string; size?: number }) {
  const [logo, setLogo] = useState<LogoResult | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ team, competition, sport });
    fetch(`/api/logos/footylogos?${params.toString()}`)
      .then(response => response.json())
      .then(data => { if (active && data.logo) { setFailed(false); setLogo(data.logo as LogoResult); } })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [team, competition, sport]);
  return <span className="team-logo" style={{ width: size, height: size }} aria-label={logo ? `Logo de ${team}` : team}>
    {logo && !failed ? <img src={logo.url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} /> : <span>{team.trim().slice(0, 3).toUpperCase()}</span>}
  </span>;
}
