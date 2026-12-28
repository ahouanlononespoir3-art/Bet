import { NeuralNetworkView } from "@/components/neural-network-view";
import learnedRegistry from "../../../data/learned-models.json";
import { sports, type Sport } from "@/lib/money/types";

export const metadata = { title: "IA neuronale | MONEY", description: "Visualisation 3D de l’architecture neuronale du moteur prédictif MONEY." };

type RegistryModel = {
  status?:string;
  observations?:number;
  validationBrier?:number;
  baselineBrier?:number;
  network?:unknown;
  architecture?:{inputSize?:number;hiddenSize?:number;classes?:string[]};
};
export default async function IntelligencePage({searchParams}:{searchParams:Promise<{eventId?:string}>}) {
  const {eventId}=await searchParams;
  const registry=learnedRegistry as {trainedAt?:string|null;models?:Record<string,RegistryModel>};
  const approvedModels=Object.entries(registry.models??{})
    .filter(([,model])=>model.status==="challenger-approved"&&model.network)
    .map(([key,model])=>{
      const sport=key.replace(":result","");
      return {
        sport,
        name:sports[sport as Sport]?.name??sport,
        observations:model.observations??0,
        validationBrier:model.validationBrier??0,
        baselineBrier:model.baselineBrier??0,
        inputSize:model.architecture?.inputSize??14,
        hiddenSize:model.architecture?.hiddenSize??8,
        outputSize:model.architecture?.classes?.length??2,
      };
    });
  return <NeuralNetworkView initialEventId={eventId??null} approvedModels={approvedModels} trainedAt={registry.trainedAt??null}/>;
}
