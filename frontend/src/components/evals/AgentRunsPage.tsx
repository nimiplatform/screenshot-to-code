import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { BsBoxArrowUpRight } from "react-icons/bs";
import { useSearchParams } from "react-router-dom";

import type { NimiAppScope } from '@nimiplatform/app-shell';
import { runRecords, type AgentRunSummary, type AgentRunRecord } from '../../lib/run-journal';
import { openIsolatedPreview } from '../preview/open-preview';
import EvalNavigation from "./EvalNavigation";
import AgentRunTimeline, {
  ExpandMode,
  ExpandSignal,
  TimelineViewMode,
} from "./agent-run-timeline";
import { LightboxProvider } from "./image-lightbox";
import {
  formatBytes,
  formatCost,
  formatMs,
  formatTimestamp,
  providerBadgeClass,
} from "./report-format";

interface GenerationGroup {
  generationId: string;
  entryPoint: string;
  createdAt: string;
  costUsd: number | null;
  runs: AgentRunSummary[];
}

function groupByGeneration(runs: AgentRunSummary[]): GenerationGroup[] {
  const groups = new Map<string, GenerationGroup>();
  for (const run of runs) {
    let group = groups.get(run.generation_id);
    if (!group) {
      group = {
        generationId: run.generation_id,
        entryPoint: run.entry_point,
        createdAt: run.created_at,
        costUsd: null,
        runs: [],
      };
      groups.set(run.generation_id, group);
    }
    if (typeof run.total_cost_usd === "number") {
      group.costUsd = (group.costUsd ?? 0) + run.total_cost_usd;
    }
    if (run.created_at > group.createdAt) group.createdAt = run.created_at;
    group.runs.push(run);
  }
  const result = [...groups.values()];
  for (const group of result) {
    group.runs.sort((a, b) => a.variant_index - b.variant_index);
  }
  result.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return result;
}

function statusDotClass(status: string): string {
  if (status === "completed") return "bg-emerald-400";
  if (status === "failed") return "bg-red-400";
  return "bg-amber-400 animate-pulse";
}

function StatChip({ label, value }: { label: string; value: string }) {
  return (
    <span className="whitespace-nowrap">
      <span className="font-mono text-zinc-100">{value}</span>{" "}
      <span className="text-zinc-500">{label}</span>
    </span>
  );
}

function SummaryStats({ run }: { run: AgentRunSummary }) {
  const costLabel = formatCost(run.total_cost_usd);
  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs"
      title="A dash means this measurement was not reported."
    >
      <StatChip label="cost" value={costLabel} />
      <StatChip label="total" value={formatMs(run.total_duration_ms)} />
      <StatChip label="llm" value={formatMs(run.llm_time_ms)} />
      <StatChip label="tools" value={formatMs(run.tool_time_ms)} />
      <StatChip label="llm calls" value={String(run.num_llm_calls)} />
      <StatChip label="tool calls" value={String(run.num_tool_calls)} />
      <StatChip label="in" value={run.input_tokens?.toLocaleString() ?? '—'} />
      <StatChip label="out" value={run.output_tokens?.toLocaleString() ?? '—'} />
      <StatChip
        label="cache read"
        value={run.cache_read_tokens?.toLocaleString() ?? '—'}
      />
      <StatChip
        label="total tok"
        value={run.total_tokens?.toLocaleString() ?? '—'}
      />
    </div>
  );
}

