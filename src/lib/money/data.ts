import snapshot from "../../../data/snapshot.json";
import type { Snapshot, MoneyEvent, Prediction } from "./types";
import { analyze, learnedWeights, settle } from "./engine";
export const data = snapshot as unknown as Snapshot;
export function upcoming(days=14, now = new Date()): {event:MoneyEvent; prediction:Prediction}[] {
  const saved=new Map(data.forecasts.map(p=>[p.eventId,p]));
  return data.events.filter(e=>e.status==="scheduled" && Date.parse(e.startsAt)>now.getTime() &&
    Date.parse(e.startsAt)<now.getTime()+days*86400000)
    .sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt))
    .map(event=>({event,prediction:saved.get(event.id)??analyze(event,data.events,[],now,learnedWeights(data.events,data.forecasts,event.sport,now))}));
}
export function history() {
  const events=new Map(data.events.map(e=>[e.id,e]));
  return data.forecasts.flatMap(prediction=>{
    const event=events.get(prediction.eventId);
    if(!event) return [];
    return [{event,prediction, outcome:settle(event,prediction.picks[0])}];
  }).sort((a,b)=>Date.parse(b.event.startsAt)-Date.parse(a.event.startsAt));
}
