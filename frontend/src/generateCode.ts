import { collectNimiTextStream, createNimiLocalAppTextModel } from '@nimiplatform/sdk/ai';
import type { NimiMessage, NimiMessagePart, NimiRunEvent, NimiTextTurnItem } from '@nimiplatform/sdk/contracts';
import type { NimiAppScope } from '@nimiplatform/kit/core/app-session';
import type { NimiAIConfigRecord, NimiAIConfigSnapshot } from '@nimiplatform/sdk/ai';
import { extractNimiErrorFields } from '@nimiplatform/sdk/types';
import { inputDigest } from './lib/evaluations';
import type { FullGenerationSettings } from './types';
import { STACK_DESCRIPTIONS } from './lib/stacks';
import { PrototypeTools, ModelJobError } from './lib/prototype-tools';
import { RunJournal, runRecords } from './lib/run-journal';

interface Callbacks {
  onChange:(value:string,index:number)=>void; onSetCode:(value:string,index:number)=>void;
  onVariantComplete:(index:number)=>void; onVariantError:(index:number,error:string,outcomeUnconfirmed?:boolean)=>void;
  onVariantCount:(count:number)=>void; onVariantModels:(names:string[])=>void;
  onStatusUpdate:(line:string,index:number)=>void;
  onThinking:(value:string,index:number,id:string)=>void; onAssistant:(value:string,index:number,id:string)=>void;
  onToolStart:(data:{name:string;input:unknown},index:number,id:string)=>void;
  onToolResult:(data:{name:string;output:unknown;ok:boolean},index:number,id:string)=>void;
  onCancel:(reason:'user_cancelled'|'request_failed'|'connection_error',message?:string)=>void;
  onJournalSaved?:(id:string)=>void; onComplete:()=>void; onJournalError:(message:string)=>void;
}

export function generationRecords(config: NimiAIConfigSnapshot, creating: boolean) {
  const alternatives = (config.records ?? []).filter(record => record.configRef !== config.record?.configRef);
  return (config.record ? [config.record, ...alternatives] : alternatives).slice(0, creating ? 4 : 2);
}

