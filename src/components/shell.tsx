"use client";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "./icons";
import { MatchReminderRunner } from "./match-notifications";
import { getFavorites } from "./favorite";

const primaryNav = [
  ["Accueil", "/", "home"],
  ["Analyses", "/analyses", "chart"],
  ["Combinés", "/combines", "layers"],
] as const;

type NavItem = readonly [string, string, string];

const navGroups: { title: string; items: readonly NavItem[] }[] = [
  { title: "Explorer", items: [["Calendrier", "/calendrier", "calendar"], ["En direct", "/live", "clock"]] },
  { title: "Suivi", items: [["Historique", "/historique", "clock"], ["Favoris", "/favoris", "star"]] },
  { title: "Performance", items: [["Statistiques", "/statistiques", "bar"], ["IA neuronale", "/intelligence", "chart"], ["Sources", "/sources", "database"]] },
  { title: "Application", items: [["Réglages", "/parametres", "settings"], ["À propos", "/a-propos", "info"]] },
];

const mobileNav = [
  ["Accueil", "/", "home"],
  ["Analyses", "/analyses", "chart"],
  ["Combinés", "/combines", "layers"],
  ["Historique", "/historique", "clock"],
  ["Menu", "#menu", "more"],
] as const;

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [dark, setDark] = useState(false);
  const [favoriteCount, setFavoriteCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const update = () => setFavoriteCount(getFavorites().length);
    update();
    window.addEventListener("money-favorites", update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener("money-favorites", update);
      window.removeEventListener("storage", update);
    };
  }, []);

  useEffect(() => {
    const apply = () => {
      const mode = localStorage.getItem("money-theme") || "system";
      const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      const resolved = mode === "system" ? systemDark : mode === "dark";
      setDark(resolved);
      document.documentElement.dataset.theme = resolved ? "dark" : "light";
      document.documentElement.dataset.fontSize = localStorage.getItem("money-font-size") || "normal";
      document.documentElement.dataset.density = localStorage.getItem("money-density") || "comfortable";
    };
    apply();
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onStorage = () => apply();
    media.addEventListener("change", apply);
    window.addEventListener("storage", onStorage);
    window.addEventListener("money-preferences", onStorage);
    return () => {
      media.removeEventListener("change", apply);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("money-preferences", onStorage);
    };
  }, []);

  useEffect(() => { setMenuOpen(false); }, [path]);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    localStorage.setItem("money-theme", next ? "dark" : "light");
    document.documentElement.dataset.theme = next ? "dark" : "light";
  }

  const active = (href: string) =>
    href === "/"
      ? path === "/"
      : path === href || path.startsWith(href + "/") ||
        (href === "/calendrier" && (path.startsWith("/sports/") || path.startsWith("/matches/")));
  const title = [...primaryNav, ...navGroups.flatMap(group => group.items)]
    .find(([, href]) => active(href))?.[0] ?? (path === "/admin" ? "Administration" : "MONEY");
  const favoriteBadge = favoriteCount > 0
    ? <span className="nav-favorite-count">{favoriteCount > 99 ? "99+" : favoriteCount}</span>
    : null;

  const renderLink = ([label, href, icon]: readonly [string, string, string]) => (
    <Link key={href} href={href} className={active(href) ? "selected" : ""}
      aria-current={active(href) ? "page" : undefined}>
      <Icon name={icon} /><span>{label}</span>{href === "/favoris" && favoriteBadge}
    </Link>
  );

  return (
    <div className="app-frame">
      <MatchReminderRunner />
      <aside className="sidebar">
        <Link href="/" className="brand">
          <Image className="brand-mark" src="/money-logo.svg" alt="MONEY — Sport Predict" width={180} height={59} priority />
          <span><strong>MONEY</strong><small>SPORT PREDICT</small><small className="brand-tagline">Analysez. Prédisez. Gagnez !</small></span>
        </Link>
        <div className="sidebar-caption">Votre espace</div>
        <nav className="side-nav" aria-label="Navigation principale">
          {primaryNav.map(renderLink)}
        </nav>
        <div className="sidebar-divider" />
        <div className="sidebar-groups">
          {navGroups.map(group => (
            <section className="sidebar-group" key={group.title}>
              <h2>{group.title}</h2>
              <nav aria-label={group.title}>{group.items.map(renderLink)}</nav>
            </section>
          ))}
        </div>
        <div className="side-bottom">
          <span className="side-bottom-icon"><Icon name="shield" /></span>
          <span>Analyse indépendante<small>Jeu responsable · 18+</small></span>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <Link href="/" className="mobile-brand">
            <Image className="brand-mark" src="/money-logo.svg" alt="MONEY — Sport Predict" width={132} height={44} priority />
          </Link>
          <div className="breadcrumb"><span>Votre espace</span><span>/</span><strong>{title}</strong></div>
          <div className="topbar-actions">
            <button className="icon-button mobile-menu-toggle" onClick={() => setMenuOpen(value => !value)}
              aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={menuOpen}>
              <Icon name="more" />
            </button>
            <button className="icon-button" onClick={toggleTheme}
              aria-label={dark ? "Activer le mode clair" : "Activer le mode sombre"}
              title={dark ? "Mode clair" : "Mode sombre"}>
              <Icon name={dark ? "sun" : "moon"} />
            </button>
          </div>
        </header>

        {menuOpen && <button className="mobile-menu-backdrop" onClick={() => setMenuOpen(false)} aria-label="Fermer le menu" />}
        <aside id="money-mobile-drawer" className={"mobile-drawer" + (menuOpen ? " is-open" : "")} aria-label="Toutes les rubriques" aria-hidden={!menuOpen}>
          <div className="mobile-drawer-heading"><strong>Navigation</strong><span>Accédez à chaque espace de MONEY</span></div>
          <nav className="mobile-drawer-primary" aria-label="Accès rapides">{primaryNav.map(renderLink)}</nav>
          {navGroups.map(group => (
            <section className="mobile-drawer-group" key={group.title}>
              <h2>{group.title}</h2>
              <nav aria-label={group.title}>{group.items.map(renderLink)}</nav>
            </section>
          ))}
          <div className="mobile-drawer-foot">MONEY · Analyse sportive indépendante</div>
        </aside>

        <main className="content">{children}</main>
        <footer className="footer">MONEY · Estimations statistiques · 18+ · <Link href="/a-propos">Jeu responsable</Link>
        </footer>
      </div>

      <nav className="bottom-nav" aria-label="Navigation principale mobile">
        {mobileNav.map(([label, href, icon]) => href === "#menu" ? (
          <button key={href} type="button" className={menuOpen ? "selected" : ""}
            onClick={() => setMenuOpen(value => !value)} aria-expanded={menuOpen}
            aria-controls="money-mobile-drawer">
            <Icon name={icon} /><span>{label}</span>
          </button>
        ) : (
          <Link key={href} href={href} className={active(href) ? "selected" : ""}
            aria-current={active(href) ? "page" : undefined}>
            <Icon name={icon} /><span>{label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
