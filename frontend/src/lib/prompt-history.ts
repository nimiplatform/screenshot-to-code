import {
  Commit,
  AiCreateCommit,
  Variant,
  VariantHistoryMessage,
} from "../components/commits/types";
import {
  CodeGenerationParams,
  GenerationModel,
  PromptAsset,
  PromptAssetType,
  PromptContent,
  PromptHistoryMessage,
} from "../types";
import { sameGenerationModel } from "./generation-model";

export type GenerationRequest = CodeGenerationParams & {
  variantHistory: VariantHistoryMessage[];
};

type AssetsById = Record<string, PromptAsset>;
type GetAssetsById = () => AssetsById;
type UpsertPromptAssets = (assets: PromptAsset[]) => void;
type CreateId = () => string;

export function cloneVariantHistory(
  history: VariantHistoryMessage[]
): VariantHistoryMessage[] {
  return history.map((message) => ({
    ...message,
    imageAssetIds: [...message.imageAssetIds],
    videoAssetIds: [...message.videoAssetIds],
  }));
}

export function registerAssetIds(
  type: PromptAssetType,
  dataUrls: string[],
  getAssetsById: GetAssetsById,
  upsertPromptAssets: UpsertPromptAssets,
  createId: CreateId
): string[] {
  const existingByUrl = new Map<string, string>();
  Object.values(getAssetsById()).forEach((asset) => {
    if (asset.type === type) {
      existingByUrl.set(asset.dataUrl, asset.id);
    }
  });

  const newAssets: PromptAsset[] = [];
  const ids: string[] = [];

  for (const rawDataUrl of dataUrls) {
    const dataUrl = rawDataUrl.trim();
    if (!dataUrl) continue;

    let id = existingByUrl.get(dataUrl);
    if (!id) {
      id = createId();
      existingByUrl.set(dataUrl, id);
      newAssets.push({ id, type, dataUrl });
    }
    ids.push(id);
  }

  if (newAssets.length > 0) {
    upsertPromptAssets(newAssets);
  }

  return ids;
}

export function resolveAssetIdsToDataUrls(
  assetIds: string[],
  getAssetsById: GetAssetsById
): string[] {
  const assetsById = getAssetsById();
  return assetIds
    .map((assetId) => assetsById[assetId]?.dataUrl)
    .filter((value): value is string => Boolean(value));
}

export function toRequestHistory(
  history: VariantHistoryMessage[],
  getAssetsById: GetAssetsById
): PromptHistoryMessage[] {
  return history.map((message) => ({
    role: message.role,
    text: message.text,
    images: resolveAssetIdsToDataUrls(message.imageAssetIds, getAssetsById),
    videos: resolveAssetIdsToDataUrls(message.videoAssetIds, getAssetsById),
  }));
}

export function buildUserHistoryMessage(
  text: string,
  imageAssetIds: string[] = [],
  videoAssetIds: string[] = []
): VariantHistoryMessage {
  return {
    role: "user",
    text,
    imageAssetIds,
    videoAssetIds,
  };
}

export function buildAssistantHistoryMessage(
  code: string
): VariantHistoryMessage {
  return {
    role: "assistant",
    text: code,
    imageAssetIds: [],
    videoAssetIds: [],
  };
}

export function initialVariants(models: GenerationModel[], history: VariantHistoryMessage[]): Variant[] {
  return models.map(({ name, ...selection }) => ({
    code: "", model: name, selection, history: cloneVariantHistory(history),
  }));
}

export function retryTarget(commit: Commit, models: readonly GenerationModel[]) {
  const { selection } = commit.variants[commit.selectedVariantIndex];
  if (!selection) return { error: "This version has no saved model settings." };
  const model = models.find(item => item.slotId === selection.slotId);
  if (!model) return { error: "The original model is unavailable in Nimi." };
  if (!sameGenerationModel(selection, model)) return { error: "The original model settings have changed." };
  return { model };
}

export function buildCreateRetry(commit: AiCreateCommit, inputMode: GenerationRequest["inputMode"]): GenerationRequest {
  // A create version's first message holds the registered screenshot/recording IDs.
  const first = commit.variants[commit.selectedVariantIndex].history[0];
  return {
    generationType: "create",
    inputMode,
    prompt: commit.inputs,
    isAssetExtractionEnabled: commit.inputs.extractAssets ?? inputMode === "image",
    variantHistory: first ? cloneVariantHistory([first]) : [],
  };
}

export function buildUpdateGenerationRequest({
  inputMode,
  prompt,
  parentCommit,
  imageAssetIds,
  getAssetsById,
}: {
  inputMode: GenerationRequest["inputMode"];
  prompt: PromptContent;
  parentCommit: Commit;
  imageAssetIds: string[];
  getAssetsById: GetAssetsById;
}): GenerationRequest {
  const parentVariant =
    parentCommit.variants[parentCommit.selectedVariantIndex];
  if (!parentVariant) {
    throw new Error("The selected option from the previous version was not found");
  }

  const fullInstruction = prompt.fullText ?? prompt.text;
  const variantHistory = [
    ...cloneVariantHistory(parentVariant.history),
    buildUserHistoryMessage(fullInstruction, imageAssetIds),
  ];
  const shouldBootstrapFromFileState =
    parentVariant.history.length === 0 && parentVariant.code.trim().length > 0;
  const extractAssets = prompt.extractAssets ?? parentCommit.inputs?.extractAssets;

  return {
    generationType: "update",
    inputMode,
    isAssetExtractionEnabled: extractAssets,
    prompt: {
      ...prompt,
      extractAssets,
      images: [...prompt.images],
      videos: [...(prompt.videos ?? [])],
    },
    history: shouldBootstrapFromFileState
      ? []
      : toRequestHistory(variantHistory, getAssetsById),
    optionCodes: parentCommit.variants.map((variant) => variant.code || ""),
    variantHistory,
    fileState: parentVariant.code
      ? {
          path: "index.html",
          content: parentVariant.code,
        }
      : undefined,
  };
}
