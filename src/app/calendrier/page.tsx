import {Heading} from "@/components/money-ui";
import {CalendarExplorer} from "@/components/calendar-explorer";
import {upcoming} from "@/lib/money/data";
export const dynamic="force-dynamic";
export default function CalendarPage(){
 const items=upcoming(120);
 return <><Heading kicker="Tous les sports" title="Calendrier" description="Retrouvez les rencontres de tous les sports disponibles, filtrez par discipline et consultez les événements par jour, liste ou mois."/><CalendarExplorer items={items}/></>;
}