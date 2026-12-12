import type { NimiAppScope } from "@nimiplatform/app-shell";
import { generateCode } from "../generateCode";
import { commonOutputs, importEvalInputs, outputGroupKey, type EvalInput, type EvalResult } from "./evaluations";
import { planEvalTasks, runEvalTask, selectedEvalTasks } from "./run-evaluation";
import type { GenerationModel } from "../types";
import { Stack } from "./stacks";

jest.mock("../generateCode", () => ({ generateCode: jest.fn() }));
const generate = jest.mocked(generateCode);
const stack = Stack.HTML_CSS;
const config: GenerationModel = { slotId: "main", revision: "1", name: "Configured model" };
const input: EvalInput = {
  id: crypto.randomUUID(),
  filename: "library",
  brief: "Create a library",
  title: "Library",
  tests: "",
  image_url: null,
  sha256: null,
};
const session = {
  session_id: crypto.randomUUID(),
  setId: crypto.randomUUID(),
  name: "Designs",
  eval_set: "Briefs",
  created_at: new Date().toISOString(),
  is_active: true,
  order: [],
  notes: {},
};
const options = {
  session,
  stack,
  batchId: crypto.randomUUID(),
  recordDiagnostics: false,
  imageTools: true,
  onJournalError: jest.fn(),
};
const base: EvalResult = {
  id: crypto.randomUUID(),
  sessionId: session.session_id,
  setId: session.setId,
  batchId: options.batchId,
  slotId: config.slotId,
  revision: config.revision,
  model: config.name,
  stack,
  filename: input.filename,
  created_at: new Date().toISOString(),
  status: "completed",
  html: "<main>Library</main>",
  error: null,
  total_duration_ms: 20,
  journalId: null,
};

beforeEach(() => generate.mockReset());

test("requires a ready selected slot and input before starting an evaluation", () => {
  const comparison = { ...config, slotId: "compare" };
  const files = [input.filename];
  expect(selectedEvalTasks(null, ["main"], [input], files)).toEqual([]);
  expect(selectedEvalTasks([comparison], ["main"], [input], files)).toEqual([]);
  expect(selectedEvalTasks([config], ["main"], [input], ["removed"])).toEqual([]);
  expect(selectedEvalTasks([comparison], ["compare"], [input], files)).toEqual([
    { input, config: comparison },
  ]);
});

test("imports upstream text briefs, retaining instructions and the distinct test rubric", async () => {
  const file = new File(
    [JSON.stringify({ display_name: "Libraries", briefs: [{ id: "library", title: "Library", brief: "Build a library", tests: "Opens the catalog" }] })],
    "briefs.json",
  );
  const set = await importEvalInputs([file]);
  expect(set.name).toBe("Libraries");
  expect(set.rows[0]).toMatchObject({
    filename: "library",
    title: "Library",
    brief: "Build a library",
    tests: "Opens the catalog",
    image_url: null,
  });
});

test("an explicit batch creates a durable attempt before invoking exactly the selected slot", async () => {
  const signal = new AbortController().signal;
  const scope = { signal } as NimiAppScope;
  const writes: EvalResult[] = [];
  generate.mockImplementationOnce(async (_scope, _signal, p, ui) => {
    expect(writes.map((r) => r.status)).toEqual(["unconfirmed"]);
    expect(p.primary).toEqual(config);
    expect(p.entryPoint).toBe("eval");
    expect(p.prompt).toEqual({ text: input.brief, images: [] });
    expect(p.recordRuns).toBe(false);
    ui.onVariantModels?.(["Exact model"]);
    ui.onSetCode?.("<main>Library</main>", 0);
    ui.onVariantComplete?.(0);
  });
  const result = await runEvalTask(scope, signal, { write: async (r) => { writes.push({ ...r }); } }, { input, config }, options);
  expect(result).toMatchObject({ status: "completed", html: "<main>Library</main>", model: "Exact model", journalId: null });
  expect(writes.map((r) => r.id)).toEqual([result.id, result.id]);
  expect(generate).toHaveBeenCalledTimes(1);
});

test("disconnect leaves the dispatched attempt unconfirmed without committing partial HTML or repeating it", async () => {
  const abort = new AbortController();
  const scope = { signal: abort.signal } as NimiAppScope;
  const writes: EvalResult[] = [];
  generate.mockImplementationOnce(async (_scope, _signal, _p, ui) => {
    ui.onSetCode?.("<main>Partial output", 0);
    abort.abort();
  });
  await expect(runEvalTask(scope, abort.signal, { write: async (r) => { writes.push({ ...r }); } }, { input, config }, options)).rejects.toThrow();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ status: "unconfirmed", html: "" });
  expect(planEvalTasks([{ input, config }], session.session_id, stack, writes)).toEqual({ pending: [], completed: 0, unconfirmed: 1 });
  expect(generate).toHaveBeenCalledTimes(1);
});

test("a provider failure retains its reason, cancels publication of partial output, and is held on the next diff run", async () => {
  const signal = new AbortController().signal;
  generate.mockImplementationOnce(async (_scope, _signal, _p, ui) => {
    ui.onSetCode?.("<main>Partial output", 0);
    ui.onVariantError?.(0, "ai-provider-timeout", true);
    ui.onCancel?.("request_failed", "No variant completed.");
  });
  const result = await runEvalTask({ signal } as NimiAppScope, signal, { write: async () => {} }, { input, config }, options);
  expect(result).toMatchObject({ status: "unconfirmed", error: "ai-provider-timeout", html: "" });
  expect(planEvalTasks([{ input, config }], session.session_id, stack, [result]).pending).toEqual([]);
  expect(planEvalTasks([{ input, config: { ...config, revision: "2" } }], session.session_id, stack, [result]).pending).toHaveLength(1);
});

test("Best of N joins exact inputs across selected groups and excludes incomplete or unrelated runs", () => {
  const second = { ...base, id: crypto.randomUUID(), batchId: crypto.randomUUID(), model: "Model B", html: "<main>Other library</main>" };
  const incomplete = { ...base, id: crypto.randomUUID(), filename: "catalog", status: "failed" as const, html: "" };
  const results = [incomplete, base, { ...second, filename: "catalog" }, second];
  const keys = [outputGroupKey(base), outputGroupKey(second)];
  const { inputs, labels } = commonOutputs(keys, results, [input, { ...input, filename: "catalog" }]);
  expect(inputs).toEqual([{ filename: "library", image: null, brief: input.brief, outputs: [base.html, second.html] }]);
  expect(labels).toEqual([base.model, second.model]);
  expect(() => commonOutputs(keys, [base, { ...second, setId: crypto.randomUUID() }], [input])).toThrow("same input set");
});
