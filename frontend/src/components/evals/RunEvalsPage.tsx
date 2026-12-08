import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { NimiAppScope } from "@nimiplatform/app-shell";
import { planEvalTasks, runEvalTask, type EvalModelSlot, type EvalTask } from "../../lib/run-evaluation";
import { Stack, STACK_DESCRIPTIONS } from "../../lib/stacks";
import { evaluationData, importEvalInputs, type EvalInput, type EvalSet, type EvalSession } from "../../lib/evaluations";
import { useNimiShell } from "../../lib/nimi-shell-context";
import EvalNavigation from "./EvalNavigation";
import { Button } from "../ui/button";

const panel = "space-y-3 rounded-xl border border-zinc-700 p-4";
const field = "rounded border border-zinc-600 bg-zinc-900 px-2 py-1";
type FailedTask = EvalTask & { error: string };
function problem(error: unknown) { return error instanceof Error ? error.message : String(error); }

function describeTextSlot(slotId: string, effectiveSelections: readonly { readonly capabilityContract: string; readonly state: string; readonly resource: { readonly oneofKind: 'local'; readonly local: { readonly label: string } } | { readonly oneofKind: 'cloud'; readonly cloud: { readonly target: { readonly label: string } } } | { readonly oneofKind: 'external'; readonly external: { readonly target: { readonly displayName: string } } } | null }[]): string | null {
  const selection = effectiveSelections.find((item) => item.capabilityContract === "text.generate");
  if (!selection || selection.state === "missing") return null;
  const resource = selection.resource;
  if (!resource) return slotId;
  const modelLabel = resource.oneofKind === "local"
    ? resource.local.label
    : resource.oneofKind === "cloud"
      ? resource.cloud.target.label
      : resource.external.target.displayName;
  return `${slotId} · ${modelLabel}`;
}

