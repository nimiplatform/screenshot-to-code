import { z } from "zod";
import type { NimiAppScope } from "@nimiplatform/app-shell";
import { createAppRecordStore } from "./record-store";
import { blobToBase64DataUrl } from "../components/recording/utils";
import { runRecords } from "./run-journal";
import { Stack } from "./stacks";

const uuid = z.uuid();
const setSchema = z.object({ id: uuid, name: z.string().min(1), filenames: z.array(z.string()).nonempty() });
const rowSchema = z.object({
  id: z.string(), filename: z.string(), title: z.string(), brief: z.string().nullable(),
  tests: z.string(), image_url: z.string().regex(/^data:image\/(png|webp|jpeg|gif);base64,/).nullable(),
  sha256: z.string().nullable(),
});
const sessionSchema = z.object({
  session_id: uuid, name: z.string(), setId: uuid, eval_set: z.string(), created_at: z.iso.datetime(),
  order: z.array(z.string()), notes: z.record(z.string(), z.string()),
});
const sessionsSchema = z.object({ id: z.literal("sessions"), active: uuid, items: z.array(sessionSchema) });
const resultSchema = z.object({
  id: uuid, sessionId: uuid, setId: uuid, filename: z.string(), batchId: uuid,
  slotId: z.string(), revision: z.string(), model: z.string(), stack: z.enum(Stack),
  created_at: z.iso.datetime(), status: z.enum(["completed", "failed", "cancelled", "unconfirmed"]),
  html: z.string(), error: z.string().nullable(), total_duration_ms: z.number().nonnegative().nullable(), journalId: uuid.nullable(),
});
const briefsSchema = z.object({
  display_name: z.string().optional(),
  briefs: z.array(z.object({ id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
    title: z.string().optional(), brief: z.string().trim().min(1), tests: z.string().default("") })).nonempty(),
});

