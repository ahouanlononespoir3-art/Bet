"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "./icons";
import { MatchReminderRunner } from "./match-notifications";
import { getFavorites } from "./favorite";

const primaryNav=[
  ["Accueil","/","home"],
  ["Analyses","/analyses","chart"],
  ["Combinés","/combines","layers"],
  ["Calendrier","/calendrier","calendar"],
  ["Historique","/historique","clock"]
] as const;
const moreNav=[
  ["En direct","/live","clock"],
  ["Statistiques","/statistiques","bar"],
  ["Favoris","/favoris","star"],
  ["Sources","/sources","database"],
  ["Réglages","/parametres","settings"],
  ["À propos","/a-propos","info"]
] as const;

export function Shell({children}:{children:React.ReactNode}) {
  const path=usePathname();
  const [dark,setDark]=useState(false);
  const [favoriteCount,setFavoriteCount]=useState(0);
  const [moreOpen,setMoreOpen]=useState(false);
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
  useEffect(()=>{setMoreOpen(false);},[path]);
  function toggle(){const next=!dark;setDark(next);localStorage.setItem("money-theme",next?"dark":"light");document.documentElement.dataset.theme=next?"dark":"light";}
  const active=(href:string)=>href==="/" ? path==="/" : path===href||path.startsWith(href+"/")||(href==="/calendrier"&&(path.startsWith("/sports/")||path.startsWith("/matches/")));
  const moreActive=moreNav.some(([,href])=>active(href));
  const title=[...primaryNav,...moreNav].find(([,href])=>active(href))?.[0]??(path==="/admin"?"Administration":"MONEY");
  const linkClass=(href:string)=>active(href)?"selected":"";
  const favoriteBadge= favoriteCount>0?<span className="nav-favorite-count">{favoriteCount>99?"99+":favoriteCount}</span>:null;
  return <div className="app-frame"><MatchReminderRunner/>
    <aside className="sidebar">
      <Link href="/" className="brand"><span className="brand-mark">M<span>.</span></span><span><strong>MONEY</strong><small>Analyse sportive</small></span></Link>
      <div className="side-label">Espace principal</div>
      <nav className="side-nav" aria-label="Navigation principale">
        {primaryNav.map(([label,href,icon])=><Link key={href} href={href} className={linkClass(href)} aria-current={active(href)?"page":undefined}><Icon name={icon}/>{label}</Link>)}
      </nav>
      <button className={"side-more-toggle "+(moreActive?"selected":"")} onClick={()=>setMoreOpen(v=>!v)} aria-expanded={moreOpen}><Icon name="more"/>Plus<span className="more-chevron">{moreOpen?"−":"+"}</span></button>
      {moreOpen&&<nav className="side-more-nav" aria-label="Autres rubriques">{moreNav.map(([label,href,icon])=><Link key={href} href={href} className={linkClass(href)} aria-current={active(href)?"page":undefined}><Icon name={icon}/>{label}{href==="/favoris"&&favoriteBadge}</Link>)}</nav>}
      <div className="side-bottom"><Icon name="shield"/><span>Analyse indépendante<small>Jeu responsable · 18+</small></span></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><Link href="/" className="mobile-brand"><span className="brand-mark">M<span>.</span></span><strong>MONEY</strong></Link>
        <div className="breadcrumb"><span>Espace sportif</span><span>/</span><strong>{title}</strong></div>
        <div className="topbar-actions">
          <div className="top-more-wrap"><button className={"icon-button more-button "+(moreActive?"is-active":"")} onClick={()=>setMoreOpen(v=>!v)} aria-label="Ouvrir les autres rubriques" aria-expanded={moreOpen} title="Plus"><Icon name="more"/></button>
            {moreOpen&&<nav className="top-more-menu" aria-label="Autres rubriques">{moreNav.map(([label,href,icon])=><Link key={href} href={href} className={linkClass(href)}><Icon name={icon}/><span>{label}</span>{href==="/favoris"&&favoriteBadge}</Link>)}</nav>}
          </div>
          <button className="icon-button" onClick={toggle} aria-label={dark?"Activer le mode clair":"Activer le mode sombre"} title={dark?"Mode clair":"Mode sombre"}><Icon name={dark?"sun":"moon"}/></button>
        </div>
      </header>
      <main className="content">{children}</main>
      <footer className="footer">MONEY · Estimations statistiques · 18+ · <Link href="/a-propos">Jeu responsable</Link><span className="logo-credit">Logos de football provenant de <a href="https://www.footylogos.com" target="_blank" rel="noreferrer">FootyLogos</a>. Les marques restent la propriété de leurs titulaires.</span></footer>
    </div>
    <nav className="bottom-nav" aria-label="Navigation principale mobile">{primaryNav.map(([label,href,icon])=><Link key={href} href={href} className={linkClass(href)} aria-current={active(href)?"page":undefined}><Icon name={icon}/><span>{label}</span></Link>)}</nav>
  </div>;
}
