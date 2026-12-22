import {Heading} from "@/components/money-ui";
import {CalendarExplorer} from "@/components/calendar-explorer";
import {upcoming,data} from "@/lib/money/data";
export const revalidate=300;
export const metadata={title:"Calendrier sportif",description:"Consultez le calendrier des rencontres de football, basketball, tennis et autres sports sur MONEY.",alternates:{canonical:"/calendrier"},openGraph:{type:"website",title:"Calendrier sportif",description:"Les prochaines rencontres de tous les sports disponibles.",url:"/calendrier"},twitter:{card:"summary",title:"Calendrier sportif",description:"Les prochaines rencontres de tous les sports disponibles."}};
export default function CalendarPage(){
 const items=upcoming(120,new Date(),false);
 const eventIds=new Set(items.map(item=>item.event.id));
 const calendarOdds=(data.bookmakerOdds??[]).filter(odd=>eventIds.has(odd.eventId)&&odd.status==="active"&&Number.isFinite(odd.odds)&&odd.odds>1);
 return <><Heading kicker="Tous les sports" title="Calendrier" description="Retrouvez les rencontres de tous les sports disponibles, filtrez par discipline et consultez les événements par jour, liste ou mois."/><CalendarExplorer items={items} bookmakerOdds={calendarOdds} formula1Races={data.formula1Races??[]}/></>;
}