import Link from "next/link";
import { notFound } from "next/navigation";
import { sports, type Sport } from "@/lib/money/types";
import { data } from "@/lib/money/data";
import { Heading, Empty } from "@/components/money-ui";
export const revalidate=300;
export async function generateMetadata({params}:{params:Promise<{sport:string}>}) {
  const {sport}=await params;
  if(!(sport in sports)) return {};
  const name=sports[sport as Sport].name, title=name+" · Calendrier sportif";
  const description="Calendrier, compétitions et prochaines rencontres de "+name+" sur MONEY.";
  const path="/sports/"+sport;
  return {title,description,alternates:{canonical:path},openGraph:{type:"website",title,description,url:path},twitter:{card:"summary",title,description}};
}
export default async function SportPage({params}:{params:Promise<{sport:string}>}) {
  const key=(await params).sport;
  if(!(key in sports)) notFound();
  const s=sports[key as Sport], horizon=Date.now()+120*86400000, events=data.events.filter(e=>e.sport===key && e.status==="scheduled" && Date.parse(e.startsAt)>Date.now() && Date.parse(e.startsAt)<horizon);
  const leagues=[...new Map(events.map(e=>[e.competition,e.competitionName])).entries()];
  return <><Link href="/" className="back-link">← Accueil</Link><Heading kicker="Sport" title={s.icon+" "+s.name} description="Choisissez une compétition pour consulter ses prochaines rencontres sur quatre mois."/>
    <div className="sport-grid">{leagues.map(([id,name])=><Link key={id} href={"/sports/"+key+"/"+id} className="sport-tile"><span className="sport-icon">{s.icon}</span><span><strong>{name}</strong><small>{events.filter(e=>e.competition===id).length} rencontres</small></span></Link>)}</div>
    {!leagues.length&&<Empty title="Aucune compétition à venir">Aucune donnée récente n’a été reçue pour ce sport.</Empty>}</>;
}
