import { useEffect, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { hasElectronRuntime, invokeShell } from '@nimiplatform/kit/shell/renderer/bridge';
import { LuGlobe2 } from 'react-icons/lu';
import { Input } from '../../ui/input';
import { Button } from '../../ui/button';
import type { DesignSystemSelectorProps } from '../../settings/DesignSystemSelector';
import type { Stack } from '../../../lib/stacks';
import ScreenshotToCodeControls from '../ScreenshotToCodeControls';

interface Props {
  doCreate:(urls:string[], mode:'image'|'video', instruction?:string, extract?:boolean)=>void;
  stack:Stack; setStack:(stack:Stack)=>void; designSystem:DesignSystemSelectorProps;
}

/** Capture only a source the user selected. Never send a page URL or site credentials to a capture service. */
export default function UrlTab({doCreate, stack, setStack, designSystem}:Props) {
  const [url,setUrl]=useState(''), [image,setImage]=useState(''), [busy,setBusy]=useState(false);
  const [instructions,setInstructions]=useState(''), [extract,setExtract]=useState(true);
  const input=useRef<HTMLTextAreaElement>(null), lifetime=useRef<AbortController|null>(null);
  useEffect(()=>{const controller=new AbortController();lifetime.current=controller;return ()=>controller.abort();},[]);
  let page='';
  try {const u=new URL(url); if (['http:','https:'].includes(u.protocol) && !u.username && !u.password) page=u.href;} catch {/* Not yet a complete URL. */}
  async function capture() {
    const signal=lifetime.current!.signal;
    let stream:MediaStream|undefined;
    const stop=()=>stream?.getTracks().forEach(t=>t.stop());
    try {
      setBusy(true);
      stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
      signal.throwIfAborted(); signal.addEventListener('abort',stop,{once:true});
      const video=document.createElement('video'); video.muted=true; video.srcObject=stream;
      await video.play(); signal.throwIfAborted();
      await new Promise<void>((resolve,reject)=>{
        const timer=setTimeout(()=>done(new Error('No visible frame was received.')),8000);
        function done(error?:Error){clearTimeout(timer);if(error)reject(error);else resolve();}
        video.requestVideoFrameCallback(()=>done());
      });
      signal.throwIfAborted();
      const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;
      if(!canvas.width || !canvas.height) throw new Error('No visible frame was received.');
      canvas.getContext('2d')!.drawImage(video,0,0);setImage(canvas.toDataURL('image/png'));
    } catch(error) {if(!signal.aborted)toast.error(error instanceof Error?error.message:'Capture was not completed.');}
    finally {signal.removeEventListener('abort',stop);stop();if(!signal.aborted)setBusy(false);}
  }
  function generate(){if(image)doCreate([image],'image',instructions,extract);}
  return <div className="mx-auto flex max-w-2xl flex-col gap-4"><section className="space-y-3 rounded-xl border p-5">
    <h3 className="flex items-center gap-2 font-semibold"><LuGlobe2/>Capture a webpage</h3>
    <p>Open the webpage in your browser. Choose its tab or window to capture the visible area. You can review the image before sending it to your model.</p>
    <label htmlFor="reference-url">Website URL</label><Input id="reference-url" type="url" placeholder="https://example.com" data-testid="url-input" value={url} onChange={e=>{setUrl(e.target.value);setImage('');}}/>
    {page && <a className="block underline" href={page} target="_blank" rel="noopener noreferrer" onClick={e=>{if(hasElectronRuntime()){e.preventDefault();void invokeShell('screenshot.open-webpage',{url:page}).catch(error=>toast.error(String(error)));}}}>Open webpage in browser</a>}
    <Button disabled={!page||busy} onClick={capture} data-testid="url-capture">{busy?'Capturing…':image?'Capture again':'Choose tab or window'}</Button>
    {image && <img className="max-h-64 max-w-full object-contain" src={image} alt="Captured webpage to use as the reference"/>}
  </section>{image && <ScreenshotToCodeControls stack={stack} setStack={setStack} designSystem={designSystem} textPrompt={instructions} onTextPromptChange={setInstructions} textInputRef={input} onTextInputKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();generate();}}} showAssetExtraction isAssetExtractionEnabled={extract} onAssetExtractionChange={setExtract} onGenerate={generate} actionTestId="url-generate"/>}</div>;
}