export async function generateCode(scope:NimiAppScope, cancel:AbortSignal, p:FullGenerationSettings, ui:Partial<Callbacks>, target?: Pick<NimiAIConfigRecord,'configRef'|'revision'>) {
  const signal = AbortSignal.any([scope.signal,cancel]);
  try {
    const config = await scope.client.aiConfig.get(target ? {configRef:target.configRef} : {includeRecords:true});
    if (target && (config.record?.configRef !== target.configRef || config.revision !== target.revision)) throw new Error('The selected model configuration changed. Refresh and review it before running.');
    signal.throwIfAborted();
    const records = target && config.record ? [config.record] : generationRecords(config, p.generationType === 'create');
    if (!records.length) throw new Error('Choose a text generation model in Settings before generating.');
    const messages:NimiMessage[]=[{role:'system',content:[{type:'text',text:`Recreate the supplied interface and its interactions as one complete runnable HTML document using ${STACK_DESCRIPTIONS[p.generatedCodeConfig].components.join(' + ')}. Keep text, layout, assets and responsive behavior faithful. Use the available tools to create or edit index.html. Once the requested page is complete, end the conversation with a short text summary for the user. Preserve unrelated content during edits. ${p.designSystem??''}`}]}];
    const uploads = new Map<string, NimiMessagePart>();
    let firstImageDigest: string|undefined;
    const parts = async (text:string, images:string[], videos:string[]):Promise<NimiMessagePart[]> => {
      const content:NimiMessagePart[] = [{type:'text',text:text || 'Recreate this interface.'}];
      for (const url of [...images,...videos]) {
        let part = uploads.get(url);
        if (!part) {
          if (!/^data:(?:image\/(?:png|jpeg|webp|gif)|video\/mp4);base64,/i.test(url)) throw new Error('This model input requires PNG, JPEG, WebP, GIF or MP4. Convert other formats before generating.');
          const body=await (await fetch(url,{signal})).blob();
          const mime=body.type;
          if (mime!=='image/png' && mime!=='image/jpeg' && mime!=='image/webp' && mime!=='image/gif' && mime!=='video/mp4') throw new Error('Unsupported reference format.');
          signal.throwIfAborted();
          const bytes=await body.arrayBuffer();
          if (p.recordRuns && !target && !firstImageDigest && mime.startsWith('image/')) firstImageDigest=await inputDigest(bytes);
          const artifact = await scope.client.ai.artifacts.upload({bytes:new Uint8Array(bytes),mimeType:mime});
          signal.throwIfAborted();
          part={type:'artifact-ref',artifactId:artifact.artifactId,mediaType:artifact.mimeType}; uploads.set(url,part);
        }
        content.push(part);
      }
      return content;
    }
    if (p.history?.length) {
      for (const msg of p.history) {
        messages.push(msg.role === 'assistant' ? {role:'assistant',content:[],turnItems:[{type:'output',output:{type:'text',text:msg.text}}]} : {role:'user',content:await parts(msg.text,msg.images,msg.videos)});
      }
    } else messages.push({role:'user',content:await parts([p.fileState?.content,p.prompt.fullText??p.prompt.text].filter(Boolean).join('\n\n'),p.prompt.images,p.prompt.videos??[])});
    signal.throwIfAborted(); const labels=records.map(r=>r.name);ui.onVariantCount?.(records.length); ui.onVariantModels?.(labels);
    const generationId = crypto.randomUUID(), journalStore = runRecords(scope);
    const completed = await Promise.all(records.map(async (r,index)=>{
      const journal = p.recordRuns ? new RunJournal(generationId,index,r.name,p.generatedCodeConfig,p.generationType) : null;
      let output = '', error: string | null = null;
      try {
        const model=createNimiLocalAppTextModel(scope.client.ai,{configuration:{configRef:r.configRef,expectedRevision:r.revision}});
        const selected = r.configRef === config.record?.configRef ? config : await scope.client.aiConfig.get({configRef:r.configRef});
        signal.throwIfAborted();
        if (selected.revision !== r.revision) throw new Error('This model configuration changed. Review Settings and retry.');
        const resource=selected.effectiveSelections.find(s=>s.capabilityContract==='text.generate')?.resource;
        if(resource){
          const name=resource.oneofKind==='local'?resource.local.label:resource.oneofKind==='cloud'?resource.cloud.target.label:resource.external.target.displayName;
          labels[index]=`${r.name} · ${name}`;ui.onVariantModels?.([...labels]);journal?.describe(name,resource.oneofKind==='cloud'?resource.cloud.connector.provider:resource.oneofKind);
        }
        const ready = new Set(selected.effectiveSelections.filter(s => s.state === 'ready').map(s => s.capabilityContract));
        if (!ready.has('text.generate')) throw new Error(`Choose a ready text model in ${r.name}.`);
        const tools=new PrototypeTools(scope,signal,{...p,isImageGenerationEnabled:p.isImageGenerationEnabled && ready.has('image.generate'),isAssetExtractionEnabled:p.isAssetExtractionEnabled!==false && ready.has('vision.locate')},r.configRef,uploads);
        const thread=[...messages];
        for (let step=0; step<30; step++) {
          signal.throwIfAborted();
          const modelStart=journal?.beginModel(step+1,thread,tools.definitions);
          const events=await model.streamText!({messages:thread, tools:tools.definitions, signal});
          const observed = async function* ():AsyncIterable<NimiRunEvent> {
            for await (const event of events) {
              signal.throwIfAborted();
              if (event.type==='text-delta' || event.type==='reasoning-summary-delta') journal?.append('stream_delta',{step:step+1,kind:event.type,text:event.text});
              if (event.type==='text-delta') ui.onAssistant?.(event.text,index,`answer-${index}-${step}`);
              if (event.type==='reasoning-summary-delta') ui.onThinking?.(event.text,index,`summary-${index}-${step}`);
              yield event;
            }
          }
          const result=await collectNimiTextStream(observed()); signal.throwIfAborted();
          journal?.endModel(step+1,modelStart!,result.text,result.reasoningSummary??'',result.usage);
          if (result.finishReason==='stop') {
            const html=tools.document || result.text.replace(/^\s*```(?:html)?\s*|\s*```\s*$/gi,'').trim();
            if (!/<(?:!doctype\s+html|html|body|main|div|section)\b/i.test(html)) throw new Error('Generation ended without a usable HTML document.');
            output=tools.resolveAssets(html); ui.onSetCode?.(output,index); ui.onVariantComplete?.(index); return true;
          }
          if (result.finishReason!=='tool-calls' || !result.toolCalls?.length || !result.outputItems?.length) throw new Error(`Generation did not finish: ${result.finishReason}`);
          const items:NimiTextTurnItem[]=result.outputItems.map(output=>({type:'output',output}));
          const attachments:NimiMessagePart[]=[];
          for (const call of result.toolCalls) {
            signal.throwIfAborted(); ui.onToolStart?.({name:call.name,input:call.arguments},index,call.id);
            const toolStart=journal?.beginTool(step+1,call.id,call.name,call.arguments);
            let answer:string, display:unknown, jobError:ModelJobError | undefined, ok=true;
            try {
              const outcome=await tools.execute(call);
              if (typeof outcome === 'string') answer=outcome;
              else {
                answer=outcome.answer; display=outcome.display;
                if(outcome.attachments) attachments.push(...outcome.attachments);
              }
            } catch(e) {
              ok=false;answer=e instanceof Error?e.message:String(e);
              if (e instanceof ModelJobError) jobError=e;
            }
            journal?.endTool(step+1,call.id,call.name,toolStart!,ok,answer);
            signal.throwIfAborted(); ui.onToolResult?.({name:call.name,output:display ?? answer,ok},index,call.id);
            if (jobError) throw jobError;
            if (ok && (call.name==='create_file'||call.name==='edit_file')) ui.onSetCode?.(tools.resolveAssets(tools.document),index);
            items.push({type:'tool-result',toolResult:{toolCallId:call.id,toolName:call.name,result:answer,isError:!ok}});
          }
          thread.push({role:'assistant',content:[],turnItems:items});
          if (attachments.length) thread.push({role:'user',content:[{type:'text',text:'Visual results from the requested preview tool, in the order listed.'},...attachments]});
        }
        throw new Error('Generation reached the tool turn limit.');
      } catch(e) {
        error=e instanceof Error?e.message:String(e);
        const {reasonCode, traceId, actionHint, interruption} = extractNimiErrorFields(e instanceof ModelJobError ? e.failure : e);
        if (journal && reasonCode) journal.append('model_failure', {
          reasonCode, ...(traceId ? {traceId} : {}), ...(actionHint ? {actionHint} : {}),
          ...(interruption ? {resubmitDisposition:interruption.resubmitDisposition} : {}),
        });
        const unknown = interruption?.resubmitDisposition === 'outcome-uncertain' || reasonCode?.toLowerCase().replaceAll('_','-') === 'ai-provider-timeout';
        if (!signal.aborted) ui.onVariantError?.(index,error,unknown);
        return false;
      }
      finally {
        if (journal && !scope.signal.aborted) {
          const entry=journal.finish(signal.aborted?'cancelled':error!==null?'failed':'completed',error,output);
          entry.run.entry_point=target ? 'eval' : 'editor';
          entry.run.config_ref=r.configRef;
          if(firstImageDigest)entry.run.input_image_sha256=firstImageDigest;
          try {await journalStore.write(entry,null);ui.onJournalSaved?.(entry.id);} catch(e) {if(!scope.signal.aborted)ui.onJournalError?.(e instanceof Error?e.message:String(e));}
        }
      }
    }));
    signal.throwIfAborted(); if (completed.some(Boolean)) ui.onComplete?.(); else ui.onCancel?.('request_failed','No variant completed. See the variant errors.');
  } catch(e) {if (scope.signal.aborted) return; ui.onCancel?.(cancel.aborted?'user_cancelled':'request_failed',e instanceof Error?e.message:String(e));}
}
