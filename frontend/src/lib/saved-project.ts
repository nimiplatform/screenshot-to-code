import { z } from 'zod';
import { createAppRecordStore } from './record-store';
import type { NimiAppScope } from '@nimiplatform/app-shell';
import { useAppStore } from '../store/app-store';
import { useProjectStore } from '../store/project-store';
import { AppState } from '../types';

const strings = z.array(z.string());
const key = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).refine(s => !Object.hasOwn(Object.prototype, s));
const prompt = z.object({ extractAssets:z.boolean().optional(), text: z.string(), fullText: z.string().optional(), images: strings, videos: strings.optional(), selectedElementHtml: z.string().optional() });
const time = z.number().nonnegative();
const event = z.object({ id: z.string(), type: z.enum(['thinking','assistant','tool']), status: z.enum(['running','complete','error']), content: z.string().optional(), toolName: z.string().optional(), input: z.json().optional(), output: z.json().optional(), startedAt: time, endedAt: time.optional() });
const selection = z.object({
  slotId: z.enum(['main', 'compare']), revision: z.string().min(1),
  localLoadoutRef: z.string().optional(), localLoadoutRevision: z.string().optional(),
});
const variant = z.object({ code: z.string(), history: z.array(z.object({ role: z.enum(['user','assistant']), text: z.string(), imageAssetIds: strings, videoAssetIds: strings })), status: z.enum(['complete','cancelled','error']).optional(), requestStartedAt: time.optional(), completedAt: time.optional(), thinkingStartTime: time.optional(), thinkingDuration: time.optional(), thinking: z.string().optional(), model: z.string().optional(), selection: selection.optional(), errorMessage: z.string().optional(), agentEvents: z.array(event).optional() });
const base = z.object({ hash: key, parentHash: key.nullable(), dateCreated: z.iso.datetime(), isCommitted: z.boolean(), variants: z.array(variant).nonempty(), selectedVariantIndex: z.number().int().nonnegative() });
const commit = z.discriminatedUnion('type', [base.extend({type:z.literal('ai_create'), inputs:prompt}), base.extend({type:z.literal('ai_edit'),inputs:prompt}), base.extend({type:z.literal('code_create'), inputs:z.null()})]);
const schema = z.object({ version: z.literal(1), id: z.uuid(), savedAt: z.iso.datetime(), title: z.string().min(1).max(120), head:key, latestCommitHash:key, inputMode:z.enum(['image','text','video']), initialPrompt:z.string(), referenceImages:strings, assetsById:z.record(key,z.object({id:key,type:z.enum(['image','video']),dataUrl:z.string()})), commits:z.record(key,commit), updateInstruction:z.string(), updateImages:strings }).superRefine((s, ctx) => {
  const issue = () => ctx.addIssue({ code:'custom',message:'Inconsistent project history.' });
  if (!Object.hasOwn(s.commits,s.head) || !Object.hasOwn(s.commits,s.latestCommitHash)) return issue();
  const visited = new Set<string>();
  for (const [id,c] of Object.entries(s.commits)) {
    if (c.hash !== id || c.selectedVariantIndex >= c.variants.length) return issue();
    const chain = new Set<string>(); let cursor:string|null = id;
    while (cursor && !visited.has(cursor)) {
      if (chain.has(cursor) || !Object.hasOwn(s.commits, cursor)) return issue();
      chain.add(cursor); cursor = s.commits[cursor].parentHash;
    }
    chain.forEach(hash=>visited.add(hash));
    for (const v of c.variants) for (const h of v.history) for (const ref of [...h.imageAssetIds,...h.videoAssetIds]) if (!Object.hasOwn(s.assetsById,ref)) return issue();
  }
});
export type SavedProject = z.infer<typeof schema>;
export function savedProjects(scope:NimiAppScope) { return createAppRecordStore(scope.client.storage.assets,'projects',value => schema.parse(value)); }
export function captureProject(title:string): SavedProject {
  const { commits, head, latestCommitHash, inputMode, initialPrompt, referenceImages, assetsById } = useProjectStore.getState();
  const { updateInstruction, updateImages, appState } = useAppStore.getState();
  if (!head || appState === AppState.CODING) throw new Error('Finish generation or import code before saving.');
  return schema.parse(JSON.parse(JSON.stringify({id:crypto.randomUUID(),version:1,savedAt:new Date().toISOString(),title:title.trim(),commits,head,latestCommitHash,inputMode,initialPrompt,referenceImages,assetsById,updateInstruction,updateImages})));
}
export function openSavedProject({ commits, head, latestCommitHash, inputMode, initialPrompt, referenceImages, assetsById, updateInstruction, updateImages }:SavedProject) {
  useProjectStore.setState({ commits:Object.fromEntries(Object.entries(commits).map(([id,c])=>[id,{...c,dateCreated:new Date(c.dateCreated)}])), head, latestCommitHash, inputMode, initialPrompt, referenceImages, assetsById, executionConsoles:{} });
  useAppStore.setState({ appState:AppState.CODE_READY, updateInstruction, updateImages, inSelectAndEditMode:false, selectedElement:null });
}
