import { Commit, VariantStatus } from "../components/commits/types";
import { useAppStore } from "./app-store";
import { useProjectStore } from "./project-store";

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
});
