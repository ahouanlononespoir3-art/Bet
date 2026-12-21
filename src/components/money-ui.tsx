import Link from "next/link";
import type { BookmakerOdd, MoneyEvent, Prediction } from "@/lib/money/types";
import { formatDate, percent, sports } from "@/lib/money/types";
import { FavoriteButton } from "./favorite";
import { Icon } from "./icons";
import { TeamLogo } from "./team-logo";
export type Item={event:MoneyEvent; prediction:Prediction};
export function bestAvailablePick(prediction:Prediction) { return [...prediction.picks].sort((a,b)=>b.probability-a.probability)[0]; }
export function Heading({kicker,title,description}:{kicker:string;title:string;description?:string}) { return <div className="page-heading"><p className="eyebrow">{kicker}</p><h1>{title}</h1>{description&&<p className="lead">{description}</p>}</div>; }
export function Confidence({prediction}:{prediction:Prediction}) { const n=prediction.confidence; return <div className="confidence"><div><span>Confiance {n<55?"faible":n<75?"moyenne":"élevée"}</span><strong>{n}/100</strong></div><span className="meter"><i style={{width:n+"%"}}/></span></div>; }
export function OddsInline({eventId,odds}:{eventId:string;odds:BookmakerOdd[]}) {
 const active=odds.filter(o=>o.eventId===eventId&&o.status==="active"&&Number.isFinite(o.odds)&&o.odds>1);
 if(!active.length) return null;
 const latest=(rows:BookmakerOdd[])=>[...rows].sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0];
 const result=active.filter(o=>o.marketId==="1"||/1x2|résultat du match|resultat du match|match winner/i.test(o.market));
 const labels=[["1","Domicile"],["2","Nul"],["3","Extérieur"]] as const;
 const main=labels.flatMap(([id,label])=>{const odd=latest(result.filter(o=>o.selectionId===id));return odd?[{label,odd}]:[];});
 const fallbackMarket=active.reduce((best,o)=>!best||Date.parse(o.updatedAt)>Date.parse(best.updatedAt)?o:best,undefined as BookmakerOdd|undefined);
 const fallback=fallbackMarket?active.filter(o=>o.marketId===fallbackMarket.marketId&&o.market===fallbackMarket.market&&o.line===fallbackMarket.line).sort((a,b)=>a.selection.localeCompare(b.selection,"fr")).slice(0,3).map(odd=>({label:odd.selection,odd})):[];
 const shown=main.length?main:fallback;
 return <div className="odds-inline" aria-label="Cotes 1xBet"><span className="odds-inline-title">1xBet</span>{shown.map(({label,odd})=><span className="odds-inline-value" key={odd.id}><small>{label}</small><b>{odd.odds.toFixed(2)}</b></span>)}<span className="odds-inline-count">{active.length} cotes</span></div>;
}

export function BookmakerMarkets({eventId,odds}:{eventId:string;odds:BookmakerOdd[]}) {
 const active=odds.filter(o=>o.eventId===eventId&&o.status==="active"&&Number.isFinite(o.odds)&&o.odds>1);
 const latestBySelection=new Map<string,BookmakerOdd>();
 for(const odd of active){
  const key=odd.marketId+"|"+odd.market+"|"+(odd.line??"")+"|"+odd.selectionId+"|"+odd.selection;
  const previous=latestBySelection.get(key);
  if(!previous||Date.parse(odd.updatedAt)>Date.parse(previous.updatedAt)) latestBySelection.set(key,odd);
 }
 const groups=new Map<string,BookmakerOdd[]>();
 for(const odd of latestBySelection.values()){
  const key=odd.marketId+"|"+odd.market+"|"+(odd.line??"");
  if(!groups.has(key)) groups.set(key,[]);
  groups.get(key)!.push(odd);
 }
 const markets=[...groups.entries()].sort((a,b)=>{
  const at=Math.max(...a[1].map(x=>Date.parse(x.updatedAt)));
  const bt=Math.max(...b[1].map(x=>Date.parse(x.updatedAt)));
  return bt-at;
 });
 if(!markets.length) return <div className="bookmaker-empty">Aucune cote 1xBet active reçue pour ce match lors de la dernière collecte.</div>;
 return <div className="bookmaker-markets">
  <div className="bookmaker-markets-top"><div><strong>1xBet</strong><small>Marchés et cotes disponibles</small></div><span>{latestBySelection.size} cotes</span></div>
  {markets.map(([key,rows])=><section className="bookmaker-market" key={key}>
   <div className="bookmaker-market-heading"><strong>{rows[0].market}{rows[0].line?" · "+rows[0].line:""}</strong><span>{rows.length} choix</span></div>
   <div className="bookmaker-outcomes">{rows.sort((a,b)=>a.selection.localeCompare(b.selection,"fr")).map(odd=><div className="bookmaker-outcome" key={odd.id}>
    <small>{odd.selection}</small><b>{odd.odds.toFixed(2)}</b><span>Prob. implicite {percent(1/odd.odds)}</span>
   </div>)}</div>
   <div className="bookmaker-market-updated">Mis à jour : {new Date(Math.max(...rows.map(x=>Date.parse(x.updatedAt)))).toLocaleString("fr-FR",{timeZone:"Africa/Porto-Novo"})}</div>
  </section>)}
  <p className="bookmaker-disclaimer">Cotes décimales indicatives provenant du flux public 1xBet. La probabilité implicite est brute et inclut la marge du bookmaker ; elle ne représente pas la probabilité estimée par MONEY. Aucun pari n’est placé depuis MONEY.</p>
 </div>;
}
export function MatchCard({item,bookmakerOdds=[]}:{item:Item;bookmakerOdds?:BookmakerOdd[]}) {
 const {event:e,prediction:p}=item, pick=bestAvailablePick(p);
 return <article className="match-card"><div className="card-top"><span className="tag">{sports[e.sport].icon} {e.competitionName}</span><FavoriteButton id={e.id}/></div>
 <Link href={"/matches/"+e.id} className="match-link"><div className="match-card-teams"><TeamLogo team={e.home} competition={e.competitionName} sport={e.sport} size={34}/><h3>{e.home} <span>·</span> {e.away}</h3><TeamLogo team={e.away} competition={e.competitionName} sport={e.sport} size={34}/></div><p className="date-line"><Icon name="clock"/> {formatDate(e)}</p>
 <div className="pick-line"><div><small>Meilleur pronostic · probabilité maximale</small><strong>{pick?.label??"Indisponible"}</strong></div><b>{pick?percent(pick.probability):"—"}</b></div><OddsInline eventId={e.id} odds={bookmakerOdds}/><Confidence prediction={p}/></Link></article>;
}
export function Empty({title,children}:{title:string;children:React.ReactNode}) { return <div className="empty"><Icon name="info"/><h3>{title}</h3><p>{children}</p></div>; }
export function SectionTitle({title,link,label="Tout voir"}:{title:string;link?:string;label?:string}) { return <div className="section-title"><h2>{title}</h2>{link&&<Link href={link}>{label} <Icon name="arrow"/></Link>}</div>; }
