import registry from "../../../../../data/learned-models.json";

type ModelRecord = {
  status?: string;
  observations?: number;
  trainingObservations?: number;
  tuningObservations?: number;
  validationObservations?: number;
  validationBrier?: number;
  baselineBrier?: number;
  improvement?: number;
  architecture?: { type?: string; inputSize?: number; hiddenSize?: number; classes?: string[] };
};

export const dynamic = "force-dynamic";

export async function GET() {
  const models = (registry as { models?: Record<string, ModelRecord> }).models ?? {};
  const safeModels = Object.entries(models).map(([key, model]) => ({
    key,
    sport: key.endsWith(":result") ? key.slice(0, -7) : key,
    status: model.status ?? "unknown",
    observations: model.observations ?? 0,
    trainingObservations: model.trainingObservations ?? 0,
    tuningObservations: model.tuningObservations ?? 0,
    validationObservations: model.validationObservations ?? 0,
    validationBrier: Number.isFinite(model.validationBrier) ? model.validationBrier : null,
    baselineBrier: Number.isFinite(model.baselineBrier) ? model.baselineBrier : null,
    improvement: Number.isFinite(model.improvement) ? model.improvement : null,
    architecture: model.architecture ?? null,
  }));
  return Response.json({
    trainedAt: (registry as { trainedAt?: string | null }).trainedAt ?? null,
    summary: (registry as { summary?: Record<string, unknown> }).summary ?? {},
    models: safeModels,
  }, { headers: { "Cache-Control": "no-store" } });
}