function AgentRunsPage({scope}:{scope:NimiAppScope|null}) {
  const store=useMemo(()=>scope && runRecords(scope),[scope]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [runs, setRuns] = useState<AgentRunSummary[]>([]);
  const [totalSizeBytes, setTotalSizeBytes] = useState(0);
  const [runsDirectory, setRunsDirectory] = useState("");
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AgentRunRecord | null>(null);
  const [activeTab, setActiveTab] = useState<"timeline" | "output" | "raw">(
    "timeline"
  );
  const [viewMode, setViewMode] = useState<TimelineViewMode>("readable");
  const [expandSignal, setExpandSignal] = useState<ExpandSignal>({
    mode: "best",
    version: 0,
  });
  const [includeDeltas, setIncludeDeltas] = useState(false);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isPruning, setIsPruning] = useState(false);

  const generationGroups = useMemo(() => groupByGeneration(runs), [runs]);

  const fetchRuns = useCallback(async (): Promise<AgentRunSummary[]> => {
    if (!scope || !store) {
      setRuns([]);
      setTotalSizeBytes(0);
      setIsLoadingList(false);
      return [];
    }
    setIsLoadingList(true);
    try {
      const records = await store.list(); scope.signal.throwIfAborted();
      const summaries = records.map(record => record.run);
      setRuns(summaries);
      setTotalSizeBytes(records.reduce((total,record)=>total+new TextEncoder().encode(JSON.stringify(record)).length,0));
      setRunsDirectory('Nimi App storage · agent-runs');
      return summaries;
    } catch (error) {
      console.error("Error fetching agent runs", error);
      if (!scope.signal.aborted) toast.error("Failed to load agent runs.");
      return [];
    } finally {
      setIsLoadingList(false);
    }
  }, [store, scope]);

  const openRun = useCallback(
    async (runId: string, withDeltas: boolean = false) => {
      setSelectedRunId(runId);
      setActiveTab("timeline");
      setIncludeDeltas(withDeltas);
      setExpandSignal({ mode: "best", version: 0 });
      setSearchParams({ run: runId }, { replace: true });
      setIsLoadingDetail(true);
      try {
        if (!scope || !store) throw new Error('Connect to read run history.');
        const record = await store.read(runId); scope.signal.throwIfAborted();
        if (!record) throw new Error('This run is no longer available.');
        setDetail(withDeltas ? record : {...record, events:record.events.filter(e => e.type !== 'stream_delta')});
      } catch (error) {
        console.error("Error fetching run detail", error);
        setDetail(null);
        toast.error("Failed to load run.");
      } finally {
        setIsLoadingDetail(false);
      }
    },
    [scope, store, setSearchParams]
  );

  useEffect(() => {
    let active = true;
    fetchRuns().then((loadedRuns) => {
      if (!active) return;
      // Deep link (?run=...) wins over the newest-run default so matrix
      // cells and shared URLs land on the intended run.
      const requestedRun = searchParams.get("run");
      if (requestedRun) {
        openRun(requestedRun);
      } else if (loadedRuns.length > 0) {
        const groups = groupByGeneration(loadedRuns);
        openRun(groups[0].runs[0].run_id);
      }
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchRuns, openRun]);

  const handlePrune = async () => {
    if (!window.confirm("Delete all recorded runs older than 7 days?")) {
      return;
    }
    setIsPruning(true);
    try {
      if (!scope || !store) throw new Error('Connect to manage saved runs.');
      const expired = runs.filter(r=>Date.parse(r.created_at)<Date.now()-7*86400000);
      for (const run of expired) {scope.signal.throwIfAborted();await store.remove(run.run_id);}
      toast.success(`Pruned ${expired.length} run(s).`);
      const refreshed = await fetchRuns();
      if (
        selectedRunId &&
        !refreshed.some((run) => run.run_id === selectedRunId)
      ) {
        setSelectedRunId(null);
        setDetail(null);
      }
    } catch (error) {
      console.error("Error pruning agent runs", error);
      toast.error("Failed to prune runs.");
    } finally {
      setIsPruning(false);
    }
  };

  const selectedRun = detail?.run ?? null;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-zinc-950 text-white">
      <div className="shrink-0">
        <EvalNavigation />
      </div>
      <div className="mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 flex-col gap-2 px-4 py-2">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/80 px-4 py-2">
          <div className="flex min-w-0 items-baseline gap-3">
            <h1 className="text-base font-semibold tracking-tight">
              Agent Runs
            </h1>
            {runsDirectory && (
              <span
                className="hidden truncate font-mono text-[11px] text-zinc-500 md:inline"
                title={runsDirectory}
              >
                {runsDirectory}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono text-zinc-400">
              {formatBytes(totalSizeBytes)}
            </span>
            <button
              onClick={handlePrune}
              disabled={isPruning}
              className="rounded-md border border-red-800 bg-red-950/60 px-2 py-1 text-red-200 transition-colors hover:bg-red-900/60 disabled:opacity-50"
            >
              {isPruning ? "Pruning…" : "Prune >7d"}
            </button>
          </div>
        </div>

        <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[340px_minmax(0,1fr)]">
          <section className="min-h-0 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-900/60 p-2">
            <div className="px-2 py-1 text-xs uppercase tracking-wide text-zinc-500">
              {isLoadingList
                ? "Loading…"
                : `${generationGroups.length} generation${
                    generationGroups.length === 1 ? "" : "s"
                  } · ${runs.length} run${runs.length === 1 ? "" : "s"}`}
            </div>
            {!isLoadingList && !scope && (
              <p className="px-2 py-4 text-sm text-zinc-400">
                Connect to your PC to view recorded agent runs.
              </p>
            )}
            {!isLoadingList && scope && runs.length === 0 && (
              <p className="px-2 py-4 text-sm text-zinc-400">
                No recorded runs yet. Enable run diagnostics in Settings or Run Evals before generating.
              </p>
            )}
            {generationGroups.map((group) => (
              <div
                key={group.generationId}
                className="mb-2 rounded-xl border border-zinc-800 bg-zinc-950/50 px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full border border-zinc-600 bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-200">
                    {group.entryPoint}
                  </span>
                  <span className="text-[11px] text-zinc-500">
                    {formatTimestamp(group.createdAt)}
                  </span>
                  <span
                    className="font-mono text-[11px] font-medium text-emerald-400"
                    title="Total cost across all variants"
                  >
                    {formatCost(group.costUsd)}
                  </span>
                </div>
                <div className="mt-2 flex flex-col gap-1">
                  {group.runs.map((run) => (
                    <div
                      key={run.run_id}
                      onClick={() => openRun(run.run_id)}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-xs transition-colors ${
                        run.run_id === selectedRunId
                          ? "border-blue-600 bg-blue-950/60 text-blue-100"
                          : "border-zinc-700 text-zinc-300 hover:bg-zinc-800"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${statusDotClass(
                          run.status
                        )}`}
                      />
                      <span className="shrink-0 font-mono text-zinc-500">
                        v{run.variant_index}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-mono">
                        {run.model ?? "unknown"}
                      </span>
                      <span className="shrink-0 font-mono text-zinc-500">
                        {formatMs(run.total_duration_ms)}
                      </span>

                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>

          <section className="min-h-0 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
            {!selectedRunId && (
              <p className="py-8 text-center text-sm text-zinc-400">
                Select a run to inspect it.
              </p>
            )}
            {selectedRunId && isLoadingDetail && (
              <p className="py-8 text-center text-sm text-zinc-400">
                Loading run…
              </p>
            )}
            {selectedRunId && !isLoadingDetail && detail && selectedRun && (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {selectedRun.provider && (
                    <span
                      className={`rounded-full border px-2 py-0.5 ${providerBadgeClass(
                        selectedRun.provider
                      )}`}
                    >
                      {selectedRun.provider}
                    </span>
                  )}
                  <span className="font-mono text-sm text-zinc-100">
                    {selectedRun.model}
                  </span>
                  <span className="font-mono text-[11px] text-zinc-500">
                    {selectedRun.stack} · {selectedRun.generation_type} · v
                    {selectedRun.variant_index} ·{" "}
                    {formatTimestamp(selectedRun.created_at)}
                  </span>
                  <button
                    disabled={!detail.html}
                    onClick={()=>openIsolatedPreview(detail.html)}
                    className="ml-auto flex items-center gap-1.5 rounded-md border border-zinc-700 px-2 py-1 text-zinc-300 transition-colors hover:bg-zinc-800"
                  >
                    <BsBoxArrowUpRight /> Open HTML
                  </button>
                </div>

                {selectedRun.status === "failed" && (
                  <div className="rounded-lg border border-red-900 bg-red-950/40 px-2.5 py-1.5 font-mono text-xs text-red-200">
                    {selectedRun.error ?? "Run failed"}
                  </div>
                )}

                <SummaryStats run={selectedRun} />

                <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 pb-2 text-xs">
                  {(["timeline", "output", "raw"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      className={`rounded-md px-2.5 py-1 capitalize transition-colors ${
                        activeTab === tab
                          ? "bg-zinc-800 text-zinc-100"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {tab === "raw" ? "Raw events" : tab}
                    </button>
                  ))}
                  {activeTab === "timeline" && (
                    <>
                      <div className="mx-1 h-4 w-px bg-zinc-800" />
                      <div className="flex overflow-hidden rounded-md border border-zinc-700">
                        {(["readable", "raw"] as const).map((mode) => (
                          <button
                            key={mode}
                            onClick={() => setViewMode(mode)}
                            className={`px-2.5 py-1 capitalize transition-colors ${
                              viewMode === mode
                                ? "bg-zinc-700 text-zinc-100"
                                : "text-zinc-400 hover:text-zinc-200"
                            }`}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                      <div className="flex overflow-hidden rounded-md border border-zinc-700">
                        {(
                          [
                            ["expand", "Expanded"],
                            ["best", "Best"],
                            ["collapse", "Collapsed"],
                          ] as [ExpandMode, string][]
                        ).map(([mode, label]) => (
                          <button
                            key={mode}
                            title={
                              mode === "best"
                                ? "Everything open except create_file / edit_file"
                                : undefined
                            }
                            onClick={() =>
                              setExpandSignal((s) => ({
                                mode,
                                version: s.version + 1,
                              }))
                            }
                            className={`px-2.5 py-1 transition-colors ${
                              expandSignal.mode === mode
                                ? "bg-zinc-700 text-zinc-100"
                                : "text-zinc-400 hover:text-zinc-200"
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <label className="ml-auto flex items-center gap-1.5 text-zinc-400">
                        <input
                          type="checkbox"
                          checked={includeDeltas}
                          onChange={(e) =>
                            openRun(selectedRunId, e.target.checked)
                          }
                        />
                        stream deltas
                      </label>
                    </>
                  )}
                </div>

                {activeTab === "timeline" && (
                  <LightboxProvider>
                    <AgentRunTimeline
                      key={`${selectedRunId}-${viewMode}`}
                      events={detail.events}
                      viewMode={viewMode}
                      expandSignal={expandSignal}
                    />
                  </LightboxProvider>
                )}
                {activeTab === "output" && (
                  <iframe
                    title="Captured final output" sandbox="allow-scripts"
                    srcDoc={detail.html}
                    className="h-[75vh] w-full rounded-xl border border-zinc-800 bg-white"
                  />
                )}
                {activeTab === "raw" && (
                  <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-zinc-950 p-3 text-xs text-zinc-300">
                    {JSON.stringify(detail.events, null, 2)}
                  </pre>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export default AgentRunsPage;
