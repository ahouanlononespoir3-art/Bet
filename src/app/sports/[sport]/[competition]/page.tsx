import Link from "next/link";
import { notFound } from "next/navigation";
import { sports, type Sport } from "@/lib/money/types";
import { upcoming,data } from "@/lib/money/data";
import { Heading, Empty } from "@/components/money-ui";
import { EventList } from "@/components/event-list";
export const revalidate=300;
export async function generateMetadata({params}:{params:Promise<{sport:string;competition:string}>}) {
  const {sport,competition}=await params;
  if(!(sport in sports)) return {};
  const event=upcoming(120).find(x=>x.event.sport===sport&&x.event.competition===competition)?.event;
  const name=event?.competitionName??competition, title=name+" · Calendrier et pronostics";
  const description="Calendrier et analyses des prochaines rencontres de "+name+" sur MONEY.";
  const path="/sports/"+sport+"/"+encodeURIComponent(competition);
  return {title,description,alternates:{canonical:path},openGraph:{type:"website",title,description,url:path},twitter:{card:"summary",title,description}};
}
export default async function Competition({params}:{params:Promise<{sport:string;competition:string}>}) {
  const {sport,competition}=await params;
  if(!(sport in sports)) notFound();
  const items=upcoming(120).filter(x=>x.event.sport===sport && x.event.competition===competition);
  return <><Link href={"/sports/"+sport} className="back-link">← {sports[sport as Sport].name}</Link><Heading kicker="Compétition" title={items[0]?.event.competitionName??competition} description="Calendrier des quatre prochains mois. Chaque rencontre dispose d’une estimation."/>
    {items.length?<EventList items={items} bookmakerOdds={data.bookmakerOdds??[]}/>:<Empty title="Aucune rencontre à venir">La prochaine collecte pourra compléter cette compétition.</Empty>}</>;
}
