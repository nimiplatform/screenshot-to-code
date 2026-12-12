import type { NimiMessagePart, NimiTool, NimiToolCall, NimiJsonObject } from '@nimiplatform/sdk/contracts';
import type { NimiAppScope } from '@nimiplatform/app-shell';
import type { NimiAppAIConfigSelection } from '@nimiplatform/sdk/ai';
import type { NimiLocalAppScenarioJobSpec } from '@nimiplatform/sdk/app';
import { blobToBase64DataUrl } from '../components/recording/utils';
import { takeScreenshot } from './takeScreenshot';
import { cutOutForeground } from './background-mask';
import type { FullGenerationSettings } from '../types';

const str = {type:'string'} as const;
function tool(name:string,description:string,properties:NimiJsonObject,required:string[]):NimiTool {return {type:'function',name,description,inputSchema:{type:'object',properties,required,additionalProperties:false}};}
const edit = {type:'object',properties:{old_text:str,new_text:str,count:{type:'integer'}},required:['old_text','new_text','count'],additionalProperties:false};
function list(value:unknown) {if (!Array.isArray(value)||!value.length||value.length>25) throw new Error('Expected between 1 and 25 items.'); return value as unknown[];}
function object(v:unknown):Record<string,unknown> {if (!v||Array.isArray(v)||typeof v!=='object') throw new Error('Expected an object.');return v as Record<string,unknown>;}
function text(v:unknown) {if (typeof v!=='string'||!v.trim()) throw new Error('Expected non-empty text.');return v;}
type VisualToolResult = {
  answer: string;
  display: NimiJsonObject;
  attachments?: NimiMessagePart[];
};

const maskInstruction = "Create a grayscale foreground matte of the main subject of the supplied image. Preserve the exact framing and aspect ratio. Use solid white for foreground and solid black for background, with grayscale only at antialiased edges. Cover the entire frame, with no colors, transparency, text, border or checkerboard.";

export class ModelJobError extends Error {
  constructor(readonly failure:unknown) { super(failure instanceof Error ? failure.message : String(failure)); }
}

