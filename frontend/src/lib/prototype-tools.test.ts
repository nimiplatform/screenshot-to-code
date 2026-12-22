import type { NimiAppScope } from "@nimiplatform/app-shell";
import { collectNimiTextStream, createNimiLocalAppTextModel } from "@nimiplatform/sdk/ai";
import { generateCode } from "../generateCode";
import { EditorTheme, type FullGenerationSettings } from "../types";
import { Stack } from "./stacks";
import { PrototypeTools } from "./prototype-tools";
import { buildCreateRetry, buildUpdateGenerationRequest, buildUserHistoryMessage, initialVariants, retryTarget } from "./prompt-history";
import { captureProject, openSavedProject } from "./saved-project";
import { useProjectStore } from "../store/project-store";
import type { Commit } from "../components/commits/types";

const settings: FullGenerationSettings = {
  primary: { slotId: "main", revision: "1", name: "Code" },
  entryPoint: "editor",
  isTermOfServiceAccepted: false,
  editorTheme: EditorTheme.COBALT,
  recordRuns: false,
  isImageGenerationEnabled: true,
  generatedCodeConfig: Stack.HTML_CSS,
  selectedDesignSystemId: null,
  generationType: "create",
  inputMode: "text",
  prompt: { text: "Show a vase", images: [] },
};

jest.mock("@nimiplatform/app-shell", () => ({ getNimiShell: jest.fn() }));
jest.mock("@nimiplatform/sdk/types", () => ({ extractNimiErrorFields: () => ({}) }));
jest.mock("@nimiplatform/sdk/ai", () => ({ collectNimiTextStream: jest.fn(), createNimiLocalAppTextModel: jest.fn() }));

test("an uncertain image job stops the variant before it can submit a second model or image request", async () => {
  const submit = jest.fn().mockRejectedValue(new Error("Image submission timed out"));
  const scope = {
    signal: new AbortController().signal,
    client: {
      aiConfig: {
        get: async ({ slotId }: { slotId?: string } = {}) => {
          if (slotId === "image") {
            return { record: { slotId: "image", revision: "1" }, revision: "1", effectiveSelections: [{ capabilityContract: "image.generate", state: "ready",
              localLoadoutRevision: "9", resource: { oneofKind: "local", local: { loadoutRef: "art" } } }] };
          }
          if (slotId === "locate") {
            return { record: { slotId: "locate", revision: "1" }, revision: "1", effectiveSelections: [] };
          }
          return { record: { slotId: "main", revision: "1" }, revision: "1", effectiveSelections: [{ capabilityContract: "text.generate", state: "ready" }] };
        },
      },
      ai: { scenarioJobs: { submit } },
      storage: { assets: {} },
    },
  } as unknown as NimiAppScope;
  const streamText = jest.fn().mockResolvedValue([]);
  (createNimiLocalAppTextModel as jest.Mock).mockReturnValue({ streamText });
  const call = { id: "1", name: "generate_images", arguments: { prompts: ["An orange vase"] } };
  (collectNimiTextStream as jest.Mock).mockResolvedValue({
    finishReason: "tool-calls",
    toolCalls: [call],
    outputItems: [{ type: "tool-call", toolCall: call }],
  });
  const onVariantError = jest.fn();
  const onCancel = jest.fn();
  const onComplete = jest.fn();
  await generateCode(scope, new AbortController().signal, settings, { onVariantError, onCancel, onComplete });
  expect(createNimiLocalAppTextModel).toHaveBeenCalledWith(
    scope.client.ai,
    { selection: { slotId: "main", expectedRevision: "1" } },
  );
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit.mock.calls[0][0]).not.toHaveProperty("outputFormat");
  expect(submit.mock.calls[0][1]).toEqual({ selection: {
    slotId: "image", expectedRevision: "1", expectedLocalLoadoutRef: "art", expectedLocalLoadoutRevision: "9",
  } });
  expect(streamText).toHaveBeenCalledTimes(1);
  expect(onVariantError).toHaveBeenCalledWith(0, "Image submission timed out", false);
  expect(onCancel).toHaveBeenCalledWith("request_failed", expect.any(String));
  expect(onComplete).not.toHaveBeenCalled();
});

test("imported HTML exposes numbered embedded images and preview width choices to the configured model", async () => {
  const first = "data:image/png;base64,AA==";
  const second = "data:image/png;base64,AQ==";
  const source = `<main><img src="${first}"><img src="${second}"></main>`;
  const tools = new PrototypeTools(
    {} as NimiAppScope,
    new AbortController().signal,
    { ...settings, fileState: { path: "index.html", content: source } },
    new Map(),
  );
  const call = (name: string, args: Record<string, string | number>) => tools.execute({ id: "call", name, arguments: args });
  for (const name of ["list_document_images", "screenshot_preview"]) {
    const declaration = tools.definitions.find((tool) => tool.name === name);
    expect(declaration).toMatchObject({
      inputSchema: { type: "object", required: [name === "list_document_images" ? "start_index" : "viewport"] },
    });
  }
  const references = JSON.parse((await call("list_document_images", { start_index: 2 })) as string);
  expect(references).toHaveLength(1);
  expect(tools.resolveAssets(references[0])).toEqual(second);
  await expect(call("screenshot_preview", { viewport: "invalid" })).rejects.toThrow(/desktop, mobile or both/);
});

