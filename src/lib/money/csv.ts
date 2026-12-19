import { createHash } from "node:crypto";
import type { EventStatus, MoneyEvent, Sport } from "./types";
import { sports } from "./types";
const fields=["sport","competition","home","away","startsAt","status","homeScore","awayScore"];
export function parseCsv(text:string):MoneyEvent[] {
  if(text.length>5_000_000) throw new Error("Le fichier dépasse 5 Mo.");
  const rows:string[][]=[];let row:string[]=[],cell="",quoted=false;
  for(let i=0;i<text.length;i++) {
    const c=text[i];
    if(quoted) {
      if(c==='"'&&text[i+1]==='"'){cell+='"';i++;}
      else if(c==='"') quoted=false;
      else cell+=c;
    } else if(c==='"') {
      if(cell) throw new Error("Guillemet inattendu dans le fichier CSV.");
      quoted=true;
    } else if(c===",") {row.push(cell.trim());cell="";}
    else if(c==="\n") {row.push(cell.trim());rows.push(row);row=[];cell="";}
    else if(c!=="\r") cell+=c;
  }
  if(quoted) throw new Error("Guillemet non refermé dans le fichier CSV.");
  if(cell||row.length){row.push(cell.trim());rows.push(row);}
  if(rows.length<2) throw new Error("Le fichier doit contenir une ligne d’en-têtes et au moins un événement.");
  if(rows.length>10001) throw new Error("Le fichier dépasse 10 000 événements.");
  const header=rows.shift()!.map(x=>x.replace(/^\uFEFF/,"").trim());
  if(new Set(header).size!==header.length) throw new Error("Les en-têtes CSV doivent être uniques.");
  const missing=fields.filter(f=>!header.includes(f));
  if(missing.length) throw new Error("Colonnes obligatoires manquantes : "+missing.join(", "));
  return rows.filter(r=>r.some(Boolean)).map((r,index)=>{
    if(r.length!==header.length) throw new Error("Nombre de colonnes incorrect à la ligne "+(index+2)+".");
    const v=Object.fromEntries(header.map((h,i)=>[h,r[i]]));
    const sport=v.sport as Sport;
    if(!(sport in sports)) throw new Error("Sport inconnu à la ligne "+(index+2)+".");
    const home=v.home,away=v.away,competitionName=v.competition;
    if(!home||!away||!competitionName||home===away) throw new Error("Équipes ou compétition invalides à la ligne "+(index+2)+".");
    if(!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(v.startsAt)) throw new Error("Date ISO invalide à la ligne "+(index+2)+".");
    const timestamp=Date.parse(v.startsAt);
    if(!Number.isFinite(timestamp)) throw new Error("Date invalide à la ligne "+(index+2)+".");
    const status=(v.status||"scheduled") as EventStatus;
    if(!["scheduled","finished","postponed"].includes(status)) throw new Error("Statut invalide à la ligne "+(index+2)+".");
    let score: [number,number]|undefined;
    if(v.homeScore!==""||v.awayScore!=="") {
      const h=Number(v.homeScore),a=Number(v.awayScore);
      if(!Number.isInteger(h)||!Number.isInteger(a)||h<0||a<0) throw new Error("Score final invalide à la ligne "+(index+2)+".");
      score=[h,a];
    }
    if(status==="finished"&&!score) throw new Error("Un résultat terminé requiert les deux scores à la ligne "+(index+2)+".");
    const normalized=(name:string)=>name.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9 ]/g," ").replace(/\b(fc|afc|cf|sc|club)\b/g," ").replace(/\s+/g," ").trim();
    const compSlug=competitionName.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
    const compCode=({"premier-league":"epl","bundesliga":"bl1","la-liga":"laliga","serie-a":"seriea","ligue-1":"ligue1"} as Record<string,string>)[compSlug]??compSlug;
    const compLabel=({"epl":"Premier League","bl1":"Bundesliga","laliga":"La Liga","seriea":"Serie A","ligue1":"Ligue 1"} as Record<string,string>)[compCode]??competitionName;
    const key=[sport,compCode,normalized(home),normalized(away),new Date(timestamp).toISOString().slice(0,10)].join("|");
    const id=createHash("sha256").update(key).digest("hex").slice(0,20);
    const event:MoneyEvent={id,sport,competition:compCode,competitionName:compLabel,home,away,
      startsAt:new Date(timestamp).toISOString(),timeKnown:v.startsAt.includes("T"),status,sources:["csv-import"],...(score?{score}:{})};
    if(score&&timestamp>Date.now()) {event.status="scheduled";delete event.score;}
    return event;
  });
}
