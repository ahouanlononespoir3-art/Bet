import { NeuralNetworkView } from "@/components/neural-network-view";
import { data } from "@/lib/money/data";
import { analyze } from "@/lib/money/engine";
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

export default async function IntelligencePage({
  searchParams,
}: {
  searchParams: Promise<{ eventId?: string }>;
}) {
  const params = await searchParams;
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

  const event = params.eventId ? data.events.find(item => item.id === params.eventId) : undefined;
  const livePrediction = event ? analyze(event, data.events) : undefined;
  const activeMatchLabel = event ? event.home + " – " + event.away : null;

  return (
    <NeuralNetworkView
      approvedModels={approvedModels}
      trainedAt={registry.trainedAt ?? null}
      activeTrace={livePrediction?.neuralTrace ?? null}
      activeMatchLabel={activeMatchLabel}
    />
  );
}
