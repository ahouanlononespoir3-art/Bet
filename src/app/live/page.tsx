import { LiveScores } from "@/components/live-scores";
import "./live.css";

export const dynamic = "force-dynamic";
export const metadata={title:"Scores en direct",description:"Suivez les scores et les rencontres sportives en direct sur MONEY.",alternates:{canonical:"/live"},openGraph:{type:"website",title:"Scores en direct",description:"Suivez les scores des rencontres en cours.",url:"/live"},twitter:{card:"summary",title:"Scores en direct",description:"Suivez les scores des rencontres en cours."}};

export default function LivePage() {
  return <>
    <div className="page-heading">
      <p className="eyebrow">Football · données de match</p>
      <h1>Scores en direct</h1>
      <p className="lead">Suivi du score, de la minute de jeu et du résultat à la mi-temps.</p>
    </div>
    <LiveScores />
  </>;
}
