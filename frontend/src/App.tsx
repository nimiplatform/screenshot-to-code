import { useCallback, useEffect, useRef, useState } from "react";
import { generateCode } from "./generateCode";
import { AppState, AppTheme, type GenerationModel } from "./types";
import { generationModel, sameGenerationModel } from "./lib/generation-model";
import { NEW_DESIGN_SYSTEM_CONTENT } from "./lib/design-systems";
import { BUILT_IN_EXAMPLE } from "./lib/example-project";
import {
  isNimiConnectionRequiredResult,
  requireNimiRuntime,
  type NimiAppScope,
} from '@nimiplatform/app-shell';
import { useNimiShell } from './lib/nimi-shell-context';
import { useEditorPreferences } from './hooks/useEditorPreferences';

import toast from "react-hot-toast";
import { nanoid } from "nanoid";
import { Stack } from "./lib/stacks";

import useBrowserTabIndicator from "./hooks/useBrowserTabIndicator";
import { LuChevronLeft } from "react-icons/lu";
import {
  buildAssistantHistoryMessage,
  buildCreateRetry,
  buildUpdateGenerationRequest,
  buildUserHistoryMessage,
  initialVariants,
  retryTarget,
  GenerationRequest,
  registerAssetIds,
} from "./lib/prompt-history";
// import TipLink from "./components/messages/TipLink";
import { useAppStore } from "./store/app-store";
import { findPreviousWorkingCommit, useProjectStore } from "./store/project-store";
import { useDesignSystems } from "./hooks/useDesignSystems";
import {
  buildSelectedElementInstruction,
} from "./components/select-and-edit/utils";
import { useEscapeToExitSelectMode } from "./components/select-and-edit/useEscapeToExitSelectMode";
import Sidebar from "./components/sidebar/Sidebar";
import IconStrip from "./components/sidebar/IconStrip";
import { SavedProjects } from './components/SavedProjects';
import HistoryDisplay from "./components/history/HistoryDisplay";
import PreviewPane from "./components/preview/PreviewPane";
import UnifiedInputPane from "./components/unified-input/UnifiedInputPane";
import { editorText } from './lib/editor-language';
import { GenerationAccess } from './hooks/useGenerationAccess';
import SettingsTab from "./components/settings/SettingsTab";
import DesignSystemsModal from "./components/settings/DesignSystemsModal";
import { AiEditCommit } from "./components/commits/types";
import { createCommit } from "./components/commits/utils";

