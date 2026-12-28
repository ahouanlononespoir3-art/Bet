import { NeuralNetworkView } from "@/components/neural-network-view";

export const metadata = { title: "IA neuronale | MONEY", description: "Visualisation 3D de l’architecture neuronale du moteur prédictif MONEY." };

export default async function IntelligencePage({searchParams}:{searchParams:Promise<{eventId?:string}>}) {
  const {eventId}=await searchParams;
  return <NeuralNetworkView initialEventId={eventId??null}/>;
}
