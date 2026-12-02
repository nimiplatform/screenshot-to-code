import { useState } from 'react';
import { LuFolder } from 'react-icons/lu';
import type { NimiAppScope } from '@nimiplatform/kit/auth/app';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './ui/dialog';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { captureProject, openSavedProject, savedProjects, type SavedProject } from '../lib/saved-project';

export function SavedProjects({scope, canSave, onOpen}:{scope:NimiAppScope|null;canSave:boolean;onOpen:()=>void}) {
  const [open,setOpen] = useState(false), [busy,setBusy] = useState(false), [title,setTitle] = useState('');
  const [rows,setRows] = useState<SavedProject[]>([]), [notice,setNotice] = useState('');
  async function run(work:(store:ReturnType<typeof savedProjects>,signal:AbortSignal)=>Promise<void>) {
    if (!scope || scope.signal.aborted) {setNotice('Connect to your PC to access saved projects.');return;}
    setBusy(true); setNotice('');
    try {await work(savedProjects(scope),scope.signal);} catch(e) {if (!scope.signal.aborted) setNotice(e instanceof Error?e.message:String(e));} finally {setBusy(false);}
  }
  return <Dialog open={open} onOpenChange={value=>{setOpen(value);if(value){setRows([]);void run(async(store,signal)=>{const entries=await store.list();signal.throwIfAborted();setRows(entries.sort((a,b)=>b.savedAt.localeCompare(a.savedAt)));});}}}>
    <DialogTrigger asChild><button title="Saved projects" aria-label="Saved projects" className="flex items-center rounded-lg p-2 text-gray-500 hover:bg-gray-200 lg:flex-col lg:gap-1"><LuFolder/><span className="hidden text-[10px] lg:block">Projects</span></button></DialogTrigger>
    <DialogContent className="max-h-[80vh] overflow-y-auto"><DialogTitle>Saved projects</DialogTitle><DialogDescription>Save a copy of all versions, references and your current edit draft to your Nimi storage. Opening a copy replaces the editor contents without running a model. Each copy can be up to 16 MiB.</DialogDescription>
      {canSave && <form className="flex gap-2" onSubmit={e=>{e.preventDefault();void run(async(store,signal)=>{const record=captureProject(title);await store.write(record,null);signal.throwIfAborted();setRows(s=>[record,...s]);setTitle('');setNotice('Project saved.');});}}><Input aria-label="Project name" placeholder="Name this copy" value={title} maxLength={120} onChange={e=>setTitle(e.target.value)}/><Button disabled={!scope || busy || !title.trim()}>Save copy</Button></form>}
      {busy && <p role="status">Accessing storage…</p>}{notice && <p role="status">{notice}</p>}
      <ul>{rows.map(record=><li key={record.id} className="flex items-center gap-2 border-t py-2"><span className="flex-1">{record.title}<small className="block">{new Date(record.savedAt).toLocaleString()} · {Object.keys(record.commits).length} version(s)</small></span><Button disabled={!scope || busy} onClick={()=>{openSavedProject(record);setOpen(false);onOpen();}}>Open</Button><Button variant="outline" disabled={!scope || busy} onClick={()=>{if(window.confirm(`Delete the saved copy “${record.title}”?`))void run(async(store,signal)=>{await store.remove(record.id);signal.throwIfAborted();setRows(s=>s.filter(r=>r.id!==record.id));});}}>Delete</Button></li>)}</ul>
    </DialogContent>
  </Dialog>;
}