export default function RunEvalsPage({ scope }: { scope: NimiAppScope | null }) {
  const { slots } = useNimiShell();
  const data = useMemo(() => scope && evaluationData(scope), [scope]);
  const [sets, setSets] = useState<EvalSet[]>([]);
  const [setId, chooseSet] = useState("");
  const [rows, setRows] = useState<EvalInput[]>([]);
  const [selectedFiles, selectFiles] = useState<string[]>([]);
  const [configs, setConfigs] = useState<EvalModelSlot[]>([]);
  const [selectedSlots, selectSlots] = useState<string[]>([]);
  const [activeSession, setActiveSession] = useState<EvalSession | null>(null);
  const [stack, setStack] = useState(Stack.HTML_TAILWIND);
  const [diff, setDiff] = useState(true);
  const [record, setRecord] = useState(false);
  const [imageTools, setImageTools] = useState(true);
  const [draftRows, setDraftRows] = useState<EvalInput[]>([]);
  const [setName, changeSetName] = useState("");
  const [brief, setBrief] = useState("");
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");
  const [failures, setFailures] = useState<FailedTask[]>([]);
  const [error, setError] = useState("");
  const [tick, reload] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const selectedSet = sets.find((s) => s.id === setId);
  const mismatched = activeSession && activeSession.setId !== setId;

  useEffect(() => {
    if (!scope || !data) return;
    let live = true;
    Promise.all([
      data.sets.list(),
      data.listSessions(),
      scope.client.aiConfig.get({ slotId: "main", includeRecords: true }),
    ])
      .then(async ([loaded, sessions, snapshot]) => {
        if (!live || scope.signal.aborted) return;
        const active = sessions.find((s) => s.is_active) ?? null;
        setSets(loaded);
        setActiveSession(active);
        chooseSet((prev) => (loaded.some((s) => s.id === prev) ? prev : active?.setId ?? loaded[0]?.id ?? ""));

        const seenSlotIds = new Set<string>();
        const candidates: { slotId: string; revision: string }[] = [];
        for (const rec of [snapshot.record, ...(snapshot.records ?? [])]) {
          if (rec && !seenSlotIds.has(rec.slotId)) {
            seenSlotIds.add(rec.slotId);
            candidates.push({ slotId: rec.slotId, revision: rec.revision });
          }
        }
        if (!seenSlotIds.has("main")) {
          candidates.unshift({ slotId: "main", revision: snapshot.revision });
        }

        const resolved: EvalModelSlot[] = [];
        for (const candidate of candidates) {
          const slotSnapshot = candidate.slotId === "main"
            ? snapshot
            : await scope.client.aiConfig.get({ slotId: candidate.slotId });
          if (!live || scope.signal.aborted) return;
          const label = describeTextSlot(candidate.slotId, slotSnapshot.effectiveSelections);
          if (label) {
            resolved.push({ slotId: candidate.slotId, revision: slotSnapshot.revision, name: label });
          }
        }
        setConfigs(resolved);
        selectSlots((prev) =>
          prev.length ? prev.filter((id) => resolved.some((r) => r.slotId === id)) : resolved.slice(0, 1).map((r) => r.slotId),
        );
        setError("");
      })
      .catch((err) => {
        if (live) setError(problem(err));
      });
    return () => { live = false; };
  }, [scope, data, tick, slots.main]);

  useEffect(() => {
    let live = true;
    if (data && setId) {
      data
        .readRows(setId)
        .then((items) => {
          if (live) {
            setRows(items);
            selectFiles(items.map((r) => r.filename));
          }
        })
        .catch((err) => {
          if (live) {
            setRows([]);
            selectFiles([]);
            setError(problem(err));
          }
        });
    } else if (data) {
      setRows([]);
      selectFiles([]);
    }
    return () => { live = false; };
  }, [data, setId]);

  useEffect(() => () => controller.current?.abort(), []);
  const selectSet = (id: string) => {
    chooseSet(id);
    setRows([]);
    selectFiles([]);
    setFailures([]);
    setStatus("");
  };

  async function saveSet() {
    if (!scope || !data) return;
    setBusy(true);
    setError("");
    try {
      const inputs = draftRows.length
        ? draftRows
        : [{ id: crypto.randomUUID(), filename: "brief", title: setName.trim(), brief: brief.trim(), tests: "", image_url: null, sha256: null }];
      const set = await data.saveSet(setName, inputs);
      scope.signal.throwIfAborted();
      setSets((prev) => [...prev, set]);
      selectSet(set.id);
      setDraftRows([]);
      changeSetName("");
      setBrief("");
      setStatus("Input set saved.");
    } catch (err) {
      setError(problem(err));
    } finally {
      setBusy(false);
    }
  }

  async function startSession() {
    if (!data || !selectedSet) return;
    setBusy(true);
    try {
      setActiveSession(await data.createSession(selectedSet));
      setFailures([]);
      setError("");
    } catch (err) {
      setError(problem(err));
    } finally {
      setBusy(false);
    }
  }

  const run = useCallback(async (retry?: FailedTask[]) => {
    if (!scope || !data || !selectedSet || controller.current) return;
    const abort = new AbortController();
    const signal = AbortSignal.any([scope.signal, abort.signal]);
    controller.current = abort;
    setRunning(true);
    setError("");
    setFailures([]);
    let saved = 0;
    let failed = 0;
    let unknown = 0;
    try {
      const sessions = await data.listSessions();
      const session = sessions.find((s) => s.is_active) ?? (await data.createSession(selectedSet));
      if (session.setId !== selectedSet.id) throw new Error("Start a session for this set before running.");
      setActiveSession(session);
      const history = diff && !retry ? await data.results.list() : [];
      const tasks: EvalTask[] =
        retry ??
        configs
          .filter((c) => selectedSlots.includes(c.slotId))
          .flatMap((config) => rows.filter((r) => selectedFiles.includes(r.filename)).map((input) => ({ config, input })));
      const plan = planEvalTasks(tasks, session.session_id, stack, history);
      const batchId = crypto.randomUUID();
      for (const { config, input } of plan.pending) {
        signal.throwIfAborted();
        setStatus(`${saved + failed + unknown + 1}/${plan.pending.length} · ${config.name} · ${input.filename}`);
        const result = await runEvalTask(
          scope,
          signal,
          data.results,
          { config, input },
          {
            session,
            stack,
            batchId,
            recordDiagnostics: record,
            imageTools,
            onJournalError: (reason) => setError(`Run details could not be saved: ${reason}`),
          },
        );
        if (result.status === "completed") saved++;
        else if (result.status === "failed" || result.status === "unconfirmed") {
          if (result.status === "unconfirmed") unknown++;
          else failed++;
          setFailures((prev) => [...prev, { config, input, error: result.error ?? "Generation failed." }]);
        }
      }
      signal.throwIfAborted();
      setStatus(
        `Finished · ${saved} completed · ${failed} failed · ${unknown} unconfirmed · ${plan.completed} completed outputs skipped · ${plan.unconfirmed} prior unsuccessful or unconfirmed attempts held for review.`,
      );
    } catch (err) {
      if (signal.aborted) setStatus(`Stopped · ${saved} completed. Review the session before starting another run.`);
      else {
        setStatus("Batch stopped.");
        setError(problem(err));
      }
    } finally {
      controller.current = null;
      setRunning(false);
    }
  }, [scope, data, selectedSet, diff, configs, selectedSlots, rows, selectedFiles, stack, record, imageTools]);

  const canRun = scope && selectedSet && !mismatched && selectedFiles.length && selectedSlots.length && !busy;
  return (
    <div className="min-h-full bg-zinc-950 text-zinc-100">
      <EvalNavigation />
      <main className="mx-auto max-w-4xl space-y-4 p-5">
        <h1 className="text-2xl font-semibold">Run Evaluations</h1>
        {!scope && <p role="status">Reconnect to read inputs or run evaluations.</p>}
        {error && <p role="alert" className="text-amber-300">{error}</p>}
        <fieldset disabled={running || busy || !scope} className={panel}>
          <legend>Input set</legend>
          <label className="flex items-center gap-3">
            Saved set{" "}
            <select className={field} value={setId} onChange={(e) => selectSet(e.target.value)}>
              {!sets.length && <option value="">No saved sets</option>}
              {sets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.filenames.length})
                </option>
              ))}
            </select>
          </label>
          <details open={!sets.length || undefined}>
            <summary>Import screenshots or text briefs</summary>
            <div className="mt-3 grid gap-3">
              <label>
                Choose screenshots or an upstream briefs.json file
                <input
                  className="block"
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,image/gif,.json"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files ?? []);
                    e.target.value = "";
                    if (!files.length) return;
                    setBusy(true);
                    setError("");
                    try {
                      const values = await importEvalInputs(files);
                      setDraftRows(values.rows);
                      changeSetName(values.name);
                      setBrief("");
                    } catch (err) {
                      setError(problem(err));
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              </label>
              {draftRows.length ? (
                <p>
                  {draftRows.length} input(s) ready ·{" "}
                  <button type="button" onClick={() => setDraftRows([])}>Clear selection</button>
                </p>
              ) : (
                <label>
                  Or write a brief{" "}
                  <textarea className={field + " block w-full"} value={brief} onChange={(e) => setBrief(e.target.value)} />
                </label>
              )}
              <label>
                Set name <input className={field} value={setName} onChange={(e) => changeSetName(e.target.value)} />
              </label>
              <Button onClick={saveSet} disabled={!setName.trim() || (!draftRows.length && !brief.trim())}>
                Save input set
              </Button>
            </div>
          </details>
          {rows.length > 0 && (
            <div>
              <div className="flex gap-3">
                <strong>Inputs</strong>
                <button onClick={() => selectFiles(rows.map((r) => r.filename))}>Select all</button>
                <button onClick={() => selectFiles([])}>Clear</button>
              </div>
              <div className="max-h-48 overflow-auto">
                {rows.map((row) => (
                  <label key={row.id} className="block">
                    <input
                      type="checkbox"
                      checked={selectedFiles.includes(row.filename)}
                      onChange={(e) =>
                        selectFiles((prev) =>
                          e.target.checked ? [...prev, row.filename] : prev.filter((n) => n !== row.filename),
                        )
                      }
                    />{" "}
                    {row.filename}
                  </label>
                ))}
              </div>
            </div>
          )}
          {activeSession && <p>Active session · {activeSession.name}</p>}
          {mismatched && <Button onClick={startSession}>Start session for this set</Button>}
        </fieldset>
        <fieldset className={panel} disabled={!scope || running || busy}>
          <legend>Models and output</legend>
          <div className="flex flex-wrap items-center gap-3">
            <strong>Model slots</strong>
            <nimi-model-pill slot-id="main" />
            <button onClick={() => reload((t) => t + 1)}>Refresh</button>
          </div>
          {!configs.length && <p>Choose a text model in the model pill above or in editor Settings.</p>}
          {configs.map((c) => (
            <label className="block" key={c.slotId}>
              <input
                type="checkbox"
                checked={selectedSlots.includes(c.slotId)}
                onChange={(e) =>
                  selectSlots((slotsList) =>
                    e.target.checked ? [...slotsList, c.slotId] : slotsList.filter((r) => r !== c.slotId),
                  )
                }
              />{" "}
              {c.name}
            </label>
          ))}
          <label>
            Stack{" "}
            <select
              className={field}
              value={stack}
              onChange={(e) => {
                setStack(e.target.value as Stack);
                setFailures([]);
              }}
            >
              {Object.values(Stack).map((s) => (
                <option key={s} value={s}>
                  {STACK_DESCRIPTIONS[s].components.join(" + ")}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <input type="checkbox" checked={diff} onChange={(e) => setDiff(e.target.checked)} /> Run only new inputs for this session, stack and slot revision
          </label>
          {!diff && (
            <p className="text-amber-300">
              All selected inputs will run again, including previously dispatched requests whose outcome is unknown.
            </p>
          )}
          <label className="block">
            <input type="checkbox" checked={imageTools} onChange={(e) => setImageTools(e.target.checked)} /> Allow configured image generation and editing tools
          </label>
          <label className="block">
            <input type="checkbox" checked={record} onChange={(e) => setRecord(e.target.checked)} /> Save detailed model requests and tool activity in Agent Runs
          </label>
        </fieldset>
        <p>Each selected model runs once per selected input. Model use may incur charges. Outputs and attempt status are saved in App storage.</p>
        {running ? (
          <Button onClick={() => controller.current?.abort()}>Stop batch</Button>
        ) : (
          <Button disabled={!canRun} onClick={() => void run()}>Run Evals</Button>
        )}
        {status && (
          <p role="status">
            {status}{" "}
            <Link className="underline" to="/evals/sessions">View sessions</Link>
          </p>
        )}
        {failures.length > 0 && (
          <section className={panel}>
            <h2>Requests to review</h2>
            {failures.map(({ config, input, error: errText }) => (
              <p key={config.slotId + input.id}>
                {config.name} · {input.filename} · {errText}
              </p>
            ))}
            <p>A timed-out request may still incur charges. Running these requests again starts new model work.</p>
            <Button disabled={!canRun || running} onClick={() => void run(failures)}>Run these requests again</Button>
          </section>
        )}
      </main>
    </div>
  );
}
