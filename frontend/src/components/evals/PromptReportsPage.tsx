import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NimiAppScope } from '@nimiplatform/kit/auth/app';
import toast from 'react-hot-toast';
import { runRecords, type AgentRunRecord } from '../../lib/run-journal';
import EvalNavigation from './EvalNavigation';
import { JsonNode } from './report-json';
import { formatTimestamp } from './report-format';

export default function PromptReportsPage({scope}:{scope:NimiAppScope|null}) {
  const store=useMemo(()=>scope && runRecords(scope),[scope]);
  const [runs,setRuns]=useState<AgentRunRecord[]>([]), [selected,setSelected]=useState<{id:string;turn:number}|null>(null);
  const [raw,setRaw]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const refresh=useCallback(async()=>{
    if(!store || !scope){setError('Connect to your PC to read prompt reports.');return;}
    setBusy(true);setError('');
    try {const list=await store.list();scope.signal.throwIfAborted();setRuns(list.sort((a,b)=>b.run.created_at.localeCompare(a.run.created_at)));}
    catch(e){if(!scope.signal.aborted)setError(e instanceof Error?e.message:String(e));}
    finally {if(!scope.signal.aborted)setBusy(false);}
  },[scope,store]);
  useEffect(()=>{void refresh();},[refresh]);
  const sessions=useMemo(()=>runs.map(r=>({record:r,turns:r.events.filter(e=>e.type==='llm_call_start')})).filter(r=>r.turns.length),[runs]);
  const session=sessions.find(s=>s.record.id===selected?.id)??sessions[0];
  const turn=session?.turns.find(e=>e.step===selected?.turn)??session?.turns[0];
  const usage=session?.record.events.find(e=>e.type==='llm_call_end' && e.step===turn?.step)?.token_usage;
  async function prune(){
    if(!scope || !store || !window.confirm('Delete recorded runs older than seven days, including their prompt reports, tool history and captured HTML?'))return;
    setBusy(true);try{const expired=runs.filter(r=>Date.parse(r.run.created_at)<Date.now()-7*86400000);for(const r of expired){scope.signal.throwIfAborted();await store.remove(r.id);}await refresh();toast.success(`Pruned ${expired.length} run(s).`);}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
  }
  return <main className="min-h-full bg-zinc-950 text-zinc-100"><EvalNavigation/><div className="mx-auto max-w-7xl space-y-4 p-5">
    <h1 className="text-2xl font-semibold">Prompt reports</h1><p>Inspect the public request sent by the editor on each model turn. Enable recording in Settings before generating. Private model continuity and provider metadata are not saved.</p>
    <button className="rounded border p-2" disabled={!scope||busy} onClick={prune}>Prune reports older than 7 days</button>
    {error && <p role="alert">{error}</p>}{busy && <p role="status">Reading storage…</p>}
    {!busy&&!error&&!sessions.length && <p>No recorded requests yet.</p>}
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]"><aside>{sessions.map(({record,turns})=><section key={record.id} className="mb-2 rounded border border-zinc-700 p-3"><p>{record.run.model} · {formatTimestamp(record.run.created_at)}</p><div className="flex flex-wrap gap-2">{turns.map(t=><button key={t.seq} className="rounded border p-1" aria-pressed={session?.record.id===record.id && turn?.step===t.step} onClick={()=>{setSelected({id:record.id,turn:t.step!});setRaw(false);}}>Turn {t.step}</button>)}</div></section>)}</aside>
    {turn && <article className="min-w-0 space-y-3 rounded border border-zinc-700 p-3"><h2>Request structure · turn {turn.step}</h2><p>Reported token usage: {usage?JSON.stringify(usage):'unavailable'} · Cost: not reported</p>
      <div className="flex gap-3"><button onClick={()=>setRaw(v=>!v)}>{raw?'Show tree':'Show raw JSON'}</button><button onClick={()=>void navigator.clipboard.writeText(JSON.stringify(turn.request,null,2)).then(()=>toast.success('Copied request JSON.'),()=>toast.error('Clipboard unavailable.'))}>Copy request JSON</button></div>
      {raw?<pre className="whitespace-pre-wrap break-all text-xs">{JSON.stringify(turn.request,null,2)}</pre>:<JsonNode label="request" value={turn.request} depth={0}/>}</article>}
    </div></div></main>;
}
