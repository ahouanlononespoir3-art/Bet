"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {sports,type MoneyEvent} from "@/lib/money/types";
import {getEntityFavorites,setEntityFavorites,getFavorites,setFavorites} from "./favorite";

type Entity={id:string;label:string;sport:string};
export function FavoriteEntities({events}:{events:MoneyEvent[]}) {
 const [tab,setTab]=useState<"teams"|"competitions">("teams");
 const [teams,setTeams]=useState<string[]>([]);
 const [competitions,setCompetitions]=useState<string[]>([]);
 const [teamChoice,setTeamChoice]=useState("");
 const [competitionChoice,setCompetitionChoice]=useState("");
 const fileRef=useRef<HTMLInputElement>(null);
 const [transferMessage,setTransferMessage]=useState("");
 const exportData=()=>{const payload={format:"money-favorites",version:1,exportedAt:new Date().toISOString(),matches:getFavorites(),teams:getEntityFavorites("teams"),competitions:getEntityFavorites("competitions")};const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="money-favoris.json";a.click();URL.revokeObjectURL(url);setTransferMessage("Fichier de favoris exporté.");};
 const importData=async(file:File)=>{try{const data=JSON.parse(await file.text());if(!data||data.format!=="money-favorites"||data.version!==1||!Array.isArray(data.matches)||!Array.isArray(data.teams)||!Array.isArray(data.competitions))throw new Error("format");const clean=(v:unknown)=>[...new Set((v as unknown[]).filter((x):x is string=>typeof x==="string"&&x.length>0))];setFavorites([...new Set([...getFavorites(),...clean(data.matches)])]);setEntityFavorites("teams",[...new Set([...getEntityFavorites("teams"),...clean(data.teams)])]);setEntityFavorites("competitions",[...new Set([...getEntityFavorites("competitions"),...clean(data.competitions)])]);setTransferMessage("Favoris importés et fusionnés avec ceux déjà présents.");}catch{setTransferMessage("Fichier invalide. Sélectionnez un export MONEY.");}finally{if(fileRef.current)fileRef.current.value="";}};
 useEffect(()=>{const sync=()=>{setTeams(getEntityFavorites("teams"));setCompetitions(getEntityFavorites("competitions"));};sync();window.addEventListener("money-favorites",sync);window.addEventListener("storage",sync);return()=>{window.removeEventListener("money-favorites",sync);window.removeEventListener("storage",sync);};},[]);
 const teamOptions=useMemo(()=>{const m=new Map<string,Entity>();for(const e of events){const id=e.sport+"::"+e.home;m.set(id,{id,label:e.home,sport:e.sport});const away=e.sport+"::"+e.away;m.set(away,{id:away,label:e.away,sport:e.sport});}return [...m.values()].sort((a,b)=>a.label.localeCompare(b.label,"fr"));},[events]);
 const competitionOptions=useMemo(()=>{const m=new Map<string,Entity>();for(const e of events){const id=e.sport+"::"+e.competitionName;if(e.competitionName)m.set(id,{id,label:e.competitionName,sport:e.sport});}return [...m.values()].sort((a,b)=>a.label.localeCompare(b.label,"fr"));},[events]);
 const options=tab==="teams"?teamOptions:competitionOptions, selected=tab==="teams"?teams:competitions, choice=tab==="teams"?teamChoice:competitionChoice;
 const update=(ids:string[])=>{if(tab==="teams"){setEntityFavorites("teams",ids);setTeams(ids);setTeamChoice("");}else{setEntityFavorites("competitions",ids);setCompetitions(ids);setCompetitionChoice("");}};
 const add=()=>{if(choice&&!selected.includes(choice))update([...selected,choice]);};
 const labelFor=(id:string)=>options.find(x=>x.id===id);
 return <section className="favorite-entities">
  <div className="favorite-transfer"><button type="button" onClick={exportData}>Exporter mes favoris</button><button type="button" onClick={()=>fileRef.current?.click()}>Importer un fichier</button><input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={e=>{const file=e.target.files?.[0];if(file)void importData(file);}}/></div>{transferMessage&&<p className="favorite-transfer-message" role="status">{transferMessage}</p>}
  <div className="favorite-status-tabs" role="tablist" aria-label="Types de favoris">
   <button type="button" role="tab" aria-selected={tab==="teams"} className={tab==="teams"?"active":""} onClick={()=>setTab("teams")}>Équipes <b>{teams.length}</b></button>
   <button type="button" role="tab" aria-selected={tab==="competitions"} className={tab==="competitions"?"active":""} onClick={()=>setTab("competitions")}>Compétitions <b>{competitions.length}</b></button>
  </div>
  <div className="panel">
   <h2>{tab==="teams"?"Mes équipes":"Mes compétitions"}</h2>
   <p className="muted">{tab==="teams"?"Enregistrez les équipes pour les retrouver rapidement.":"Enregistrez les championnats et compétitions que vous suivez."}</p>
   <div className="favorite-entity-add"><select aria-label={tab==="teams"?"Choisir une équipe":"Choisir une compétition"} value={choice} onChange={e=>tab==="teams"?setTeamChoice(e.target.value):setCompetitionChoice(e.target.value)}><option value="">Sélectionner…</option>{options.filter(x=>!selected.includes(x.id)).map(x=><option key={x.id} value={x.id}>{x.label} · {sports[x.sport as keyof typeof sports]?.name??x.sport}</option>)}</select><button className="primary" type="button" disabled={!choice} onClick={add}>Ajouter</button></div>
   {selected.length?<div className="favorite-entity-list">{selected.map(id=>{const item=labelFor(id);const [sport,name]=id.split("::");return <div key={id}><span><strong>{item?.label??name}</strong><small>{sports[sport as keyof typeof sports]?.name??sport}</small></span><button type="button" className="favorite-remove" onClick={()=>update(selected.filter(x=>x!==id))}>Retirer</button></div>;})}</div>:<div className="empty favorite-entity-empty"><h3>Aucun favori enregistré</h3><p>Choisissez un élément dans la liste pour l’ajouter ici.</p></div>}
   <p className="favorite-storage-note">Ces favoris sont conservés sur cet appareil et dans ce navigateur.</p>
  </div>
 </section>;
}
