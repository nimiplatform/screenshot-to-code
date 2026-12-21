import { Commit, VariantStatus } from "../components/commits/types";
import { useAppStore } from "./app-store";
import { findPreviousWorkingCommit, useProjectStore } from "./project-store";

function createGeneratingCommit(): Commit {
  return {
    hash: "timed-commit",
    parentHash: null,
    dateCreated: new Date(1_000),
    isCommitted: false,
    variants: [{ code: "", history: [] }],
    selectedVariantIndex: 0,
    type: "ai_create",
    inputs: { text: "Create a page", images: [] },
  };
}

describe("version navigation", () => {
  const selectedElement = { tagName: "BUTTON", outerHTML: "<button>Save</button>", context: "main > button" };

  beforeEach(() => {
    useProjectStore.setState({ head: "latest" });
    useAppStore.setState({
      inSelectAndEditMode: true,
      selectedElement,
    });
  });

  afterEach(() => {
    useAppStore.setState({
      inSelectAndEditMode: false,
      selectedElement: null,
    });
  });

  it("keeps a successful option accessible after a separate retry and pins it when an edit depends on it", () => {
    const store = useProjectStore.getState();
    store.resetCommits();
    const original = createGeneratingCommit();
    original.variants = [
      { code: "first draft", history: [], status: "complete" },
      { code: "", history: [], status: "error" },
    ];
    original.selectedVariantIndex = 1;
    store.addCommit(original);
    store.addCommit({ ...createGeneratingCommit(), hash: "retry" });
    store.setHead(original.hash);
    useAppStore.setState({ inSelectAndEditMode: true, selectedElement });
    store.updateSelectedVariantIndex(original.hash, 0);
    expect(useAppStore.getState().selectedElement).toBeNull();
    const previous = () => useProjectStore.getState().commits[original.hash];
    expect(previous().variants[previous().selectedVariantIndex].code).toBe("first draft");

    store.addCommit({
      ...createGeneratingCommit(),
      type: "ai_edit",
      hash: "edited",
      parentHash: original.hash,
      inputs: { text: "Make the text larger", images: [] },
    });
    store.setHead(original.hash);
    store.updateSelectedVariantIndex(original.hash, 1);
    expect(previous().selectedVariantIndex).toBe(0);
    store.resetCommits();
  });

  it("exits select-and-edit and clears its target when the head changes", () => {
    useProjectStore.getState().setHead("previous");

    expect(useProjectStore.getState().head).toBe("previous");
    expect(useAppStore.getState().inSelectAndEditMode).toBe(false);
    expect(useAppStore.getState().selectedElement).toBeNull();
  });

  it("does not exit select-and-edit when the requested head is already active", () => {
    useProjectStore.getState().setHead("latest");

    expect(useAppStore.getState().inSelectAndEditMode).toBe(true);
    expect(useAppStore.getState().selectedElement).toBe(selectedElement);
  });
});

