"use client";
import { useEffect } from "react";
import type { MoneyEvent } from "@/lib/money/types";
import { data } from "@/lib/money/data";
const KEY="money-match-alerts-enabled";
const DELAY_KEY="money-reminder-minutes";
export function MatchReminderRunner(){
  useEffect(()=>{
    const check=()=>{
      try {
        if(localStorage.getItem(KEY)!=="true"||!("Notification" in window)||Notification.permission!=="granted")return;
        const minutes=Math.min(30,Math.max(5,Number(localStorage.getItem(DELAY_KEY)||"10")));
        const now=Date.now();
        for(const event of data.events as MoneyEvent[]){
          if(event.status!=="scheduled")continue;
          const start=Date.parse(event.startsAt),delta=start-now;
          if(!Number.isFinite(start)||delta<0||delta>minutes*60_000)continue;
          const sentKey="money-alert-sent:"+event.id;
          if(localStorage.getItem(sentKey))continue;
          const title="Match dans moins de "+minutes+" min";
          const options={body:event.home+" — "+event.away+" · "+event.competitionName,tag:event.id};
          const sent=()=>localStorage.setItem(sentKey,"true");
          if("serviceWorker" in navigator){
            navigator.serviceWorker.ready.then(reg=>reg.showNotification(title,options)).then(sent).catch(()=>{try{new Notification(title,options);sent();}catch{}});
          }else {new Notification(title,options);sent();}
        }
      } catch { /* Le stockage local peut être indisponible en mode privé. */ }
    };
    check();const timer=window.setInterval(check,60_000);
    return()=>window.clearInterval(timer);
  },[]);
  return null;
}
