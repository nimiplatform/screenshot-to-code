import { editorText as t } from '../lib/editor-language';
import { useState } from 'react';
import { LuFolder } from 'react-icons/lu';
import { isNimiConnectionRequiredResult, requireNimiRuntime, type NimiAppScope } from '@nimiplatform/app-shell';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './ui/dialog';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { captureProject, openSavedProject, savedProjects, type SavedProject } from '../lib/saved-project';

export function SavedProjects({scope, canSave, onOpen}:{scope:NimiAppScope|null;canSave:boolean;onOpen:()=>void}) {
  const [open,setOpen] = useState(false), [busy,setBusy] = useState(false), [title,setTitle] = useState('');
  const [rows,setRows] = useState<SavedProject[]>([]), [notice,setNotice] = useState('');
  async function run(work:(store:ReturnType<typeof savedProjects>,signal:AbortSignal)=>Promise<void>, activeScope: NimiAppScope | null = scope) {
    let targetScope = activeScope;
    if (!targetScope || targetScope.signal.aborted) {
      const gate = await requireNimiRuntime({ feature: t('Saved projects', '已保存的项目'), action: 'storage' });
      if (!gate.ok) {
        if (!isNimiConnectionRequiredResult(gate) || !gate.prompted) {
          setNotice(t('Connect to your PC to access saved projects.', '连接你的电脑后即可访问已保存的项目。'));
        }
        return false;
      }
      targetScope = gate.scope;
    }
    setBusy(true); setNotice('');
    try {await work(savedProjects(targetScope),targetScope.signal); return true;}
    catch(e) {if (!targetScope.signal.aborted) setNotice(e instanceof Error?e.message:String(e)); return false;}
    finally {setBusy(false);}
  }
  async function handleOpenChange(value: boolean) {
    if (!value) {
      setOpen(false);
      return;
    }
    if (!scope || scope.signal.aborted) {
      const gate = await requireNimiRuntime({ feature: t('Saved projects', '已保存的项目'), action: 'storage' });
      if (!gate.ok) {
        if (!isNimiConnectionRequiredResult(gate) || !gate.prompted) {
          setNotice(t('Connect to your PC to access saved projects.', '连接你的电脑后即可访问已保存的项目。'));
          setOpen(true);
        }
        return;
      }
      setOpen(true);
      setRows([]);
      void run(async(store,signal)=>{const entries=await store.list();signal.throwIfAborted();setRows(entries.sort((a,b)=>b.savedAt.localeCompare(a.savedAt)));}, gate.scope);
      return;
    }
    setOpen(true);
    setRows([]);
    void run(async(store,signal)=>{const entries=await store.list();signal.throwIfAborted();setRows(entries.sort((a,b)=>b.savedAt.localeCompare(a.savedAt)));});
  }
  return <Dialog open={open} onOpenChange={value => void handleOpenChange(value)}>
    <DialogTrigger asChild><button title={t("Saved projects","已保存的项目")} aria-label={t("Saved projects","已保存的项目")} className="flex items-center rounded-lg p-2 text-gray-500 hover:bg-gray-200 lg:flex-col lg:gap-1"><LuFolder/><span className="hidden text-[10px] lg:block">{t("Projects","项目")}</span></button></DialogTrigger>
    <DialogContent className="max-h-[80vh] overflow-y-auto"><DialogTitle>{t("Saved projects","已保存的项目")}</DialogTitle><DialogDescription>{t("Save versions, references and your edit draft in Nimi storage. Opening a copy replaces the editor contents without running the model. Each copy can be up to 16 MiB.", "在 Nimi 应用存储中保存各个版本、参考图和编辑草稿。打开副本会替换编辑器当前内容，无需调用模型。每份副本最多 16 MiB。")}</DialogDescription>
      {canSave && <form className="flex gap-2" onSubmit={e=>{e.preventDefault();void run(async(store,signal)=>{const record=captureProject(title);await store.write(record,null);signal.throwIfAborted();setRows(s=>[record,...s]);setTitle('');setNotice(t('Project saved.','项目已保存。'));});}}><Input aria-label={t("Project name","项目名称")} placeholder={t("Name this copy","为副本命名")} value={title} maxLength={120} onChange={e=>setTitle(e.target.value)}/><Button disabled={!scope || busy || !title.trim()}>{t("Save copy","保存副本")}</Button></form>}
      {busy && <p role="status">{t("Accessing storage…","正在读取项目…")}</p>}{notice && <p role="status">{notice}</p>}
      <ul>{rows.map(record=><li key={record.id} className="flex items-center gap-2 border-t py-2"><span className="flex-1">{record.title}<small className="block">{new Date(record.savedAt).toLocaleString()} · {t(`${Object.keys(record.commits).length} version(s)`, `${Object.keys(record.commits).length} 个版本`)}</small></span><Button disabled={!scope || busy} onClick={()=>{openSavedProject(record);setOpen(false);onOpen();}}>{t("Open","打开")}</Button><Button variant="outline" disabled={!scope || busy} onClick={()=>{if(window.confirm(`Delete the saved copy “${record.title}”?`))void run(async(store,signal)=>{await store.remove(record.id);signal.throwIfAborted();setRows(s=>s.filter(r=>r.id!==record.id));});}}>{t("Delete","删除")}</Button></li>)}</ul>
    </DialogContent>
  </Dialog>;
}
