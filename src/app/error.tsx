"use client";
export default function ErrorPage({reset}:{error:Error;reset:()=>void}){return <div className="empty" role="alert"><h2>Une erreur est survenue</h2><p>Réessayez dans quelques instants.</p><button className="primary" onClick={reset}>Réessayer</button></div>;}
