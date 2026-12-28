import { NeuralNetworkView } from "@/components/neural-network-view";
import learnedRegistry from "../../../data/learned-models.json";

export const metadata = {
  title: "IA neuronale | MONEY",
  description: "Visualisation 3D de l’architecture neuronale et état réel des modèles MONEY.",
};

type RegistryModel = {
  status?: string;
  validationBrier?: number;
  baselineBrier?: number;
  observations?: number;
  network?: unknown;
  architecture?: { inputSize?: number; hiddenSize?: number; classes?: string[] };
};

export default function IntelligencePage() {
  const registry = learnedRegistry as {
    trainedAt?: string | null;
    models?: Record<string, RegistryModel>;
  };
  const approvedModels = Object.entries(registry.models ?? {})
    .filter(([, model]) => model.status === "challenger-approved" && model.network)
    .map(([key, model]) => ({
      sport: key.replace(":result", ""),
      observations: model.observations ?? 0,
      validationBrier: model.validationBrier ?? 0,
      baselineBrier: model.baselineBrier ?? 0,
      inputSize: model.architecture?.inputSize ?? 14,
      hiddenSize: model.architecture?.hiddenSize ?? 8,
      outputSize: model.architecture?.classes?.length ?? 2,
    }));

  return <NeuralNetworkView approvedModels={approvedModels} trainedAt={registry.trainedAt ?? null} />;
}
