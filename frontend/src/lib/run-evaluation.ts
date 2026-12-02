import type { NimiAppScope } from "@nimiplatform/kit/auth/app";
import type { NimiAIConfigRecord } from "@nimiplatform/sdk/ai";
import { generateCode } from "../generateCode";
import { EditorTheme } from "../types";
import type { Stack } from "./stacks";
import type { evaluationData, EvalInput, EvalResult, EvalSession } from "./evaluations";

export interface EvalTask { config: NimiAIConfigRecord; input: EvalInput }
type ResultStore = Pick<ReturnType<typeof evaluationData>["results"], "write">;

export function planEvalTasks(tasks: EvalTask[], sessionId: string, stack: Stack, history: EvalResult[]) {
  const pending: EvalTask[] = [];
  let completed = 0, unconfirmed = 0;
  for (const task of tasks) {
    const attempts = history.filter(r => r.sessionId === sessionId && r.stack === stack &&
      r.configRef === task.config.configRef && r.revision === task.config.revision && r.filename === task.input.filename);
    if (attempts.some(r => r.status === "completed")) completed++;
    else if (attempts.some(r => r.status === "unconfirmed" || r.status === "failed" || r.status === "cancelled")) unconfirmed++;
    else pending.push(task);
  }
  return { pending, completed, unconfirmed };
}

interface EvalOptions {
  session: EvalSession;
  stack: Stack;
  batchId: string;
  recordDiagnostics: boolean;
  imageTools: boolean;
  onJournalError: (error: string) => void;
}
export async function runEvalTask(scope: NimiAppScope, signal: AbortSignal, store: ResultStore,
  {config,input}: EvalTask, {session,stack,batchId,recordDiagnostics,imageTools,onJournalError}: EvalOptions) {
  signal.throwIfAborted();
  const start = Date.now();
  const result: EvalResult = {
    id:crypto.randomUUID(), sessionId:session.session_id, setId:session.setId, batchId,
    configRef:config.configRef, revision:config.revision, model:config.name, stack, filename:input.filename,
    created_at:new Date(start).toISOString(), status:"unconfirmed", error:null, html:"", total_duration_ms:null, journalId:null,
  };
  // A closed Host or lost connection leaves a visible attempt without claiming a model outcome.
  await store.write(result,null);
  let html = "", complete = false, unknown = false;
  if (!signal.aborted) {
    await generateCode(scope,signal,{
      generationType:"create", inputMode:input.image_url ? "image":"text",
      prompt:{text:input.brief ?? "", images:input.image_url ? [input.image_url]:[]},
      recordRuns:recordDiagnostics, isImageGenerationEnabled:imageTools, editorTheme:EditorTheme.COBALT,
      generatedCodeConfig:stack, selectedDesignSystemId:null, isTermOfServiceAccepted:false,
    },{
      onSetCode:code => {html=code;}, onVariantComplete:() => {complete=true;},
      onVariantModels:labels => {result.model=labels[0];}, onVariantError:(_index,reason,outcomeUnconfirmed) => {result.error=reason;unknown=Boolean(outcomeUnconfirmed);},
      onCancel:(_reason,message) => {result.error ??= message || "Generation stopped.";},
      onJournalSaved:id => {result.journalId=id;}, onJournalError,
    },config);
  }
  scope.signal.throwIfAborted();
  result.total_duration_ms = Date.now()-start;
  result.status = complete ? "completed" : signal.aborted ? "cancelled" : unknown ? "unconfirmed" : "failed";
  result.html = result.status === "completed" ? html : "";
  await store.write(result);
  return result;
}