export class PrototypeTools {
  readonly definitions:NimiTool[];
  private file:string;
  private wrote=false;
  private readonly assets=new Map<string,string>();
  private readonly screenshots:string[]=[];
  private readonly documentAssets:string[]=[];
  constructor(
    private scope:NimiAppScope,
    private signal:AbortSignal,
    private params:FullGenerationSettings,
    private uploads:Map<string,NimiMessagePart>,
    private slots: { image?: NimiAppAIConfigSelection; locate?: NimiAppAIConfigSelection } = {},
  ) {
    this.file=params.fileState?.content??'';
    for(const url of uploads.keys()) if(url.startsWith('data:image/')) this.screenshots.push(this.save(url));
    for (const image of new Set(this.file.match(/data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/]+=*/gi))) this.documentAssets.push(this.save(image));
    this.definitions=[tool('create_file','Write a complete single-file HTML prototype.',{content:str},['content']),tool('edit_file','Apply exact replacements to index.html. Use count -1 for all occurrences.',{edits:{type:'array',items:edit}},['edits'])];
    this.definitions.push(tool('screenshot_preview', 'Render index.html at the requested widths. Full-page images are attached to the next turn.',
      {viewport:{type:'string',enum:['desktop','mobile','both']}}, ['viewport']));
    if (this.documentAssets.length) this.definitions.push(tool('list_document_images', 'Return image references embedded in the starting document, beginning at the 1-based start_index. Use 1 for all images.',
      {start_index:{type:'integer'}}, ['start_index']));
    if(params.optionCodes?.length) this.definitions.push(tool('retrieve_option','Read a prior variant by its 1-based number.',{option_number:{type:'integer'}},['option_number']));
    if(this.screenshots.length) this.definitions.push(tool('save_assets','Return embeddable references for uploaded screenshots by their 1-based numbers.',{screenshots:{type:'array',items:{type:'integer'}}},['screenshots']));
    if(this.slots.locate && this.screenshots.length) this.definitions.push(tool('extract_assets','Locate and crop a single element of a screenshot. Use the returned asset URL verbatim.',{screenshot:{type:'integer'},description:str},['screenshot','description']));
    if(this.slots.image) this.definitions.push(tool('generate_images','Generate illustrations; use returned asset URLs verbatim.',{prompts:{type:'array',items:str}},['prompts']),tool('edit_images','Edit one of this run’s asset URLs using the supplied instruction.',{asset:str,prompt:str},['asset','prompt']),tool('remove_backgrounds','Create a transparent PNG cutout of the main subject in each image using a foreground mask.',{assets:{type:'array',items:str}},['assets']));
  }
  get document(){return this.wrote?this.file:'';}
  private save(url:string){const name=`s2c-asset://${crypto.randomUUID()}`; this.assets.set(name,url); return name;}
  resolveAssets(html:string){return html.replace(/s2c-asset:\/\/[\da-f-]+/gi,name=>{const value=this.assets.get(name);if(!value)throw new Error('Unknown prototype asset reference.');return value;});}
  private async job(spec:NimiLocalAppScenarioJobSpec, selection:NimiAppAIConfigSelection) {
    const jobs = this.scope.client.ai.scenarioJobs;
    this.signal.throwIfAborted();
    try {
      const { job } = await jobs.submit(spec, { selection });
      const stop = () => { void jobs.cancel(job.jobId, 'Cancelled by the editor').catch(() => {}); };
      this.signal.addEventListener('abort', stop, {once:true});
      try {
        if (this.signal.aborted) stop();
        for (;;) {
          this.signal.throwIfAborted();
          const state = await jobs.get(job.jobId);
          this.signal.throwIfAborted();
          if (state.job.status === 'completed') return state;
          if (['failed','timeout','canceled'].includes(state.job.status)) {
            throw new Error(state.job.reasonDetail || state.job.reasonCode || state.job.status);
          }
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      } finally {
        this.signal.removeEventListener('abort', stop);
      }
    } catch (error) {
      this.signal.throwIfAborted();
      // A transport failure can arrive after admission. Hand the decision to
      // the user instead of sending another model turn that could repeat it.
      throw new ModelJobError(error);
    }
  }

  private readAsset(name:string):string {
    const url = this.assets.get(name);
    if (!url) throw new Error('Unknown image reference. Use save_assets or list_document_images to obtain it.');
    return url;
  }

  private async generateImage(prompt:string, source?:string):Promise<Blob> {
    let referenceImageArtifactId = '';
    if (source) {
      const prior = this.uploads.get(source);
      if (prior?.type === 'artifact-ref' && prior.artifactId) referenceImageArtifactId = prior.artifactId;
      else {
        const blob = await (await fetch(source, {signal:this.signal})).blob();
        const mimeType = blob.type;
        if (mimeType !== 'image/png' && mimeType !== 'image/jpeg' && mimeType !== 'image/webp' && mimeType !== 'image/gif') throw new Error('Unsupported edit input.');
        const artifact = await this.scope.client.ai.artifacts.uploadStream({ mimeType, body:new Uint8Array(await blob.arrayBuffer()), signal: this.signal });
        referenceImageArtifactId = artifact.artifactId;
      }
    }
    const inputs = referenceImageArtifactId
      ? [{ role: 'reference' as const, mediaKind: 'image' as const, ref: { artifactId: referenceImageArtifactId } }]
      : undefined;
    const result = await this.job({
      type:'image-generate', prompt, negativePrompt:'', size:'', aspectRatio:'', quality:'', style:'',
      ...(inputs ? { inputs } : {}),
    }, this.slots.image!);
    const artifact = result.job.artifacts.find(a => a.mimeType.startsWith('image/'));
    if (!artifact) throw new Error('Image job completed without an image.');
    const body = artifact.bytes.length ? artifact : await this.scope.client.ai.artifacts.read(artifact.artifactId);
    return new Blob([new Uint8Array(body.bytes)], {type:body.mimeType});
  }

  private async capturePreviews(view:unknown):Promise<VisualToolResult> {
    if (view !== 'desktop' && view !== 'mobile' && view !== 'both') throw new Error('Choose desktop, mobile or both.');
    const viewports: ('desktop'|'mobile')[] = view === 'both' ? ['desktop','mobile'] : [view];
    if (!this.file.trim()) throw new Error('Create index.html before requesting a preview.');
    const html = this.resolveAssets(this.file);
    const screenshots = [];
    const attachments: NimiMessagePart[] = [];
    for (const viewport of viewports) {
      const png = await takeScreenshot(html, viewport, this.signal);
      this.signal.throwIfAborted();
      const artifact = await this.scope.client.ai.artifacts.uploadStream({ mimeType:'image/png', body:new Uint8Array(await png.arrayBuffer()), signal: this.signal });
      screenshots.push({viewport,full_page:true,image_url:await blobToBase64DataUrl(png),status:'ok'});
      attachments.push({type:'artifact-ref',artifactId:artifact.artifactId,mediaType:artifact.mimeType,displayName:`preview_${viewport}.png`});
    }
    return {answer:`Full-page previews attached in order: ${viewports.join(', ')}.`,display:{screenshots},attachments};
  }

  async execute(call:NimiToolCall):Promise<string | VisualToolResult>{
    this.signal.throwIfAborted();
    if(!this.definitions.some(t=>t.name===call.name))throw new Error('Unavailable tool.');
    const a=object(call.arguments);
    switch(call.name){
      case 'create_file':this.file=text(a.content);this.wrote=true;return 'Saved index.html';
      case 'edit_file': {
        let file = this.file;
        for (const item of list(a.edits)) {
          const edit = object(item), oldText = text(edit.old_text);
          if (typeof edit.new_text !== 'string' || !file.includes(oldText)) {
            throw new Error('Exact source text not found or invalid replacement.');
          }
          const count = edit.count;
          if (typeof count !== 'number' || !Number.isSafeInteger(count) || count === 0 || count < -1) throw new Error('Invalid replacement count.');
          const parts = file.split(oldText);
          const occurrences = count === -1 ? parts.length - 1 : Math.min(count, parts.length - 1);
          file = parts.slice(0, occurrences + 1).join(edit.new_text);
          if (occurrences < parts.length - 1) file += oldText + parts.slice(occurrences + 1).join(oldText);
        }
        this.file = file;
        this.wrote = true;
        return 'Updated index.html';
      }
      case 'retrieve_option': {
        const index = a.option_number;
        if (typeof index !== 'number' || !Number.isInteger(index) || !this.params.optionCodes?.[index-1]) throw new Error('Unknown option.');
        return this.params.optionCodes[index-1];
      }
      case 'save_assets':
        return JSON.stringify(list(a.screenshots).map(index => {
          if (typeof index !== 'number' || !Number.isInteger(index) || !this.screenshots[index-1]) throw new Error('Unknown screenshot.');
          return this.screenshots[index-1];
        }));
      case 'list_document_images': {
        const start = a.start_index;
        if (typeof start !== 'number' || !Number.isInteger(start) || start < 1) throw new Error('start_index must be a positive integer.');
        return JSON.stringify(this.documentAssets.slice(start-1));
      }
      case 'screenshot_preview': return this.capturePreviews(a.viewport);
      case 'generate_images': {
        const images = [], references = [];
        for (const item of list(a.prompts)) {
          const prompt = text(item), url = await blobToBase64DataUrl(await this.generateImage(prompt));
          images.push({url, prompt}); references.push(this.save(url));
        }
        return {answer:JSON.stringify(references),display:{images}};
      }
      case 'edit_images': {
        const source = this.readAsset(text(a.asset)), prompt = text(a.prompt);
        const url = await blobToBase64DataUrl(await this.generateImage(prompt, source));
        return {answer:this.save(url),display:{images:[{image_urls:[source],prompt,result_url:url,status:'ok'}]}};
      }
      case 'remove_backgrounds': {
        const images = [], references = [];
        for (const item of list(a.assets)) {
          const source = this.readAsset(text(item));
          const mask = await this.generateImage(maskInstruction, source);
          const original = await (await fetch(source, {signal:this.signal})).blob();
          const url = await blobToBase64DataUrl(await cutOutForeground(original, mask));
          images.push({image_url:source, result_url:url}); references.push(this.save(url));
        }
        return {answer:JSON.stringify(references),display:{images}};
      }
      case 'extract_assets': {
        const index = a.screenshot;
        if (typeof index !== 'number' || !Number.isInteger(index)) throw new Error('Invalid screenshot number.');
        const source = this.readAsset(this.screenshots[index - 1]);
        const input = this.uploads.get(source);
        if (input?.type !== 'artifact-ref' || !input.artifactId) throw new Error('No such screenshot.');
        const description = text(a.description);
        const {visionLocate} = await this.job({type:'vision-locate',imageArtifactId:input.artifactId,query:description,geometry:'box'}, this.slots.locate!);
        if (!visionLocate || visionLocate.imageArtifactId !== input.artifactId || visionLocate.locations.length !== 1 || visionLocate.locations[0].type !== 'box') {
          throw new Error('No unique matching asset in screenshot.');
        }
        const box = visionLocate.locations[0];
        const bitmap = await createImageBitmap(await (await fetch(source, {signal:this.signal})).blob());
        try {
          const x = Math.floor(box.x1 * bitmap.width), y = Math.floor(box.y1 * bitmap.height);
          const width = Math.ceil(box.x2 * bitmap.width) - x, height = Math.ceil(box.y2 * bitmap.height) - y;
          const canvas = new OffscreenCanvas(width, height);
          canvas.getContext('2d')!.drawImage(bitmap, x, y, width, height, 0, 0, width, height);
          const crop = await blobToBase64DataUrl(await canvas.convertToBlob({type:'image/png'}));
          return {answer:this.save(crop),display:{assets:[{
            description, data_url:crop, status:'ok', image_index:index,
            box_2d:[box.y1,box.x1,box.y2,box.x2].map(n => Math.round(n * 1000)),
          }]}};
        } finally {
          bitmap.close();
        }
      }
      default:throw new Error('Unavailable tool.');
    }
  }
}
