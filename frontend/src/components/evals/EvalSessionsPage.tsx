import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { useNavigate } from "react-router-dom";
import { BsBoxArrowUpRight, BsGripVertical } from "react-icons/bs";

import type { NimiAppScope } from "@nimiplatform/kit/auth/app";
import { evaluationData, type EvalSet, type EvalSession, type MatrixRun, type MatrixCell, type SessionMatrix } from "../../lib/evaluations";
import { openIsolatedPreview } from "../preview/open-preview";
import EvalNavigation from "./EvalNavigation";
import { formatCost, formatMs, formatTimestamp } from "./report-format";

function statusDotClass(status: string): string {
  if (status === "completed") return "bg-emerald-400";
  if (status === "failed") return "bg-red-400";
  return "bg-amber-400";
}

function CellFace({
  runs,
  onOpenRun,
}: {
  runs: MatrixRun[];
  onOpenRun: (run: MatrixRun) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const newest = runs[0];
  if (!newest) return null;

  return (
    <div className="flex flex-col gap-1">
      <div
        onClick={() => onOpenRun(newest)}
        className={`group flex cursor-pointer items-center gap-1.5 rounded-md border px-1.5 py-1 transition-colors hover:bg-zinc-800 ${
          newest.status === "failed"
            ? "border-red-900 bg-red-950/30"
            : "border-zinc-700 bg-zinc-950/60"
        } `}
        title={`${newest.status} · ${formatTimestamp(newest.created_at)}`}
      >
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${statusDotClass(
            newest.status
          )}`}
        />
        <span className="font-mono text-[11px] text-zinc-300">
          {formatMs(newest.total_duration_ms)}
        </span>
        <span className="font-mono text-[11px] text-emerald-400">
          {formatCost(newest.total_cost_usd)}
        </span>
        {newest.source === "ui" && (
          <span className="rounded bg-amber-900/60 px-1 text-[10px] font-medium text-amber-200">
            UI
          </span>
        )}
        {runs.length > 1 && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(!expanded);
            }}
            className="rounded bg-zinc-800 px-1 text-[10px] text-zinc-400 hover:text-zinc-100"
            title="Show all attempts"
          >
            ×{runs.length}
          </button>
        )}
        <span className="text-[11px] text-zinc-300">{newest.status}</span>
        {newest.html && <button
          onClick={e => {e.stopPropagation();openIsolatedPreview(newest.html);}}
          title="Open captured HTML" className="ml-auto rounded p-1"
        ><BsBoxArrowUpRight /></button>}
      </div>
      {expanded &&
        runs.slice(1).map((run) => (
          <div
            key={run.run_id}
            onClick={() => onOpenRun(run)}
            className="flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-800 px-1.5 py-0.5 opacity-70 hover:bg-zinc-800"
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDotClass(
                run.status
              )}`}
            />
            <span className="font-mono text-[10px] text-zinc-400">
              {formatMs(run.total_duration_ms)} ·{" "}
              {formatCost(run.total_cost_usd)}
              {run.source === "ui" ? " · UI" : ""}
            </span>
          </div>
        ))}
    </div>
  );
}

