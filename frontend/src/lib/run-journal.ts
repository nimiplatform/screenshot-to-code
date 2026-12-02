import { z } from 'zod';
import { createNimiAppRecordStore } from '@nimiplatform/kit/core/app-record-storage';
import type { NimiAppScope } from '@nimiplatform/kit/auth/app';
import type { NimiUsage, NimiMessage, NimiTool } from '@nimiplatform/sdk/contracts';

const count=z.number().int().nonnegative(), timestamp=z.iso.datetime();
const summary=z.object({config_ref:z.string().optional(),input_image_sha256:z.string().regex(/^[a-f0-9]{64}$/).optional(),run_id:z.uuid(),generation_id:z.uuid(),variant_index:count,entry_point:z.string(),model:z.string(),provider:z.string().nullable(),stack:z.string(),generation_type:z.string(),status:z.enum(['completed','failed','cancelled']),error:z.string().nullable(),created_at:timestamp,total_duration_ms:count,llm_time_ms:count,tool_time_ms:count,num_llm_calls:count,num_tool_calls:count,input_tokens:count.nullable(),output_tokens:count.nullable(),cache_read_tokens:count.nullable(),total_tokens:count.nullable(),total_cost_usd:z.null()});
const event=z.object({seq:count,ts_ms:count,type:z.string(),step:count.optional()}).catchall(z.json());
const schema=z.object({id:z.uuid(),run:summary,events:z.array(event),html:z.string()}).refine(r=>r.id===r.run.run_id,'Invalid run identity');
export type AgentRunSummary=z.infer<typeof summary>;
export type AgentRunRecord=z.infer<typeof schema>;
export function runRecords(scope:NimiAppScope) {return createNimiAppRecordStore(scope.client.storage.assets,'agent-runs',v=>schema.parse(v));}

/** Keep only public summaries, user content and business tool operations, never raw
 * provider metadata, auth information, or opaque reasoning-continuity payloads. */
export class RunJournal {
  private readonly id=crypto.randomUUID(); private readonly start=Date.now();
  private readonly events:AgentRunRecord['events']=[];
  private readonly usages:(NimiUsage|undefined)[]=[];
  private pendingModel:number|null=null;
  private calls=0;private tools=0;private llmMs=0;private toolMs=0;private provider:string|null=null;
  describe(model:string,provider:string){this.model=model;this.provider=provider;}
  constructor(private generationId:string,private variant:number,private model:string,private stack:string,private generationType:string){}
  append(type:string, fields:Record<string,z.infer<ReturnType<typeof z.json>>>={}) {this.events.push({seq:this.events.length+1,ts_ms:Date.now()-this.start,type,...fields});}
  beginModel(step:number,messages:readonly NimiMessage[],tools:readonly NimiTool[]){
    this.calls++;this.pendingModel=Date.now();
    const input=messages.map(({role,content,turnItems})=>({role,content,...(turnItems?{turnItems:turnItems.map(item=>item.type==='output' && item.output.type==='reasoning-continuity'?{type:'omitted-continuity'}:item)}:{})}));
    this.append('llm_call_start',{step,request:JSON.parse(JSON.stringify({input,tools,configuration:this.model},(key,value)=>key==='providerMetadata'?undefined:value))});return Date.now();
  }
  endModel(step:number,start:number,text:string,thinking:string,usage?:NimiUsage){const duration=Math.max(0,Date.now()-start);this.llmMs+=duration;this.pendingModel=null;this.usages.push(usage);this.append('llm_call_end',{step,duration_ms:duration,assistant_text:text,thinking_text:thinking,...(usage?{token_usage:{...usage}}:{})});}
  beginTool(step:number,id:string,name:string,args:unknown){this.tools++;this.append('tool_call_start',{step,tool_event_id:id,name,arguments:JSON.parse(JSON.stringify(args))});return Date.now();}
  endTool(step:number,id:string,name:string,start:number,ok:boolean,result:string){const duration=Math.max(0,Date.now()-start);this.toolMs+=duration;this.append('tool_call_end',{step,tool_event_id:id,name,ok,duration_ms:duration,result});}
  finish(status:AgentRunSummary['status'],error:string|null,html:string):AgentRunRecord {
    if(this.pendingModel!==null)this.llmMs+=Math.max(0,Date.now()-this.pendingModel);
    const elapsed=Math.max(0,Date.now()-this.start);this.append('run_end',{status,error,total_duration_ms:elapsed});
    const sum=(key:keyof NimiUsage)=>this.calls>0 && this.usages.length===this.calls && this.usages.every(u=>typeof u?.[key]==='number')?this.usages.reduce((n,u)=>n+u![key]!,0):null;
    return {id:this.id,html,events:this.events,run:{run_id:this.id,generation_id:this.generationId,variant_index:this.variant+1,entry_point:'editor',model:this.model,provider:this.provider,stack:this.stack,generation_type:this.generationType,status,error,created_at:new Date(this.start).toISOString(),total_duration_ms:elapsed,llm_time_ms:this.llmMs,tool_time_ms:this.toolMs,num_llm_calls:this.calls,num_tool_calls:this.tools,input_tokens:sum('promptTokens'),output_tokens:sum('completionTokens'),cache_read_tokens:sum('cachedInputTokens'),total_tokens:sum('totalTokens'),total_cost_usd:null}};
  }
}
