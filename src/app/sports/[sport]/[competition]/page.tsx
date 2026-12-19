import Link from "next/link";
import { notFound } from "next/navigation";
import { sports, type Sport } from "@/lib/money/types";
import { upcoming } from "@/lib/money/data";
import { Heading, Empty } from "@/components/money-ui";
import { EventList } from "@/components/event-list";
export const dynamic="force-dynamic";
export default async function Competition({params}:{params:Promise<{sport:string;competition:string}>}) {
  const {sport,competition}=await params;
  if(!(sport in sports)) notFound();
  const items=upcoming(120).filter(x=>x.event.sport===sport && x.event.competition===competition);
  return <><Link href={"/sports/"+sport} className="back-link">← {sports[sport as Sport].name}</Link><Heading kicker="Compétition" title={items[0]?.event.competitionName??competition} description="Calendrier des quatre prochains mois. Chaque rencontre dispose d’une estimation."/>
    {items.length?<EventList items={items}/>:<Empty title="Aucune rencontre à venir">La prochaine collecte pourra compléter cette compétition.</Empty>}</>;
}
