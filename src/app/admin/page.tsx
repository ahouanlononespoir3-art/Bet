import Link from "next/link";
import { data } from "@/lib/money/data";
import { Heading } from "@/components/money-ui";
import { LogoutButton } from "@/components/logout-button";
export const dynamic="force-dynamic";
export default function Admin(){return <><Heading kicker="Espace privé" title="Administration" description="État des collectes et paramètres du service."/>
  <div className="stack"><section className="panel"><h2>Collecte</h2><p>Dernière actualisation · {data.updatedAt||"Indisponible"}</p>
    {data.providers.map(p=><div className="source-row" key={p.id}><strong>{p.name}</strong><span className="pill">{p.state}</span><p>{p.detail}</p></div>)}
  </section><section className="panel"><h2>Gestion</h2><p>Les collectes sont planifiées dans GitHub Actions. Les secrets restent dans les variables d’environnement.</p><Link href="/sources" className="text-link">Sources publiques →</Link></section><LogoutButton/></div></>;
}
