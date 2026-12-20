"use client";
import { useEffect, useState } from "react";
import { Icon } from "./icons";

const KEY = "money-favorites";
const ENTITY_KEYS = { teams: "money-favorite-teams", competitions: "money-favorite-competitions" } as const;
const validIds = (value: unknown): string[] =>
  Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && id.length > 0))] : [];

export function getEntityFavorites(kind: keyof typeof ENTITY_KEYS): string[] {
  try { return validIds(JSON.parse(localStorage.getItem(ENTITY_KEYS[kind]) || "[]")); } catch { return []; }
}
export function setEntityFavorites(kind: keyof typeof ENTITY_KEYS, ids: string[]) {
  try { localStorage.setItem(ENTITY_KEYS[kind], JSON.stringify(validIds(ids))); window.dispatchEvent(new Event("money-favorites")); return true; } catch { return false; }
}
export function getFavorites(): string[] {
  try { return validIds(JSON.parse(localStorage.getItem(KEY) || "[]")); } catch { return []; }
}
export function setFavorites(ids: string[]) {
  try { localStorage.setItem(KEY, JSON.stringify(validIds(ids))); window.dispatchEvent(new Event("money-favorites")); return true; } catch { return false; }
}
export function toggleFavorite(id: string) {
  const current = getFavorites();
  return setFavorites(current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
}
export function FavoriteButton({id}:{id:string}) {
  const [saved,setSaved]=useState(false);
  useEffect(()=>{
    const update=()=>setSaved(getFavorites().includes(id));
    update();
    window.addEventListener("money-favorites",update);
    window.addEventListener("storage",update);
    return()=>{window.removeEventListener("money-favorites",update);window.removeEventListener("storage",update);};
  },[id]);
  function toggle(){toggleFavorite(id);}
  return <button type="button" className={"favorite "+(saved?"is-saved":"")} onClick={toggle} aria-label={saved?"Retirer des favoris":"Ajouter aux favoris"} aria-pressed={saved} title={saved?"Retirer des favoris":"Ajouter aux favoris"}><Icon name="star"/></button>;
}
