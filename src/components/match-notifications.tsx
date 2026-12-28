"use client";
import { useEffect } from "react";

const KEY="money-match-alerts-enabled";
const DELAY_KEY="money-reminder-minutes";
type ReminderEvent={id:string;home:string;away:string;competitionName:string;startsAt:string};

export function MatchReminderRunner(){
  useEffect(()=>{
    let checking=false;
    const check=async()=>{
      try {
        if(checking||localStorage.getItem(KEY)!=="true"||localStorage.getItem("money-push-enabled")==="true"||!("Notification" in window)||Notification.permission!=="granted") return;
        checking=true;
        const minutes=Math.min(30,Math.max(5,Number(localStorage.getItem(DELAY_KEY)||"10")));
        const response=await fetch("/api/reminders/upcoming",{cache:"no-store"});
        if(!response.ok) return;
        const payload=await response.json() as {events?:ReminderEvent[]};
        const now=Date.now();
        for(const event of payload.events??[]){
          const start=Date.parse(event.startsAt),delta=start-now;
          if(!Number.isFinite(start)||delta<0||delta>minutes*60_000) continue;
          const sentKey="money-alert-sent:"+event.id;
          if(localStorage.getItem(sentKey)) continue;
          const title="Match dans moins de "+minutes+" min";
          const options={body:event.home+" — "+event.away+" · "+event.competitionName,tag:event.id};
          const sent=()=>localStorage.setItem(sentKey,"true");
          if("serviceWorker" in navigator){
            navigator.serviceWorker.ready.then(reg=>reg.showNotification(title,options)).then(sent).catch(()=>{
              try{new Notification(title,options);sent();}catch{}
            });
          }else {new Notification(title,options);sent();}
        }
      } catch { /* Le stockage local ou le réseau peut être indisponible. */ }
      finally {checking=false;}
    };
    void check();
    const timer=window.setInterval(()=>void check(),60_000);
    return()=>window.clearInterval(timer);
  },[]);
  return null;
}
