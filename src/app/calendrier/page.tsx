import {Heading} from "@/components/money-ui";
import {CalendarExplorer} from "@/components/calendar-explorer";
import {upcoming,data} from "@/lib/money/data";
export const revalidate=300;
export const metadata={title:"Calendrier sportif",description:"Consultez le calendrier des rencontres de football, basketball, tennis et autres sports sur MONEY.",alternates:{canonical:"/calendrier"},openGraph:{type:"website",title:"Calendrier sportif",description:"Les prochaines rencontres de tous les sports disponibles.",url:"/calendrier"},twitter:{card:"summary",title:"Calendrier sportif",description:"Les prochaines rencontres de tous les sports disponibles."}};
export default function CalendarPage(){
 const items=upcoming(120);
 return <><Heading kicker="Tous les sports" title="Calendrier" description="Retrouvez les rencontres de tous les sports disponibles, filtrez par discipline et consultez les événements par jour, liste ou mois."/><CalendarExplorer items={items} bookmakerOdds={data.bookmakerOdds??[]} formula1Races={data.formula1Races??[]}/></>;
}