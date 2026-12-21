import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from 'react';
import { createAppRecordStore } from '../lib/record-store';
import type { NimiAppScope } from '@nimiplatform/app-shell';
import toast from 'react-hot-toast';
import { z } from 'zod';
import { AppTheme, EditorTheme, type Settings } from '../types';
import { Stack } from '../lib/stacks';

const schema = z.object({ id:z.literal('editor'), appTheme:z.enum(AppTheme), settings:z.object({
  recordRuns:z.boolean().default(false), isImageGenerationEnabled:z.boolean(), editorTheme:z.enum(EditorTheme), generatedCodeConfig:z.enum(Stack), selectedDesignSystemId:z.string().nullable(), isTermOfServiceAccepted:z.boolean(),
}) });
type Prefs=z.infer<typeof schema>;
const defaults:Prefs={ id:'editor', appTheme:AppTheme.SYSTEM, settings:{recordRuns:false,isImageGenerationEnabled:true,editorTheme:EditorTheme.COBALT,generatedCodeConfig:Stack.HTML_TAILWIND,selectedDesignSystemId:null,isTermOfServiceAccepted:false} };

export function useEditorPreferences(scope:NimiAppScope|null) {
  const store=useMemo(()=>scope&&createAppRecordStore(scope.client.storage.assets,'preferences',v=>schema.parse(v)),[scope]);
  const [prefs,show]=useState(defaults), live=useRef({current:defaults,ready:false,dirty:false});
  const queue=useRef(Promise.resolve());
  useEffect(()=>{
    const state={current:live.current.current,ready:false,dirty:false};live.current=state;
    let active=true;
    if(store && scope) void store.read('editor').then(value=>{
      if(!active || scope.signal.aborted) return;
      state.ready=true;
      if(state.dirty){
        const pending=state.current;
        queue.current=queue.current.then(async()=>{if(state.ready && !scope.signal.aborted)await store.write(pending);}).catch(error=>{if(!scope.signal.aborted)toast.error(`Settings not saved: ${String(error)}`);});
        return;
      }
      state.current=value??state.current;
      show(state.current);
    },error=>{if(active&&!scope.signal.aborted)toast.error(`Could not load editor settings: ${String(error)}`);});
    return ()=>{active=false;state.ready=false;};
  },[store,scope]);
  const change=useCallback((update:(v:Prefs)=>Prefs)=>{
    const state=live.current;
    const next=update(state.current);state.current=next;state.dirty=true;show(next);
    if(!scope || scope.signal.aborted || !store || !state.ready) return;
    queue.current=queue.current.then(async()=>{if(state.ready && !scope.signal.aborted)await store.write(next);}).catch(error=>{if(!scope.signal.aborted)toast.error(`Settings not saved: ${String(error)}`);});
  },[store,scope]);
  const setSettings=useCallback((update:SetStateAction<Settings>)=>change(p=>({...p,settings:typeof update==='function'?update(p.settings):update})),[change]);
  const setAppTheme=useCallback((update:SetStateAction<AppTheme>)=>change(p=>({...p,appTheme:typeof update==='function'?update(p.appTheme):update})),[change]);
  return {settings:prefs.settings,setSettings,appTheme:prefs.appTheme,setAppTheme};
}