function App({ scope }: { scope: NimiAppScope | null }) {
  const {
    // Inputs
    inputMode,
    setInputMode,
    setReferenceImages,
    setInitialPrompt,
    upsertPromptAssets,
    resetPromptAssets,

    head,
    commits,
    addCommit,
    interruptGeneration,
    rollbackInterruptedGeneration,
    setHead,
    appendCommitCode,
    setCommitCode,
    resetCommits,
    resetHead,
    updateSelectedVariantIndex,
    updateVariantStatus,
    setVariantModels,
    appendVariantHistoryMessage,
    startAgentEvent,
    appendAgentEventContent,
    finishAgentEvent,

    // Outputs
    appendExecutionConsole,
    resetExecutionConsoles,
  } = useProjectStore();

  const {
    disableInSelectAndEditMode,
    setUpdateInstruction,
    updateImages,
    setUpdateImages,
    appState,
    setAppState,
    selectedElement,
    setSelectedElement,
  } = useAppStore();

  const { models, shell } = useNimiShell();
  const { settings, setSettings, appTheme, setAppTheme } = useEditorPreferences(scope);

  const generation = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!scope) return;
    const interrupted = () => {
      setCompareChoice(null);
      generation.current?.abort();
    };
    scope.signal.addEventListener('abort', interrupted, { once:true });
    return () => scope.signal.removeEventListener('abort', interrupted);
  }, [scope]);
  useEffect(() => () => { generation.current?.abort(); generation.current = null; }, []);
  const lastThinkingEventIdRef = useRef<Record<number, string>>({});
  const lastAssistantEventIdRef = useRef<Record<number, string>>({});
  const lastToolEventIdRef = useRef<Record<number, string>>({});

  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const primary = models?.find(model => model.slotId === 'main');
  const comparison = models?.find(model => model.slotId === 'compare');
  const [compareChoice, setCompareChoice] = useState<GenerationModel | null>(null);
  const compareSelected = Boolean(compareChoice && comparison && sameGenerationModel(compareChoice, comparison));
  const current = head ? commits[head] : undefined;
  const retry = scope && models && current ? retryTarget(current, models) : undefined;
  const generationEnabled = !isSettingsOpen && appState !== AppState.CODING;
  const [mobilePane, setMobilePane] = useState<"preview" | "chat">("preview");
  const [isDesignSystemsModalOpen, setIsDesignSystemsModalOpen] =
    useState(false);
  const [designSystemsModalInitialId, setDesignSystemsModalInitialId] =
    useState<string | null>(null);
  const {
    designSystems,
    isLoading: areDesignSystemsLoading,
    createDesignSystem,
    updateDesignSystem,
    deleteDesignSystem,
  } = useDesignSystems(scope);

  const setSelectedDesignSystemId = useCallback(
    (id: string | null) => {
      setSettings((prev) => ({ ...prev, selectedDesignSystemId: id }));
    },
    [setSettings]
  );

  const openDesignSystemsManager = useCallback(async (focusedId?: string | null) => {
    if (!scope || scope.signal.aborted) {
      const gate = await requireNimiRuntime({
        feature: editorText('Shared design systems', '共享设计系统'),
        action: 'storage',
      });
      if (!gate.ok) return;
    }
    setDesignSystemsModalInitialId(focusedId ?? null);
    setIsDesignSystemsModalOpen(true);
  }, [scope]);

  const handleAddNewDesignSystem = useCallback(async () => {
    if (!scope || scope.signal.aborted) {
      const gate = await requireNimiRuntime({
        feature: editorText('Shared design systems', '共享设计系统'),
        action: 'storage',
      });
      if (!gate.ok) return;
    }
    try {
      const isFirst = designSystems.length === 0;
      const created = await createDesignSystem({
        name: `Design system ${designSystems.length + 1}`,
        content: NEW_DESIGN_SYSTEM_CONTENT,
      });
      if (isFirst) {
        setSelectedDesignSystemId(created.id);
      }
      void openDesignSystemsManager(created.id);
    } catch (error) {
      console.error("Failed to create design system", error);
      toast.error("Could not create design system.");
    }
  }, [
    createDesignSystem,
    designSystems.length,
    openDesignSystemsManager,
    scope,
    setSelectedDesignSystemId,
  ]);
  // Indicate coding state using the browser tab's favicon and title
  useBrowserTabIndicator(appState === AppState.CODING);

  useEscapeToExitSelectMode();

  useEffect(() => {
    if (
      settings.selectedDesignSystemId &&
      !areDesignSystemsLoading &&
      !designSystems.some(
        (designSystem) => designSystem.id === settings.selectedDesignSystemId
      )
    ) {
      setSettings((prev) => ({
        ...prev,
        selectedDesignSystemId: null,
      }));
    }
  }, [
    areDesignSystemsLoading,
    designSystems,
    settings.selectedDesignSystemId,
    setSettings,
  ]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const isDark =
        appTheme === AppTheme.DARK ||
        (appTheme === AppTheme.SYSTEM && mediaQuery.matches);
      document.documentElement.classList.toggle("dark", isDark);
      document.documentElement.dataset.theme = isDark ? "dark" : "light";
      document.documentElement.dataset.nimiScheme = isDark ? "dark" : "light";
    };

    applyTheme();

    if (appTheme !== AppTheme.SYSTEM) {
      return;
    }

    const onChange = () => applyTheme();
    mediaQuery.addEventListener("change", onChange);

    return () => {
      mediaQuery.removeEventListener("change", onChange);
    };
  }, [appTheme]);

  const getAssetsById = () => useProjectStore.getState().assetsById;

  // Functions
  const reset = () => {
    cancelCodeGeneration();
    setCompareChoice(null);
    setAppState(AppState.INITIAL);
    setUpdateInstruction("");
    setUpdateImages([]);
    disableInSelectAndEditMode();
    resetExecutionConsoles();

    resetCommits();
    resetHead();
    resetPromptAssets();

    // Inputs
    setInputMode("image");
    setInitialPrompt("");
    setReferenceImages([]);
  };

  async function requireGenerationReady(
    feature: string,
    slotId: 'main' | 'compare' = 'main',
  ): Promise<{ scope: NimiAppScope; model: GenerationModel } | null> {
    if (!generationEnabled) return null;
    const gate = await requireNimiRuntime({ feature, action: 'ai', slotId });
    if (!gate.ok) {
      if (!isNimiConnectionRequiredResult(gate) || !gate.prompted) {
        toast.error(
          editorText(
            'Connect to your PC and choose a code model in Nimi Center to generate. Your current draft has not been sent.',
            '请在 Nimi Center 连接你的电脑并选择代码生成模型。当前内容已保留。',
          ),
        );
      }
      return null;
    }
    const activeScope = gate.scope;
    const cached = models?.find((item) => item.slotId === slotId);
    if (cached) {
      return { scope: activeScope, model: cached };
    }
    const snapshot = await activeScope.client.aiConfig.get({ slotId }).catch(() => null);
    if (activeScope.signal.aborted) return null;
    const route = snapshot?.effectiveSelections.find(
      (item) => item.capabilityContract === 'text.generate',
    );
    if (snapshot && route?.state === 'ready') {
      const fallbackLabel = slotId === 'compare'
        ? editorText('Comparison model', '代码对比')
        : editorText('Code Generation', '代码生成');
      return {
        scope: activeScope,
        model: generationModel(slotId, snapshot.revision, route, fallbackLabel),
      };
    }
    shell?.openCenter({ section: 'models', slotId, prompt: { feature, action: 'ai', slotId } });
    return null;
  }

  const regenerate = async () => {
    if (!current) return;
    if (!scope || scope.signal.aborted) {
      await requireNimiRuntime({
        feature: editorText('Retry generation', '重新生成'),
        action: 'ai',
        slotId: 'main',
      });
      return;
    }
    if (!retry?.model) return;
    if (current.type === "ai_edit") regenerateUpdate(scope, current, retry.model);
    if (current.type === "ai_create") doGenerateCode(scope, buildCreateRetry(current, inputMode), retry.model);
  };

  // Used when the user cancels the code generation
  const cancelCodeGeneration = () => {
    generation.current?.abort();
  };

  function doGenerateCode(
    activeScope: NimiAppScope,
    params: GenerationRequest,
    model: GenerationModel | undefined,
    generationParentHash: string | null = head
  ) {
    if (!activeScope || activeScope.signal.aborted) { shell?.openCenter({ section: 'account' }); return; }
    if (!model) { shell?.openCenter({ section: 'models', slotId: 'main' }); return; }
    if (generation.current && !generation.current.signal.aborted) return;
    const previousHead = useProjectStore.getState().head;
    const controller = new AbortController();
    generation.current = controller;
    resetExecutionConsoles();

    // Set the app state to coding during generation
    setAppState(AppState.CODING);

    const { variantHistory, ...requestParams } = params;

    const selectedDesignSystem = designSystems.find(
      (designSystem) => designSystem.id === settings.selectedDesignSystemId
    );

    // Merge settings with params
    const updatedParams = {
      ...settings,
      ...requestParams,
      primary: model,
      entryPoint: 'editor' as const,
      designSystem: selectedDesignSystem?.content ?? null,
      ...(requestParams.generationType === 'create' && appState === AppState.INITIAL && comparison && compareSelected
        ? { comparison } : {}),

    };

    const baseCommitObject = {
      variants: initialVariants(updatedParams.comparison ? [model, updatedParams.comparison] : [model], variantHistory),
    };

    const commitInputObject =
      requestParams.generationType === "create"
        ? {
            ...baseCommitObject,
            type: "ai_create" as const,
            parentHash: null,
            inputs: requestParams.prompt,
          }
        : {
            ...baseCommitObject,
            type: "ai_edit" as const,
            parentHash: generationParentHash,
            inputs: requestParams.prompt,
          };

    // Create a new commit and set it as the head
    const commit = createCommit(commitInputObject);
    addCommit(commit);
    setHead(commit.hash);

    lastThinkingEventIdRef.current = {};
    lastAssistantEventIdRef.current = {};
    lastToolEventIdRef.current = {};

    const finishThinkingEvent = (variantIndex: number, status: "complete" | "error") => {
      const eventId = lastThinkingEventIdRef.current[variantIndex];
      if (!eventId) return;
      finishAgentEvent(commit.hash, variantIndex, eventId, {
        status,
        endedAt: Date.now(),
      });
      delete lastThinkingEventIdRef.current[variantIndex];
    };

    const finishAssistantEvent = (variantIndex: number, status: "complete" | "error") => {
      const eventId = lastAssistantEventIdRef.current[variantIndex];
      if (!eventId) return;
      finishAgentEvent(commit.hash, variantIndex, eventId, {
        status,
        endedAt: Date.now(),
      });
      delete lastAssistantEventIdRef.current[variantIndex];
    };

    const finishToolEvent = (variantIndex: number, status: "complete" | "error") => {
      const eventId = lastToolEventIdRef.current[variantIndex];
      if (!eventId) return;
      finishAgentEvent(commit.hash, variantIndex, eventId, {
        status,
        endedAt: Date.now(),
      });
      delete lastToolEventIdRef.current[variantIndex];
    };

    const finishInFlightEvents = (status: "complete" | "error") => {
      Object.keys(lastThinkingEventIdRef.current).forEach((key) => {
        finishThinkingEvent(Number(key), status);
      });
      Object.keys(lastAssistantEventIdRef.current).forEach((key) => {
        finishAssistantEvent(Number(key), status);
      });
      Object.keys(lastToolEventIdRef.current).forEach((key) => {
        finishToolEvent(Number(key), status);
      });
    };

    const finishInterruptedRequest = (status: "error" | "cancelled", message: string) => {
      if (generation.current !== controller) return;
      generation.current = null;
      interruptGeneration(commit.hash, status, message);
      const storeState = useProjectStore.getState();
      const latest = storeState.commits[commit.hash];
      if (!latest) return;
      if (!latest.variants.some((v) => v.status === "complete")) {
        const fallbackHash = findPreviousWorkingCommit(
          storeState.commits,
          commit.hash,
          previousHead
        );
        if (fallbackHash) {
          // Keep the failed attempt in History while preserving the previous working version and draft.
          rollbackInterruptedGeneration(commit.hash, fallbackHash);
          if (status === "error") {
            toast.error(latest.variants.find((v) => v.errorMessage)?.errorMessage ?? message);
          } else {
            toast(message);
          }
        }
      }
      setAppState(AppState.CODE_READY);
    };

    controller.signal.addEventListener("abort", () => {
      const disconnected = activeScope.signal.aborted;
      finishInterruptedRequest(disconnected ? "error" : "cancelled", disconnected
        ? "Connection ended. Reconnect and choose Retry to send this request again."
        : "Generation cancelled. Your input is available to retry.");
    }, { once: true });

    void generateCode(activeScope, controller.signal, updatedParams, {
      onJournalError: message => toast.error(`Run history not saved: ${message}`),
      onChange: (token, variantIndex) => {
        appendCommitCode(commit.hash, variantIndex, token);
      },
      onSetCode: (code, variantIndex) => {
        setCommitCode(commit.hash, variantIndex, code);
      },
      onStatusUpdate: (line, variantIndex) =>
        appendExecutionConsole(variantIndex, line),
      onVariantComplete: (variantIndex) => {
        console.log(`Variant ${variantIndex} complete event received`);
        updateVariantStatus(commit.hash, variantIndex, "complete");
        const currentCode =
          useProjectStore.getState().commits[commit.hash]?.variants[variantIndex]
            ?.code || "";
        if (currentCode.trim().length > 0) {
          appendVariantHistoryMessage(
            commit.hash,
            variantIndex,
            buildAssistantHistoryMessage(currentCode)
          );
        }
        finishThinkingEvent(variantIndex, "complete");
        finishAssistantEvent(variantIndex, "complete");
        finishToolEvent(variantIndex, "complete");
        if (commit.type === "ai_edit") {
          const {
            updateInstruction: currentInstruction,
            updateImages: currentImages,
          } = useAppStore.getState();
          const instructionUnchanged =
            currentInstruction === commit.inputs.text;
          const imagesUnchanged =
            currentImages.length === commit.inputs.images.length &&
            currentImages.every(
              (image, index) => image === commit.inputs.images[index]
            );

          // This conditional clear handles three UX scenarios:
          // 1) All variants fail: no completion event, so keep prompt/images for retry.
          // 2) A variant completes and user has typed/changed images: do not clear.
          // 3) A variant completes and user has not changed draft: clear for next edit.
          if (instructionUnchanged && imagesUnchanged) {
            setUpdateInstruction("");
            setUpdateImages([]);
          }
        }
      },
      onVariantError: (variantIndex, error) => {
        console.error(`Error in variant ${variantIndex}:`, error);
        updateVariantStatus(commit.hash, variantIndex, "error", error);
        finishThinkingEvent(variantIndex, "error");
        finishAssistantEvent(variantIndex, "error");
        finishToolEvent(variantIndex, "error");
      },
      onVariantModels: (models) => {
        setVariantModels(commit.hash, models);
      },
      onThinking: (content, variantIndex, eventId) => {
        if (!eventId) return;
        lastThinkingEventIdRef.current[variantIndex] = eventId;
        startAgentEvent(commit.hash, variantIndex, {
          id: eventId,
          type: "thinking",
          status: "running",
          startedAt: Date.now(),
        });
        appendAgentEventContent(commit.hash, variantIndex, eventId, content);
      },
      onAssistant: (content, variantIndex, eventId) => {
        if (!eventId) return;
        lastAssistantEventIdRef.current[variantIndex] = eventId;
        startAgentEvent(commit.hash, variantIndex, {
          id: eventId,
          type: "assistant",
          status: "running",
          startedAt: Date.now(),
        });
        appendAgentEventContent(commit.hash, variantIndex, eventId, content);
      },
      onToolStart: (data, variantIndex, eventId) => {
        if (!eventId) return;
        const lastThinking = lastThinkingEventIdRef.current[variantIndex];
        if (lastThinking && lastThinking !== eventId) {
          finishThinkingEvent(variantIndex, "complete");
        }
        const lastAssistant = lastAssistantEventIdRef.current[variantIndex];
        if (lastAssistant && lastAssistant !== eventId) {
          finishAssistantEvent(variantIndex, "complete");
        }
        startAgentEvent(commit.hash, variantIndex, {
          id: eventId,
          type: "tool",
          status: "running",
          toolName: data?.name,
          input: data?.input,
          startedAt: Date.now(),
        });
        lastToolEventIdRef.current[variantIndex] = eventId;
      },
      onToolResult: (data, variantIndex, eventId) => {
        if (!eventId) return;
        finishAgentEvent(commit.hash, variantIndex, eventId, {
          status: data?.ok === false ? "error" : "complete",
          output: data?.output,
          endedAt: Date.now(),
        });
        if (lastToolEventIdRef.current[variantIndex] === eventId) {
          delete lastToolEventIdRef.current[variantIndex];
        }
      },
      onCancel: (reason, errorMessage) => {
        finishInterruptedRequest(reason === "user_cancelled" ? "cancelled" : "error", errorMessage ?? "Generation stopped.");
      },
      onComplete: () => {
        if (generation.current !== controller) return;
        // Same guard as onCancel: a generation finishing after its project
        // was reset must not pull the app back into the editor.
        const latest = useProjectStore.getState().commits[commit.hash];
        if (!latest) return;
        generation.current = null;
        finishInFlightEvents("complete");
        if (latest.variants[latest.selectedVariantIndex]?.status !== "complete") {
          const completedIndex = latest.variants.findIndex((variant) => variant.status === "complete");
          if (completedIndex >= 0) updateSelectedVariantIndex(commit.hash, completedIndex);
        }
        setAppState(AppState.CODE_READY);
      },
    });
  }

  // Initial version creation
  async function doCreate(
    referenceImages: string[],
    inputMode: "image" | "video",
    textPrompt: string = "",
    isAssetExtractionEnabled = true
  ) {
    const ready = await requireGenerationReady(
      editorText("Generate code from screenshot", "根据截图生成代码")
    );
    if (!ready) return;
    reset();

    // Set the input states
    setReferenceImages(referenceImages);
    setInputMode(inputMode);

    // Kick off the code generation
    if (referenceImages.length > 0) {
      const media =
        inputMode === "video" ? [referenceImages[0]] : referenceImages;
      const imageAssetIds =
        inputMode === "image"
          ? registerAssetIds(
              "image",
              media,
              getAssetsById,
              upsertPromptAssets,
              nanoid
            )
          : [];
      const videoAssetIds =
        inputMode === "video"
          ? registerAssetIds(
              "video",
              media,
              getAssetsById,
              upsertPromptAssets,
              nanoid
            )
          : [];
      const variantHistory = [
        buildUserHistoryMessage(textPrompt, imageAssetIds, videoAssetIds),
      ];
      doGenerateCode(ready.scope, {
        generationType: "create",
        inputMode,
        prompt: {
          text: textPrompt,
          extractAssets: inputMode === "image" && isAssetExtractionEnabled,
          images: inputMode === "image" ? media : [],
          videos: inputMode === "video" ? media : [],
        },
        // Asset extraction works on still screenshots.
        isAssetExtractionEnabled:
          inputMode === "image" && isAssetExtractionEnabled,
        variantHistory,
      }, ready.model);
    }
  }

  async function doCreateFromText(text: string) {
    const ready = await requireGenerationReady(
      editorText("Generate code from description", "根据文字描述生成代码")
    );
    if (!ready) return;
    // Reset any existing state
    reset();

    setInputMode("text");
    setInitialPrompt(text);
    doGenerateCode(ready.scope, {
      generationType: "create",
      inputMode: "text",
      prompt: { text, images: [], videos: [] },
      variantHistory: [buildUserHistoryMessage(text)],
    }, ready.model);
  }

  function regenerateUpdate(activeScope: NimiAppScope, commit: AiEditCommit, model: GenerationModel) {
    const parentHash = commit.parentHash;
    const parentCommit = parentHash ? commits[parentHash] : null;
    if (!parentHash || !parentCommit) {
      toast.error("The previous version needed to retry this edit was not found.");
      return;
    }

    const parentVariant =
      parentCommit.variants[parentCommit.selectedVariantIndex];
    if (!parentVariant) {
      toast.error("The selected option from the previous version was not found.");
      return;
    }

    const imageAssetIds = registerAssetIds(
      "image",
      commit.inputs.images,
      getAssetsById,
      upsertPromptAssets,
      nanoid
    );

    doGenerateCode(
      activeScope,
      buildUpdateGenerationRequest({
        inputMode,
        prompt: commit.inputs,
        parentCommit,
        imageAssetIds,
        getAssetsById,
      }),
      model,
      parentHash
    );
  }

  // Subsequent updates
  async function doUpdate(updateInstruction: string) {
    if (updateInstruction.trim() === "") {
      toast.error("Please include some instructions for AI on what to update.");
      return;
    }

    if (head === null) {
      toast.error(
        "No current version set. Contact support or open a Github issue."
      );
      throw new Error("Update called with no head");
    }

    const currentCommit = commits[head];
    if (!currentCommit) {
      toast.error("The selected version could not be found.");
      return;
    }

    const ready = await requireGenerationReady(
      editorText("Edit page with AI", "使用 AI 修改页面")
    );
    if (!ready) return;

    let modifiedUpdateInstruction = updateInstruction;
    let selectedElementHtml: string | undefined;

    // Send in a reference to the selected element if it exists. Selection
    // visuals are overlays, so the element's outerHTML is already clean.
    if (selectedElement) {
      const elementHtml = selectedElement.outerHTML;
      selectedElementHtml = elementHtml;
      modifiedUpdateInstruction = buildSelectedElementInstruction(
        updateInstruction,
        elementHtml,
        selectedElement.context
      );
      setSelectedElement(null);
    }

    const updateImageAssetIds = registerAssetIds(
      "image",
      updateImages,
      getAssetsById,
      upsertPromptAssets,
      nanoid
    );

    doGenerateCode(
      ready.scope,
      buildUpdateGenerationRequest({
        inputMode,
        prompt: {
          text: updateInstruction,
          fullText: modifiedUpdateInstruction,
          images: updateImages,
          videos: [],
          selectedElementHtml,
        },
        parentCommit: currentCommit,
        imageAssetIds: updateImageAssetIds,
        getAssetsById,
      }),
      ready.model
    );
  }

  function setStack(stack: Stack) {
    setSettings((prev) => ({
      ...prev,
      generatedCodeConfig: stack,
    }));
  }

  function openExample() {
    reset();
    setStack(BUILT_IN_EXAMPLE.stack);
    setInputMode("image");
    setReferenceImages([BUILT_IN_EXAMPLE.screenshotDataUrl]);
    const promptText = editorText(
      BUILT_IN_EXAMPLE.prompt.en,
      BUILT_IN_EXAMPLE.prompt.zh
    );
    const imageAssetIds = registerAssetIds(
      "image",
      [BUILT_IN_EXAMPLE.screenshotDataUrl],
      getAssetsById,
      upsertPromptAssets,
      nanoid
    );
    const commit = createCommit({
      type: "ai_create",
      parentHash: null,
      inputs: {
        text: promptText,
        images: [BUILT_IN_EXAMPLE.screenshotDataUrl],
        videos: [],
        extractAssets: false,
      },
      variants: [
        {
          code: BUILT_IN_EXAMPLE.html,
          status: "complete",
          history: [
            buildUserHistoryMessage(promptText, imageAssetIds),
            buildAssistantHistoryMessage(BUILT_IN_EXAMPLE.html),
          ],
        },
      ],
    });
    addCommit(commit);
    setHead(commit.hash);
    setAppState(AppState.CODE_READY);
    setIsHistoryOpen(false);
    setIsSettingsOpen(false);
    setMobilePane("preview");
  }

  function importFromCode(code: string, stack: Stack) {
    // Reset any existing state
    reset();

    // Set up this project
    setStack(stack);

    // Create a new commit and set it as the head
    const commit = createCommit({
      type: "code_create",
      parentHash: null,
      variants: [{ code, history: [], status: 'complete' }],
      inputs: null,
    });
    addCommit(commit);
    setHead(commit.hash);

    // Set the app state
    setAppState(AppState.CODE_READY);
  }

  const showContentPanel =
    appState === AppState.CODING ||
    appState === AppState.CODE_READY ||
    isHistoryOpen;
  const isCodingOrReady =
    appState === AppState.CODING || appState === AppState.CODE_READY;
  const showMobileChatPane = showContentPanel && mobilePane === "chat";

  return (
    <GenerationAccess.Provider value={generationEnabled}>
    <div
      className={`dark:bg-black dark:text-white ${
        appState === AppState.CODING || appState === AppState.CODE_READY
          ? "flex h-dvh flex-col overflow-hidden lg:block lg:h-screen"
          : "min-h-screen"
      }`}
    >
      {/* Icon strip - always visible */}
      <div
        className="sticky top-0 z-50 lg:fixed lg:inset-y-0 lg:z-50 lg:flex lg:w-16 lg:flex-col"
      >
        <IconStrip
          projects={appState !== AppState.CODING && <SavedProjects scope={scope} canSave={Boolean(head)} onOpen={()=>{setIsSettingsOpen(false);setIsHistoryOpen(false);setMobilePane('preview');}}/>}
          isHistoryOpen={isHistoryOpen}
          isEditorOpen={!isHistoryOpen && !isSettingsOpen}
          isSettingsOpen={isSettingsOpen}
          showHistory={isCodingOrReady}
          showEditor={isCodingOrReady}
          onToggleHistory={() => {
            setIsHistoryOpen((prev) => !prev);
            setIsSettingsOpen(false);
            setMobilePane("chat");
          }}
          onToggleEditor={() => {
            setIsHistoryOpen(false);
            setIsSettingsOpen(false);
            setMobilePane("preview");
          }}
          onLogoClick={() => {
            setIsHistoryOpen(false);
            setIsSettingsOpen(false);
            setMobilePane("preview");
          }}
          onNewProject={() => {
            reset();
            setIsHistoryOpen(false);
            setIsSettingsOpen(false);
            setMobilePane("preview");
          }}
          onOpenSettings={() => {
            setIsSettingsOpen(true);
            setIsHistoryOpen(false);
          }}
        />
      </div>

      {isCodingOrReady && !isSettingsOpen && (
        <div className="border-b border-gray-200 bg-white px-4 py-2 dark:border-zinc-800 dark:bg-zinc-950 lg:hidden">
          <div className="grid grid-cols-2 rounded-xl bg-gray-100 p-1 dark:bg-zinc-800">
            <button
              onClick={() => {
                setIsHistoryOpen(false);
                setMobilePane("preview");
              }}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                mobilePane === "preview"
                  ? "bg-white text-gray-900 shadow-sm dark:bg-zinc-700 dark:text-white"
                  : "text-gray-500 dark:text-zinc-400"
              }`}
            >
              Preview
            </button>
            <button
              onClick={() => setMobilePane("chat")}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                mobilePane === "chat"
                  ? "bg-white text-gray-900 shadow-sm dark:bg-zinc-700 dark:text-white"
                  : "text-gray-500 dark:text-zinc-400"
              }`}
            >
              Chat
            </button>
          </div>
        </div>
      )}

      {/* Content panel - shows sidebar, history, or editor */}
      {showContentPanel && !isSettingsOpen && (
        <div
          className={`border-b border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 dark:text-white lg:fixed lg:inset-y-0 lg:left-16 lg:z-40 lg:flex lg:w-[calc(28rem-4rem)] lg:flex-col lg:border-b-0 lg:border-r ${
            showMobileChatPane ? "block" : "hidden lg:flex"
          }`}
        >
            {isHistoryOpen ? (
              <div className="flex-1 overflow-y-auto sidebar-scrollbar-stable px-4">
                <div className="mt-3">
                  <div className="flex items-center justify-between mb-3 px-1">
                    <h2 className="text-xs font-medium uppercase tracking-wider text-gray-400 dark:text-gray-500">Versions</h2>
                    <button
                      onClick={() => setIsHistoryOpen(false)}
                      className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
                    >
                      <LuChevronLeft className="w-3.5 h-3.5" />
                      Back to editor
                    </button>
                  </div>
                  <HistoryDisplay />
                </div>
              </div>
            ) : (
              <>
                {(appState === AppState.CODING ||
                  appState === AppState.CODE_READY) && (
                  <Sidebar
                    retry={retry}
                    editModel={primary?.name}
                    doUpdate={doUpdate}
                    regenerate={regenerate}
                    cancelCodeGeneration={cancelCodeGeneration}
                    designSystem={{
                      designSystems,
                      selectedDesignSystemId: settings.selectedDesignSystemId,
                      setSelectedDesignSystemId,
                      onAddNew: handleAddNewDesignSystem,
                      onManage: () => openDesignSystemsManager(),
                    }}
                    onOpenVersions={() => {
                      setIsHistoryOpen(true);
                      setMobilePane("chat");
                    }}
                  />
                )}
              </>
            )}
        </div>
      )}

      <main
        className={`${
          isSettingsOpen
            ? "flex flex-1 min-h-0 flex-col lg:h-full lg:pl-16"
            : showContentPanel
              ? "flex flex-1 min-h-0 flex-col lg:h-full lg:pl-[28rem]"
              : "lg:pl-16"
        } ${isCodingOrReady && !isSettingsOpen && mobilePane === "chat" ? "hidden lg:flex" : ""}`}
      >
        {isSettingsOpen && (
          <SettingsTab
            settings={settings}
            setSettings={setSettings}
            appTheme={appTheme}
            setAppTheme={setAppTheme}
          />
        )}
          <div className={isSettingsOpen ? "hidden" : "contents"}>
            {appState === AppState.INITIAL && (
              <UnifiedInputPane
                doCreate={doCreate}
                doCreateFromText={doCreateFromText}
                importFromCode={importFromCode}
                onOpenExample={openExample}
                settings={settings}
                setSettings={setSettings}
                designSystems={designSystems}
                onAddNewDesignSystem={handleAddNewDesignSystem}
                onManageDesignSystems={() => void openDesignSystemsManager()}
              >
                {scope && comparison && generationEnabled && (
                  <label className="mb-3 flex items-start gap-2 text-sm">
                    <input type="checkbox" className="mt-1"
                      checked={compareSelected}
                      onChange={event => setCompareChoice(event.target.checked ? comparison : null)} />
                    <span>
                      {editorText('Also generate with ', '同时使用 ')}{comparison.name}
                      {editorText(' for this draft. Both models receive the input and may charge for use.', ' 生成这一稿。两种模型都会收到输入，可能分别计费。')}
                    </span>
                  </label>
                )}
              </UnifiedInputPane>
            )}

            {isCodingOrReady && (
              <PreviewPane
                settings={settings}
                onOpenVersions={() => {
                  setIsHistoryOpen(true);
                  setMobilePane("chat");
                }}
              />
            )}
          </div>
      </main>

      <DesignSystemsModal
        open={isDesignSystemsModalOpen}
        onOpenChange={setIsDesignSystemsModalOpen}
        designSystems={designSystems}
        selectedDesignSystemId={settings.selectedDesignSystemId}
        setSelectedDesignSystemId={setSelectedDesignSystemId}
        initialEditingId={designSystemsModalInitialId}
        createDesignSystem={createDesignSystem}
        updateDesignSystem={updateDesignSystem}
        deleteDesignSystem={deleteDesignSystem}
      />
    </div>
    </GenerationAccess.Provider>
  );
}

export default App;
