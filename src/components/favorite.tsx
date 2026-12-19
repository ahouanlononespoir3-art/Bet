"use client";
import { useEffect, useState } from "react";
import { Icon } from "./icons";
export function getFavorites():string[] {try{return JSON.parse(localStorage.getItem("money-favorites")||"[]");}catch{return [];}}
export function FavoriteButton({id}:{id:string}) {
  const [saved,setSaved]=useState(false);
  useEffect(()=>{const update=()=>setSaved(getFavorites().includes(id));update();window.addEventListener("money-favorites",update);return()=>window.removeEventListener("money-favorites",update);},[id]);
  function toggle(){const old=getFavorites();const next=old.includes(id)?old.filter(x=>x!==id):[...old,id];localStorage.setItem("money-favorites",JSON.stringify(next));window.dispatchEvent(new Event("money-favorites"));}
  return <button className={"favorite "+(saved?"is-saved":"")} onClick={toggle} aria-label={saved?"Retirer des favoris":"Ajouter aux favoris"} aria-pressed={saved}><Icon name="star"/></button>;
}