export type EvalSet = z.infer<typeof setSchema>;
export type EvalInput = z.infer<typeof rowSchema>;
export type EvalSession = z.infer<typeof sessionSchema> & { is_active: boolean };
export type EvalResult = z.infer<typeof resultSchema>;
export type MatrixRun = Pick<EvalResult, "status" | "created_at" | "total_duration_ms" | "html" | "error" | "journalId"> & {
  run_id: string; source: "eval" | "ui"; total_cost_usd: number | null;
};
export type MatrixCell = { filename: string; model: string; runs: MatrixRun[] };
export type SessionMatrix = {
  session: EvalSession; rows: EvalInput[]; models: string[]; default_models: string[];
  model_notes: Record<string, string>; cells: MatrixCell[];
};
export async function inputDigest(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
export async function importEvalInputs(files: File[]) {
  if (!files.length) throw new Error("Choose screenshots or a briefs.json file.");
  if (files.length === 1 && files[0].name.toLowerCase().endsWith(".json")) {
    const { display_name, briefs } = briefsSchema.parse(JSON.parse(await files[0].text()));
    return { name: display_name || files[0].name, rows: briefs.map(b => ({
      id: crypto.randomUUID(), filename: b.id, title: b.title || b.id, brief: b.brief,
      tests: b.tests, image_url: null, sha256: null,
    })) };
  }
  const rows = await Promise.all(files.map(async f => {
    if (!["image/png","image/jpeg","image/webp","image/gif"].includes(f.type)) {
      throw new Error(`Unsupported image ${f.name}. Choose PNG, JPEG, WebP or GIF.`);
    }
    return { id: crypto.randomUUID(), filename: f.name, title: f.name, brief: null, tests: "",
      image_url: await blobToBase64DataUrl(f), sha256: await inputDigest(await f.arrayBuffer()) };
  }));
  return { name: files[0].name.replace(/\.[^.]+$/, ""), rows };
}

export function outputGroupKey(result: EvalResult) {
  return JSON.stringify([result.batchId, result.slotId]);
}
export function commonOutputs(keys: string[], results: EvalResult[], rows: EvalInput[]) {
  if (!keys.length || new Set(keys).size !== keys.length) throw new Error("Choose distinct result groups.");
  const groups = keys.map(key => results.filter(r => r.status === "completed" && outputGroupKey(r) === key));
  if (groups.some(group => !group.length)) throw new Error("A selected group has no completed outputs.");
  if (groups.some(group => group[0].setId !== groups[0][0].setId)) throw new Error("Choose groups generated from the same input set.");
  return { labels: groups.map(g => g[0].model), inputs: rows.flatMap(row => {
    const outputs = groups.map(group => group.find(r => r.filename === row.filename)?.html);
    if (outputs.some(html => html === undefined)) return [];
    return [{ filename: row.filename, image: row.image_url, brief: row.brief, outputs: outputs as string[] }];
  }) };
}

export function evaluationData(scope: NimiAppScope) {
  const assets = scope.client.storage.assets;
  const sets = createAppRecordStore(assets, "eval-sets", value => setSchema.parse(value));
  const inputs = (setId: string) => createAppRecordStore(assets, `eval-inputs/${setId}`, value => rowSchema.parse(value));
  const catalog = createAppRecordStore(assets, "eval-library", value => sessionsSchema.parse(value));
  const results = createAppRecordStore(assets, "eval-results", value => resultSchema.parse(value));
  async function readRows(setId: string) {
    const [set, rows] = await Promise.all([sets.read(setId), inputs(setId).list()]);
    if (!set || rows.length !== set.filenames.length || set.filenames.some(name => !rows.some(row => row.filename === name))) {
      throw new Error("This evaluation set is missing input data.");
    }
    return rows.sort((a,b) => a.filename.localeCompare(b.filename));
  }
  async function listSessions() {
    const data = await catalog.read("sessions");
    return data?.items.map(s => ({ ...s, is_active: s.session_id === data.active })) ?? [];
  }
  async function updateSession(id: string, edit: {activate?: boolean; order?: string[]; note?: {model:string; value:string}}) {
    const version = await catalog.readVersion("sessions");
    if (!version?.record.items.some(s => s.session_id === id)) throw new Error("The session no longer exists.");
    const next = version.record.items.map(s => s.session_id !== id ? s : { ...s, order: edit.order ?? s.order,
      notes: edit.note ? { ...s.notes, [edit.note.model]: edit.note.value } : s.notes });
    await catalog.write({ ...version.record, active: edit.activate ? id : version.record.active, items: next }, version.sha256);
  }
  return {
    sets, results, listSessions, readRows, updateSession,
    async saveSet(name: string, rows: EvalInput[]) {
      const filenames = rows.map(row => row.filename);
      if (new Set(filenames).size !== filenames.length) throw new Error("Each input needs a unique filename or brief ID.");
      const set = setSchema.parse({id:crypto.randomUUID(), name:name.trim(), filenames});
      const store = inputs(set.id);
      const written: string[] = [];
      try {
        for (const row of rows) { await store.write(row, null); written.push(row.id); }
        await sets.write(set, null);
      } catch (error) {
        await Promise.allSettled(written.map(id => store.remove(id)));
        throw error;
      }
      return set;
    },
    async createSession(set: EvalSet, name?: string) {
      const version = await catalog.readVersion("sessions");
      const session = {session_id:crypto.randomUUID(), name:name?.trim() || `${set.name} · ${new Date().toLocaleString()}`,
        created_at:new Date().toISOString(), setId:set.id, eval_set:set.name, order:[], notes:{}};
      await catalog.write({id:"sessions", active:session.session_id, items:[session,...(version?.record.items ?? [])]}, version?.sha256 ?? null);
      return {...session,is_active:true};
    },
    async matrix(id: string):Promise<SessionMatrix> {
      const session = (await listSessions()).find(s => s.session_id === id);
      if (!session) throw new Error("Session not found.");
      const [rows, attempts, journals, defaultConfig] = await Promise.all([
        readRows(session.setId), results.list(), runRecords(scope).list(), scope.client.aiConfig.get({ slotId: "main" }),
      ]);
      const cells = new Map<string,MatrixCell>();
      const defaults = new Set<string>();
      const defaultSlotId = defaultConfig.record?.slotId ?? "main";
      function add(filename: string, model: string, slotId: string|undefined, run: MatrixRun) {
        const key = JSON.stringify([filename,model]);
        const cell = cells.get(key) ?? {filename,model,runs:[]};
        cell.runs.push(run); cells.set(key, cell);
        if (slotId && slotId === defaultSlotId) defaults.add(model);
      }
      for (const r of attempts.filter(r => r.sessionId === id)) add(r.filename,r.model,r.slotId,
        { ...r, run_id:r.id, source:"eval", total_cost_usd:null });
      for (const {run, html} of journals) {
        if (run.entry_point !== "editor" || !run.input_image_sha256 || run.created_at < session.created_at) continue;
        for (const row of rows.filter(input => input.sha256 === run.input_image_sha256)) {
          add(row.filename,run.model,run.slot_id,{...run,source:"ui",html,journalId:run.run_id});
        }
      }
      for (const cell of cells.values()) cell.runs.sort((a,b) => b.created_at.localeCompare(a.created_at));
      const models = [...new Set([...cells.values()].map(cell => cell.model))].sort();
      return {session, rows, model_notes:session.notes, cells:[...cells.values()], default_models:[...defaults],
        models:[...session.order.filter(m => models.includes(m)), ...models.filter(m => !session.order.includes(m))]};
    },
    async outputGroups() {
      const complete = (await results.list()).filter(r => r.status === "completed").sort((a,b) => b.created_at.localeCompare(a.created_at));
      return [...new Map(complete.map(r => [outputGroupKey(r), { key:outputGroupKey(r),
        label:`${r.model} · ${r.stack} · ${new Date(r.created_at).toLocaleString()}` }])).values()];
    },
    async compareGroups(keys: string[]) {
      const all = await results.list();
      const first = all.find(r => outputGroupKey(r) === keys[0]);
      if (!first) throw new Error("Select a group with completed outputs.");
      return commonOutputs(keys, all, await readRows(first.setId));
    },
  };
}