function EvalSessionsPage({scope}:{scope:NimiAppScope|null}) {
  const data = useMemo(() => scope && evaluationData(scope), [scope]);
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<EvalSession[]>([]);
  const [sets, setSets] = useState<EvalSet[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null
  );
  const [matrix, setMatrix] = useState<SessionMatrix | null>(null);
  const [isLoadingMatrix, setIsLoadingMatrix] = useState(false);
  const [newSessionSet, setNewSessionSet] = useState("");
  const [newSessionName, setNewSessionName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState("");
  const [retryTick, setRetryTick] = useState(0);
  const [editingNotesModel, setEditingNotesModel] = useState<string | null>(
    null
  );
  const [notesDraft, setNotesDraft] = useState("");
  const [dragModel, setDragModel] = useState<string | null>(null);
  const [dragOverModel, setDragOverModel] = useState<string | null>(null);

  const cellsByKey = useMemo(() => {
    const map = new Map<string, MatrixCell>();
    for (const cell of matrix?.cells ?? []) {
      map.set(`${cell.filename}|${cell.model}`, cell);
    }
    return map;
  }, [matrix]);

  // Images with outputs float to the top: most models covered first, then
  // most total runs, then filename for a stable order.
  const sortedRows = useMemo(() => {
    if (!matrix) return [];
    const coverage = new Map<string, { models: number; runs: number }>();
    for (const cell of matrix.cells) {
      const entry = coverage.get(cell.filename) ?? { models: 0, runs: 0 };
      if (cell.runs.length > 0) entry.models += 1;
      entry.runs += cell.runs.length;
      coverage.set(cell.filename, entry);
    }
    return [...matrix.rows].sort((a, b) => {
      const ca = coverage.get(a.filename) ?? { models: 0, runs: 0 };
      const cb = coverage.get(b.filename) ?? { models: 0, runs: 0 };
      if (cb.models !== ca.models) return cb.models - ca.models;
      if (cb.runs !== ca.runs) return cb.runs - ca.runs;
      return a.filename.localeCompare(b.filename);
    });
  }, [matrix]);

  useEffect(() => {
    let live=true;
    if (!data || !scope) return;
    Promise.all([data.sets.list(),data.listSessions()]).then(([loaded,sessions]) => {
      if (!live || scope.signal.aborted) return;
      setSets(loaded);setSessions(sessions);setError("");
      setNewSessionSet(prev => prev || loaded[0]?.id || "");
      setSelectedSessionId(prev => prev || sessions.find(s => s.is_active)?.session_id || null);
    }).catch(err => {if(live)setError(String(err));});
    return () => {live=false;};
  },[scope,data,retryTick]);
  useEffect(() => {
    let live=true;
    if (!data || !selectedSessionId) return;
    setMatrix(null);setIsLoadingMatrix(true);
    data.matrix(selectedSessionId).then(value => {if(live)setMatrix(value);})
      .catch(err => {if(live)setError(String(err));}).finally(() => {if(live)setIsLoadingMatrix(false);});
    return () => {live=false;};
  },[data,selectedSessionId,retryTick]);
  async function handleActivate(id: string) {
    if (!data) return;
    try {await data.updateSession(id,{activate:true});setRetryTick(n => n+1);}
    catch(err) {setError(String(err));}
  }
  async function handleCreate() {
    const set=sets.find(s => s.id===newSessionSet);
    if (!data || !set) return;
    setIsCreating(true);
    try {
      const session=await data.createSession(set,newSessionName);
      setNewSessionName("");setSelectedSessionId(session.session_id);setRetryTick(n => n+1);
    } catch(err) {setError(String(err));} finally {setIsCreating(false);}
  }
  function openRun(run:MatrixRun) {
    if (run.journalId) navigate(`/evals/agent-runs?run=${encodeURIComponent(run.journalId)}`);
    else if (run.html) openIsolatedPreview(run.html);
    else toast(run.error || "The result of this request is unconfirmed. Check before submitting it again.");
  }
  async function saveOrder(order:string[]) {
    if (!data || !selectedSessionId) return;
    try {await data.updateSession(selectedSessionId,{order});setRetryTick(n => n+1);}
    catch(err) {setError(String(err));}
  }

  const handleColumnDrop = (target: string) => {
    if (!matrix || !dragModel || dragModel === target) return;
    const dragIndex = matrix.models.indexOf(dragModel);
    const targetIndex = matrix.models.indexOf(target);
    if (dragIndex < 0 || targetIndex < 0) return;
    const reordered = matrix.models.filter((m) => m !== dragModel);
    // Dragging rightwards drops after the target, leftwards before it.
    const insertAt =
      dragIndex < targetIndex
        ? reordered.indexOf(target) + 1
        : reordered.indexOf(target);
    reordered.splice(insertAt, 0, dragModel);
    void saveOrder(reordered);
  };

  const saveNotes = async (model: string) => {
    if (!data || !selectedSessionId) return;
    try {
      await data.updateSession(selectedSessionId,{note:{model,value:notesDraft.trim()}});
      setEditingNotesModel(null);setRetryTick(n => n+1);
    } catch(err) {setError(String(err));}
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-zinc-950 text-white">
      <div className="shrink-0">
        <EvalNavigation />
      </div>
      <div className="mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 flex-col gap-2 px-4 py-2">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/80 px-4 py-2">
          <h1 className="text-base font-semibold tracking-tight">
            Eval Sessions
          </h1>
          <div className="flex items-center gap-2 text-xs">
            <select
              value={newSessionSet}
              onChange={(e) => setNewSessionSet(e.target.value)}
              className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-200"
            >
              {sets.length === 0 && <option value="">No sets found</option>}
              {sets.map((set) => (
                <option key={set.id} value={set.id}>
                  {set.name} ({set.filenames.length})
                </option>
              ))}
            </select>
            <input
              value={newSessionName}
              onChange={(e) => setNewSessionName(e.target.value)}
              placeholder="Session name (optional)"
              className="w-44 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-200 placeholder:text-zinc-600"
            />
            <button
              onClick={handleCreate}
              disabled={!data || isCreating || !newSessionSet}
              className="rounded-md border border-emerald-800 bg-emerald-950/60 px-2.5 py-1 text-emerald-200 transition-colors hover:bg-emerald-900/60 disabled:opacity-50"
            >
              {isCreating ? "Starting…" : "New session"}
            </button>
          </div>
        </div>

        <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[300px_minmax(0,1fr)]">
          <section className="min-h-0 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-900/60 p-2">
            <div className="px-2 py-1 text-xs uppercase tracking-wide text-zinc-500">
              {sessions.length} session{sessions.length === 1 ? "" : "s"}
            </div>
            {(!data || error) && <p role="alert" className="p-2 text-sm text-amber-300">{error || "Reconnect to load saved evaluations."}</p>}
            <button className="p-2 text-xs underline" disabled={!data} onClick={() => setRetryTick(n => n+1)}>Refresh</button>
            {data && !error && sessions.length === 0 && (
              <p className="px-2 py-4 text-sm text-zinc-400">
                No sessions yet. Pick a set above and start one, or just run
                evals with a set — a session is created automatically.
              </p>
            )}
            {sessions.map((session) => (
              <div
                key={session.session_id}
                onClick={() => setSelectedSessionId(session.session_id)}
                className={`mb-1.5 cursor-pointer rounded-lg border px-2.5 py-2 transition-colors ${
                  session.session_id === selectedSessionId
                    ? "border-blue-600 bg-blue-950/50"
                    : "border-zinc-800 bg-zinc-950/50 hover:bg-zinc-800/60"
                }`}
              >
                <div className="flex items-center gap-2">
                  {session.is_active && (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full bg-emerald-400"
                      title="Active session"
                    />
                  )}
                  <span className="min-w-0 flex-1 truncate text-xs text-zinc-100">
                    {session.name}
                  </span>
                  {!session.is_active && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleActivate(session.session_id);
                      }}
                      className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-700 hover:text-zinc-100"
                    >
                      Activate
                    </button>
                  )}
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                  <span className="rounded-full border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-zinc-300">
                    {session.eval_set}
                  </span>
                  <span>{formatTimestamp(session.created_at)}</span>
                </div>
              </div>
            ))}
          </section>

          <section className="min-h-0 overflow-auto rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
            {!selectedSessionId && (
              <p className="py-8 text-center text-sm text-zinc-400">
                Select a session to see its matrix.
              </p>
            )}
            {isLoadingMatrix && (
              <p className="py-8 text-center text-sm text-zinc-400">
                Loading matrix…
              </p>
            )}
            {!isLoadingMatrix && matrix && (
              <div className="flex flex-col gap-2">
                {matrix.models.length === 0 && matrix.rows.length > 0 && (
                  <p className="py-2 text-center text-xs text-zinc-500">
                    No runs in this session yet — run evals with this set and
                    cells will appear here.
                  </p>
                )}
                {matrix.rows.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full border-separate border-spacing-1">
                      <thead>
                        <tr>
                          <th className="sticky left-0 z-10 bg-zinc-900/95 px-2 py-1 text-left text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                            Image
                          </th>
                          {matrix.models.map((model) => (
                            <th
                              key={model}
                              onDragOver={(e) => {
                                e.preventDefault();
                                if (dragModel && dragModel !== model) {
                                  setDragOverModel(model);
                                }
                              }}
                              onDragLeave={() =>
                                setDragOverModel((current) =>
                                  current === model ? null : current
                                )
                              }
                              onDrop={(e) => {
                                e.preventDefault();
                                handleColumnDrop(model);
                                setDragModel(null);
                                setDragOverModel(null);
                              }}
                              className={`group/col min-w-[140px] px-2 py-1 text-left align-top font-mono text-[11px] font-normal text-zinc-400 transition-colors ${
                                dragOverModel === model
                                  ? "rounded-md bg-blue-950/60 ring-1 ring-blue-600"
                                  : ""
                              } ${dragModel === model ? "opacity-40" : ""}`}
                              title={model}
                            >
                              <div
                                draggable
                                onDragStart={(e) => {
                                  e.dataTransfer.effectAllowed = "move";
                                  e.dataTransfer.setData("text/plain", model);
                                  setDragModel(model);
                                }}
                                onDragEnd={() => {
                                  setDragModel(null);
                                  setDragOverModel(null);
                                }}
                                className="flex cursor-grab items-start gap-1 active:cursor-grabbing"
                              >
                                <BsGripVertical className="mt-0.5 shrink-0 text-zinc-600 opacity-0 transition-opacity group-hover/col:opacity-100" />
                                <span className="min-w-0 flex-1">{model}</span>
                              </div>
                              {editingNotesModel === model ? (
                                <input
                                  autoFocus
                                  value={notesDraft}
                                  onChange={(e) =>
                                    setNotesDraft(e.target.value)
                                  }
                                  onBlur={() => void saveNotes(model)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      void saveNotes(model);
                                    } else if (e.key === "Escape") {
                                      setEditingNotesModel(null);
                                    }
                                  }}
                                  placeholder="Notes for this model…"
                                  className="mt-1 w-full rounded border border-zinc-600 bg-zinc-950 px-1.5 py-0.5 font-sans text-[11px] text-zinc-200 placeholder:text-zinc-600"
                                />
                              ) : (
                                <button
                                  onClick={() => {
                                    setEditingNotesModel(model);
                                    setNotesDraft(
                                      matrix.model_notes[model] ?? ""
                                    );
                                  }}
                                  title="Click to edit notes"
                                  className={`mt-1 block w-full truncate rounded px-1 py-0.5 text-left font-sans text-[11px] transition-colors hover:bg-zinc-800 ${
                                    matrix.model_notes[model]
                                      ? "text-amber-200/90"
                                      : "text-zinc-600 opacity-0 group-hover/col:opacity-100"
                                  }`}
                                >
                                  {matrix.model_notes[model] || "+ add note"}
                                </button>
                              )}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {sortedRows.map((row) => (
                          <tr key={row.filename}>
                            <td className="sticky left-0 z-10 bg-zinc-900/95 px-2 py-1">
                              {row.image_url ? (
                                <div className="flex items-center gap-2">
                                  <img
                                    src={row.image_url}
                                    alt={row.filename}
                                    className="h-12 w-16 rounded border border-zinc-800 bg-zinc-800 object-cover"
                                    loading="lazy"
                                  />
                                  <span className="max-w-[160px] truncate font-mono text-[11px] text-zinc-300">
                                    {row.filename}
                                  </span>
                                  <a
                                    href={row.image_url} download={row.filename}
                                    target="_blank"
                                    rel="noreferrer"
                                    title="Download reference image"
                                    className="shrink-0 rounded p-1 text-zinc-600 hover:bg-zinc-700 hover:text-zinc-200"
                                  >
                                    <BsBoxArrowUpRight className="text-[11px]" />
                                  </a>
                                </div>
                              ) : (
                                <div
                                  className="max-w-[220px]"
                                  title={row.brief ?? row.filename}
                                >
                                  <div className="truncate text-[11px] font-medium text-zinc-200">
                                    {row.title ?? row.filename}
                                  </div>
                                  <div className="line-clamp-2 text-[10px] leading-tight text-zinc-500">
                                    {row.brief}
                                  </div>
                                </div>
                              )}
                            </td>
                            {matrix.models.map((model) => {
                              const cell = cellsByKey.get(
                                `${row.filename}|${model}`
                              );
                              return (
                                <td
                                  key={model}
                                  className="min-w-[140px] px-1 py-1 align-top"
                                >
                                  {cell ? (
                                    <CellFace
                                      runs={cell.runs}
                                      onOpenRun={openRun}
                                    />
                                  ) : (
                                    <div className="rounded-md border border-dashed border-zinc-800 px-1.5 py-1.5 text-center text-[10px] text-zinc-700">
                                      —
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export default EvalSessionsPage;
