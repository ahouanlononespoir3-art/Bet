import { NeuralNetworkView } from "@/components/neural-network-view";\nimport learnedRegistry from "../../../data/learned-models.json";

export const metadata = { title: "IA neuronale | MONEY", description: "Visualisation 3D de l’architecture neuronale du moteur prédictif MONEY." };

export default function IntelligencePage() {
  return <NeuralNetworkView />;
}