describe("variant completion timestamps", () => {
  beforeEach(() => {
    useProjectStore.setState({
      commits: {},
      head: null,
      latestCommitHash: null,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test.each<VariantStatus>(["complete", "error", "cancelled"])(
    "records one stable timestamp when a variant becomes %s",
    (status) => {
      const now = jest.spyOn(Date, "now").mockReturnValue(116_000);
      const store = useProjectStore.getState();
      store.addCommit(createGeneratingCommit());
      store.updateVariantStatus("timed-commit", 0, status);

      expect(
        useProjectStore.getState().commits["timed-commit"].variants[0]
          .completedAt
      ).toBe(116_000);

      now.mockReturnValue(999_000);
      store.updateVariantStatus("timed-commit", 0, status);

      expect(
        useProjectStore.getState().commits["timed-commit"].variants[0]
          .completedAt
      ).toBe(116_000);
    }
  );
});

describe("interrupted generation", () => {
  test.each(["error", "cancelled"] as const)("keeps successful variants and input after %s", status => {
    const store = useProjectStore.getState();
    const commit = createGeneratingCommit();
    store.addCommit(commit);
    store.resizeVariants(commit.hash, 2);
    store.setCommitCode(commit.hash, 0, "<main>finished</main>");
    store.updateVariantStatus(commit.hash, 0, "complete");
    store.startAgentEvent(commit.hash, 1, {id:"pending",type:"tool",status:"running",startedAt:1000});
    store.interruptGeneration(commit.hash, status, "Stopped");
    const saved = useProjectStore.getState().commits[commit.hash];
    expect(saved.inputs).toEqual(commit.inputs);
    expect(saved.variants[0]).toMatchObject({status:"complete",code:"<main>finished</main>"});
    expect(saved.variants[1]).toMatchObject({status,errorMessage:"Stopped",agentEvents:[{id:"pending",status:"error"}]});
  });

  test("preserves previous working version on ai_edit, retry edit, and retry create failures/cancels", () => {
    const store = useProjectStore.getState();
    store.resetCommits();

    const v1: Commit = {
      ...createGeneratingCommit(),
      hash: "v1",
      variants: [{ code: "<html>working v1</html>", history: [], status: "complete" }],
    };
    store.addCommit(v1);
    store.setHead("v1");

    // 1. ai_edit fails -> falls back to v1 and restores latestCommitHash
    const failedEdit: Commit = {
      ...createGeneratingCommit(),
      hash: "v2-failed",
      type: "ai_edit",
      parentHash: "v1",
      inputs: { text: "Change button", images: [] },
    };
    store.addCommit(failedEdit);
    store.setHead("v2-failed");
    store.interruptGeneration("v2-failed", "error", "Model failed");

    const fallback1 = findPreviousWorkingCommit(useProjectStore.getState().commits, "v2-failed", "v1");
    expect(fallback1).toBe("v1");
    store.rollbackInterruptedGeneration("v2-failed", fallback1!);
    expect(useProjectStore.getState().head).toBe("v1");
    expect(useProjectStore.getState().latestCommitHash).toBe("v1");
    expect(useProjectStore.getState().commits["v1"].variants[0].code).toBe("<html>working v1</html>");

    // 2. Working v2 edit -> retry v2 edit fails -> falls back to v2 (not v1)
    const v2: Commit = {
      ...createGeneratingCommit(),
      hash: "v2",
      type: "ai_edit",
      parentHash: "v1",
      variants: [{ code: "<html>working v2</html>", history: [], status: "complete" }],
      inputs: { text: "Change button", images: [] },
    };
    store.addCommit(v2);
    store.setHead("v2");

    const failedRetryEdit: Commit = {
      ...createGeneratingCommit(),
      hash: "v3-cancelled",
      type: "ai_edit",
      parentHash: "v1",
      inputs: { text: "Change button", images: [] },
    };
    store.addCommit(failedRetryEdit);
    store.setHead("v3-cancelled");
    store.interruptGeneration("v3-cancelled", "cancelled", "Cancelled");

    const fallback2 = findPreviousWorkingCommit(useProjectStore.getState().commits, "v3-cancelled", "v2");
    expect(fallback2).toBe("v2");
    store.rollbackInterruptedGeneration("v3-cancelled", fallback2!);
    expect(useProjectStore.getState().head).toBe("v2");
    expect(useProjectStore.getState().latestCommitHash).toBe("v2");

    // 3. Retry ai_create (parentHash: null) cancelled -> falls back to previous working v1
    const failedCreateRetry: Commit = {
      ...createGeneratingCommit(),
      hash: "v4-create-retry",
      type: "ai_create",
      parentHash: null,
      inputs: { text: "Create a page", images: [] },
    };
    store.addCommit(failedCreateRetry);
    store.setHead("v4-create-retry");
    store.interruptGeneration("v4-create-retry", "cancelled", "Cancelled");
    const fallback3 = findPreviousWorkingCommit(useProjectStore.getState().commits, "v4-create-retry", "v1");
    expect(fallback3).toBe("v1");
    store.rollbackInterruptedGeneration("v4-create-retry", fallback3!);
    expect(useProjectStore.getState().head).toBe("v1");

    // 4. Initial ai_create from empty workspace has no previous working version
    expect(findPreviousWorkingCommit({ "only": failedCreateRetry }, "only", null)).toBeNull();
    store.resetCommits();
  });

  test("editCommitCode syncs code and trailing assistant history even on a committed version", () => {
    const store = useProjectStore.getState();
    store.resetCommits();
    const v1: Commit = {
      ...createGeneratingCommit(),
      hash: "v1",
      variants: [
        {
          code: "<h1>Original</h1>",
          status: "complete",
          history: [
            { role: "user", text: "Create", imageAssetIds: [], videoAssetIds: [] },
            { role: "assistant", text: "<h1>Original</h1>", imageAssetIds: [], videoAssetIds: [] },
          ],
        },
      ],
    };
    store.addCommit(v1);
    // Adding a second commit marks v1 as isCommitted: true (as happens on a failed edit attempt)
    store.addCommit({
      ...createGeneratingCommit(),
      hash: "v2",
      type: "ai_edit",
      parentHash: "v1",
      inputs: { text: "Edit page", images: [] },
    });
    expect(useProjectStore.getState().commits["v1"].isCommitted).toBe(true);

    store.editCommitCode("v1", 0, "<h1>Edited in Code tab</h1>");
    const updated = useProjectStore.getState().commits["v1"].variants[0];
    expect(updated.code).toBe("<h1>Edited in Code tab</h1>");
    expect(updated.history[1].text).toBe("<h1>Edited in Code tab</h1>");
    store.resetCommits();
  });
});
