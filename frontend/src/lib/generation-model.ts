import type { NimiAIConfigEffectiveSelection } from "@nimiplatform/sdk/ai";
import type { GenerationModel } from "../types";

export function generationModel(
  slotId: string,
  revision: string,
  route: NimiAIConfigEffectiveSelection,
  label?: string,
): GenerationModel {
  const resource = route.resource;
  const name = resource?.oneofKind === "local" ? resource.local.label
    : resource?.oneofKind === "cloud" ? resource.cloud.target.label || resource.cloud.target.target.modelId
    : resource?.oneofKind === "external" ? resource.external.target.displayName || resource.external.target.modelName : "";
  return {
    slotId, revision, name: name || label || slotId,
    ...(resource?.oneofKind === "local" && {
      localLoadoutRef: resource.local.loadoutRef,
      localLoadoutRevision: route.localLoadoutRevision,
    }),
  };
}

export function sameGenerationModel(a: Omit<GenerationModel, "name">, b: GenerationModel) {
  return a.slotId === b.slotId && a.revision === b.revision &&
    a.localLoadoutRef === b.localLoadoutRef && a.localLoadoutRevision === b.localLoadoutRevision;
}
