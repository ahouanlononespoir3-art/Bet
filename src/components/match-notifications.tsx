"use client";
import { useEffect, useState } from "react";
import type { MoneyEvent } from "@/lib/money/types";
import { data } from "@/lib/money/data";
const KEY="money-match-alerts-enabled";
export function MatchReminderRunner(){
  useEffect(()=>{
    const check=()=>{
      if(localStorage.getItem(KEY)!=="true"||!("Notification" in window)||Notification.permission!=="granted")return;
      const now=Date.now();
      for(const event of data.events as MoneyEvent[]){
        if(event.status!=="scheduled")continue;
        const start=Date.parse(event.startsAt),delta=start-now;
        if(delta<0||delta>10*60*1000)continue;
        const sentKey="money-alert-sent:"+event.id;
        if(localStorage.getItem(sentKey))continue;
        const title="Match dans moins de 10 minutes";
        const options={body:event.home+" — "+event.away+" · "+event.competitionName,tag:event.id};
        if("serviceWorker" in navigator){
          navigator.serviceWorker.ready.then(reg=>reg.showNotification(title,options)).catch(()=>new Notification(title,options));
        }else new Notification(title,options);
        localStorage.setItem(sentKey,"true");
      }
    };
    check();const timer=window.setInterval(check,60_000);
    return()=>window.clearInterval(timer);
  },[]);
  return null;
}
export function NotificationSettings(){
  const [enabled,setEnabled]=useState(false),[permission,setPermission]=useState<NotificationPermission|"unsupported">("default");
  useEffect(()=>{
    setEnabled(localStorage.getItem(KEY)==="true");
    setPermission("Notification" in window?Notification.permission:"unsupported");
  },[]);
  async function toggle(){
    if(enabled){localStorage.setItem(KEY,"false");setEnabled(false);return;}
    if(!("Notification" in window)){setPermission("unsupported");return;}
    const result=Notification.permission==="granted"? "granted":await Notification.requestPermission();
    setPermission(result);
    if(result==="granted"){localStorage.setItem(KEY,"true");setEnabled(true);}
  }
  return <section className="panel">
    <div className="market-row"><h2>Rappels de matchs</h2><span className="pill">{enabled?"Activés":"Désactivés"}</span></div>
    <p style={{margin:"8px 0 14px"}}>Recevez une notification navigateur lorsqu’un match répertorié commence dans les 10 prochaines minutes. Les rappels fonctionnent lorsque MONEY reste ouvert dans un onglet ou une application active.</p>
    <button className="hero-button" type="button" onClick={toggle}>{enabled?"Désactiver les rappels":"Autoriser les notifications"}</button>
    {permission==="denied"&&<p className="muted" style={{marginTop:10}}>Les notifications sont bloquées dans les réglages du navigateur. Autorisez-les pour ce site puis réessayez.</p>}
    {permission==="unsupported"&&<p className="muted" style={{marginTop:10}}>Ce navigateur ne prend pas en charge les notifications.</p>}
    <p className="muted" style={{marginTop:10,fontSize:12}}>Il s’agit de rappels locaux, pas de notifications push envoyées lorsque le navigateur est fermé.</p>
  </section>;
}
