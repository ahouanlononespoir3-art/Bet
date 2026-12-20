"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "./icons";
import { MatchReminderRunner } from "./match-notifications";
import { getFavorites } from "./favorite";
const nav=[["Accueil","/","home"],["En direct","/live","clock"],["Calendrier","/calendrier","calendar"],["Analyses","/analyses","chart"],["Combinés","/combines","layers"],["Historique","/historique","clock"],["Statistiques","/statistiques","bar"],["Favoris","/favoris","star"],["Sources","/sources","database"],["Réglages","/parametres","settings"],["À propos","/a-propos","info"]];
export function Shell({children}:{children:React.ReactNode}) {
  const path=usePathname();
  const [dark,setDark]=useState(false);
  const [favoriteCount,setFavoriteCount]=useState(0);
  useEffect(()=>{const update=()=>setFavoriteCount(getFavorites().length);update();window.addEventListener("money-favorites",update);window.addEventListener("storage",update);return()=>{window.removeEventListener("money-favorites",update);window.removeEventListener("storage",update);};},[]);
  useEffect(()=>{
    const apply=()=>{
      const mode=localStorage.getItem("money-theme")||"system";
      const systemDark=window.matchMedia("(prefers-color-scheme: dark)").matches;
      const resolved=mode==="system"?systemDark:mode==="dark";
      setDark(resolved);
      document.documentElement.dataset.theme=resolved?"dark":"light";
      document.documentElement.dataset.fontSize=localStorage.getItem("money-font-size")||"normal";
      document.documentElement.dataset.density=localStorage.getItem("money-density")||"comfortable";
    };
    apply();
    const media=window.matchMedia("(prefers-color-scheme: dark)");
    const onStorage=()=>apply();
    media.addEventListener("change",apply);
    window.addEventListener("storage",onStorage);
    window.addEventListener("money-preferences",onStorage);
    return()=>{media.removeEventListener("change",apply);window.removeEventListener("storage",onStorage);window.removeEventListener("money-preferences",onStorage);};
  },[]);
  function toggle(){const next=!dark;setDark(next);localStorage.setItem("money-theme",next?"dark":"light");document.documentElement.dataset.theme=next?"dark":"light";}
  const active=(href:string)=>href==="/"?path==="/":path===href||path.startsWith(href+"/")||(href==="/calendrier"&&(path.startsWith("/sports/")||path.startsWith("/matches/"))&&path!=="/matches/");
  const title=nav.find(n=>active(n[1]))?.[0]??(path==="/admin"?"Administration":"MONEY");
  return <div className="app-frame"><MatchReminderRunner/>
    <aside className="sidebar">
      <Link href="/" className="brand"><span className="brand-mark">M<span>.</span></span><span><strong>MONEY</strong><small>Analyse sportive</small></span></Link>
      <div className="side-label">Navigation</div>
      <nav className="side-nav" aria-label="Navigation principale">{nav.map(([label,href,icon])=><Link key={href} href={href} className={active(href)?"selected":""} aria-current={active(href)?"page":undefined}><Icon name={icon}/>{label}{href==="/favoris"&&favoriteCount>0?<span className="nav-favorite-count">{favoriteCount>99?"99+":favoriteCount}</span>:null}</Link>)}</nav>
      <div className="side-bottom"><Icon name="shield"/><span>Analyse indépendante<small>Jeu responsable · 18+</small></span></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><Link href="/" className="mobile-brand"><span className="brand-mark">M<span>.</span></span><strong>MONEY</strong></Link>
        <div className="breadcrumb"><span>Espace sportif</span><span>/</span><strong>{title}</strong></div>
        <button className="icon-button" onClick={toggle} aria-label={dark?"Activer le mode clair":"Activer le mode sombre"} title={dark?"Mode clair":"Mode sombre"}><Icon name={dark?"sun":"moon"}/></button>
      </header>
      <main className="content">{children}</main>
      <footer className="footer">MONEY · Estimations statistiques · 18+ · <Link href="/a-propos">Jeu responsable</Link><span className="logo-credit">Logos de football provenant de <a href="https://www.footylogos.com" target="_blank" rel="noreferrer">FootyLogos</a>. Les marques restent la propriété de leurs titulaires.</span></footer>
    </div>
    <nav className="bottom-nav" aria-label="Navigation mobile">{[nav[0],nav[3],nav[2],nav[4],nav[6],nav[1]].map(([label,href,icon])=><Link key={href} href={href} className={active(href)?"selected":""} aria-current={active(href)?"page":undefined}><Icon name={icon}/><span>{label}</span></Link>)}</nav>
  </div>;
}
