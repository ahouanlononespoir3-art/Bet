import { LiveScores } from "@/components/live-scores";
import "./live.css";

export const dynamic = "force-dynamic";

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
