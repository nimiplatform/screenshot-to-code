import type { NimiAppScope } from "@nimiplatform/kit/core/app-session";
import { collectNimiTextStream, createNimiLocalAppTextModel } from "@nimiplatform/sdk/ai";
import { generateCode } from "../generateCode";
import { EditorTheme, type FullGenerationSettings } from "../types";
import { Stack } from "./stacks";
import { PrototypeTools } from "./prototype-tools";

const settings: FullGenerationSettings = {
  isTermOfServiceAccepted:false,editorTheme:EditorTheme.COBALT,recordRuns:false,isImageGenerationEnabled:true,
  generatedCodeConfig:Stack.HTML_CSS,selectedDesignSystemId:null,generationType:"create",inputMode:"text",prompt:{text:"Show a vase",images:[]},
};

jest.mock("@nimiplatform/sdk/types", () => ({extractNimiErrorFields:() => ({})}));
jest.mock("@nimiplatform/sdk/ai", () => ({collectNimiTextStream:jest.fn(),createNimiLocalAppTextModel:jest.fn()}));
jest.mock("@nimiplatform/kit/core/app-record-storage", () => ({createNimiAppRecordStore:jest.fn()}));

test("an uncertain image job stops the variant before it can submit a second model or image request", async () => {
  const submit = jest.fn().mockRejectedValue(new Error("Image submission timed out"));
  const record = {configRef:"user-config", name:"Editor", revision:"revision-1"};
  const scope = {
    signal:new AbortController().signal,
    client:{
      aiConfig:{get:async () => ({record, revision:record.revision, effectiveSelections:[
        {capabilityContract:"text.generate",state:"ready"}, {capabilityContract:"image.generate",state:"ready"},
      ]})},
      ai:{scenarioJobs:{submit}}, storage:{assets:{}},
    },
  } as unknown as NimiAppScope;
  const streamText = jest.fn().mockResolvedValue([]);
  (createNimiLocalAppTextModel as jest.Mock).mockReturnValue({streamText});
  const call = {id:"1",name:"generate_images",arguments:{prompts:["An orange vase"]}};
  (collectNimiTextStream as jest.Mock).mockResolvedValue({finishReason:"tool-calls",toolCalls:[call],outputItems:[{type:"tool-call",toolCall:call}]});
  const onVariantError=jest.fn(), onCancel=jest.fn(), onComplete=jest.fn();
  await generateCode(scope,new AbortController().signal,settings,{onVariantError,onCancel,onComplete});
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit.mock.calls[0][0]).not.toHaveProperty("outputFormat");
  expect(streamText).toHaveBeenCalledTimes(1);
  expect(onVariantError).toHaveBeenCalledWith(0, "Image submission timed out", false);
  expect(onCancel).toHaveBeenCalledWith("request_failed",expect.any(String));
  expect(onComplete).not.toHaveBeenCalled();
});

test("imported HTML exposes numbered embedded images and preview width choices to the configured model", async () => {
  const first="data:image/png;base64,AA==", second="data:image/png;base64,AQ==";
  const source=`<main><img src="${first}"><img src="${second}"></main>`;
  const tools = new PrototypeTools({} as NimiAppScope,new AbortController().signal,
    {...settings,fileState:{path:"index.html",content:source}},"chosen",new Map());
  const call=(name:string,args:Record<string,string|number>)=>tools.execute({id:"call",name,arguments:args});
  for (const name of ["list_document_images","screenshot_preview"]) {
    const declaration = tools.definitions.find(tool => tool.name === name);
    expect(declaration).toMatchObject({inputSchema:{type:"object",required:[name === "list_document_images" ? "start_index" : "viewport"]}});
  }
  const references=JSON.parse(await call("list_document_images",{start_index:2}) as string);
  expect(references).toHaveLength(1);
  expect(tools.resolveAssets(references[0])).toEqual(second);
  await expect(call("screenshot_preview",{viewport:"invalid"})).rejects.toThrow(/desktop, mobile or both/);
});