describe("optional editor comparisons", () => {
  function setup(revision = "2") {
    jest.clearAllMocks();
    const uploads = jest.fn().mockResolvedValue({ artifactId: "image", mimeType: "image/png" });
    const scope = {
      signal: new AbortController().signal,
      client: {
        aiConfig: {
          get: jest.fn(async ({ slotId }: { slotId: string }) => ({
            revision: slotId === "compare" ? revision : "1",
            effectiveSelections: [{ capabilityContract: slotId === "locate" ? "vision.locate" : "text.generate", state: "ready" }],
          })),
        },
        ai: { artifacts: { uploadStream: uploads } },
        storage: { assets: {} },
      },
    } as unknown as NimiAppScope;
    (createNimiLocalAppTextModel as jest.Mock).mockImplementation((_ai, { selection }) => ({
      streamText: async function* () { yield { type: "text-delta", text: selection.slotId }; },
    }));
    (collectNimiTextStream as jest.Mock).mockImplementation(async (events) => {
      for await (const event of events) return { finishReason: "stop", text: "<main>" + event.text + "</main>" };
      throw new Error("No output");
    });
    const ui = {
      onVariantCount: jest.fn(), onSetCode: jest.fn(), onComplete: jest.fn(),
      onVariantError: jest.fn(), onCancel: jest.fn(),
    };
    return { scope, uploads, ui };
  }

  const comparison = { slotId: "compare", revision: "2", name: "Comparison" };

  test("a changed local comparison blocks the retry before upload, even if the slot revision is unchanged", async () => {
    const { scope, ui, uploads } = setup();
    const primary = { ...comparison, localLoadoutRef: "studio", localLoadoutRevision: "1" };
    (scope.client.aiConfig.get as jest.Mock).mockResolvedValueOnce({
      revision: "2", effectiveSelections: [{
        capabilityContract: "text.generate", state: "ready", localLoadoutRevision: "2",
        resource: { oneofKind: "local", local: { loadoutRef: "studio" } },
      }],
    });
    await generateCode(scope, scope.signal, {
      ...settings, primary, inputMode: "image", prompt: { text: "", images: ["data:image/png;base64,AQ=="] },
    }, ui);
    expect(uploads).not.toHaveBeenCalled();
    expect(createNimiLocalAppTextModel).not.toHaveBeenCalled();
    expect(ui.onCancel).toHaveBeenCalledWith("request_failed", expect.stringMatching(/changed/));
  });

  test("retrying a saved failed comparison sends one request to that model, even with identical labels", async () => {
    const { scope, ui } = setup();
    const store = useProjectStore.getState();
    const choices = [settings.primary, { ...comparison, name: "Code" }];
    const variants = initialVariants(choices, [buildUserHistoryMessage("first")]);
    variants[0].status = "complete";
    variants[0].code = "<main/>";
    variants[1].status = "error";
    variants[1].history = [buildUserHistoryMessage("second")];
    const commit = {
      type: "ai_create" as const, hash: "first", parentHash: null, dateCreated: new Date(),
      isCommitted: false, selectedVariantIndex: 1,
      inputs: { text: "Create", images: [], extractAssets: false },
      variants,
    };
    store.resetCommits();
    store.addCommit(commit);
    store.setHead(commit.hash);
    const saved = captureProject("Two options");
    store.resetCommits();
    openSavedProject(saved);
    const restored = useProjectStore.getState().commits[commit.hash];
    if (restored.type !== "ai_create") throw new Error("Expected a saved create");
    const retry = buildCreateRetry(restored, "text");
    const primary = retryTarget(restored, choices).model;
    if (!primary) throw new Error("Expected the selected comparison model");
    await generateCode(scope, scope.signal, { ...settings, ...retry, primary }, ui);
    expect(createNimiLocalAppTextModel).toHaveBeenCalledTimes(1);
    expect(createNimiLocalAppTextModel).toHaveBeenCalledWith(scope.client.ai, {
      selection: { slotId: "compare", expectedRevision: "2" },
    });
    expect(ui.onSetCode).toHaveBeenCalledWith("<main>compare</main>", 0);
    expect(retry.variantHistory).toEqual(commit.variants[1].history);
    expect(restored.variants[0].code).toBe("<main/>");
    expect(retryTarget(restored, [settings.primary]).error).toMatch(/unavailable/);
    expect(retryTarget(restored, [{ ...comparison, revision: "3" }]).error).toMatch(/changed/);
    const retriedEdit = { ...restored, type: "ai_edit" as const, selectedVariantIndex: 0, variants: initialVariants([primary], retry.variantHistory) };
    expect(retryTarget(retriedEdit, choices).model).toEqual(choices[1]);
    expect(retryTarget({ ...restored, selectedVariantIndex: 0 }, choices).model).toEqual(choices[0]);
    expect(retryTarget({ ...retriedEdit, variants: [{ code: "", model: "Code", history: [] }] }, choices).error).toMatch(/no saved/);
  });

  test.each([false, true])("edits and retries keep screenshot extraction set to %s", async (extractAssets) => {
    const { scope, ui } = setup();
    const image = "data:image/png;base64,AQ==";
    const parentCommit: Commit = {
      type: "ai_create", hash: "first", parentHash: null, dateCreated: new Date(),
      isCommitted: true, selectedVariantIndex: 0,
      inputs: { text: "Create", images: [image], extractAssets },
      variants: [{ code: "<main/>", history: [buildUserHistoryMessage("Create", ["ref"])] }],
    };
    const params = {
      inputMode: "image" as const, parentCommit, imageAssetIds: [],
      getAssetsById: () => ({ ref: { id: "ref", type: "image" as const, dataUrl: image } }),
    };
    const edit = buildUpdateGenerationRequest({ ...params, prompt: { text: "Edit", images: [] } });
    const retry = buildUpdateGenerationRequest({ ...params, prompt: edit.prompt });
    const next = buildUpdateGenerationRequest({
      ...params,
      parentCommit: { ...parentCommit, type: "ai_edit", inputs: edit.prompt },
      prompt: { text: "Edit again", images: [] },
    });
    const streamText = jest.fn().mockResolvedValue([{ type: "text-delta", text: "ok" }]);
    (createNimiLocalAppTextModel as jest.Mock).mockReturnValue({ streamText });
    for (const request of [edit, retry, next]) {
      await generateCode(scope, scope.signal, { ...settings, ...request }, ui);
      const names = streamText.mock.calls.at(-1)?.[0].tools.map(({ name }: { name: string }) => name);
      expect(names).toContain("save_assets");
      expect(names.includes("extract_assets")).toBe(extractAssets);
      expect(request.prompt.extractAssets).toBe(extractAssets);
    }
    expect((scope.client.aiConfig.get as jest.Mock).mock.calls.filter(([query]) => query.slotId === "locate"))
      .toHaveLength(extractAssets ? 3 : 0);
    expect(ui.onComplete).toHaveBeenCalledTimes(3);
  });

  test("one shared screenshot produces two independent versions when selected", async () => {
    const { scope, uploads, ui } = setup();
    await generateCode(scope, scope.signal, {
      ...settings, comparison, inputMode: "image", prompt: { text: "", images: ["data:image/png;base64,AQ=="] },
    }, ui);
    expect(uploads).toHaveBeenCalledTimes(1);
    expect(ui.onVariantCount).toHaveBeenCalledWith(2);
    expect(ui.onSetCode).toHaveBeenCalledWith("<main>main</main>", 0);
    expect(ui.onSetCode).toHaveBeenCalledWith("<main>compare</main>", 1);
    expect(ui.onComplete).toHaveBeenCalledTimes(1);
  });

  test("a changed primary model stops before uploading references or running either version", async () => {
    const { scope, uploads, ui } = setup();
    const request = {
      ...settings,
      primary: { slotId: "main", revision: "8", name: "Earlier model" },
      comparison,
      inputMode: "image" as const,
      prompt: { text: "", images: ["data:image/png;base64,AQ=="] },
    };
    await generateCode(scope, scope.signal, request, ui);
    expect(uploads).not.toHaveBeenCalled();
    expect(createNimiLocalAppTextModel).not.toHaveBeenCalled();
    expect(ui.onCancel).toHaveBeenCalledWith("request_failed", expect.stringMatching(/changed/));
  });

  test("an outdated comparison never runs and cannot discard the first result", async () => {
    const { scope, ui } = setup("3");
    await generateCode(scope, scope.signal, { ...settings, comparison }, ui);
    expect(createNimiLocalAppTextModel).toHaveBeenCalledTimes(1);
    expect(ui.onVariantError).toHaveBeenCalledWith(1, expect.stringMatching(/changed/), false);
    expect(ui.onSetCode).toHaveBeenCalledWith("<main>main</main>", 0);
    expect(ui.onComplete).toHaveBeenCalledTimes(1);
    expect(ui.onCancel).not.toHaveBeenCalled();
  });

  test("an individual edit only sends a single request", async () => {
    const { scope, ui } = setup();
    await generateCode(scope, scope.signal, { ...settings, generationType: "update", comparison }, ui);
    expect(createNimiLocalAppTextModel).toHaveBeenCalledTimes(1);
    expect(ui.onVariantCount).toHaveBeenCalledWith(1);
  });
});
