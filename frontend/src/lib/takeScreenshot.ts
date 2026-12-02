import { normalizeBabelCdn } from "./babelCdn";

declare const __PREVIEW_RASTERIZER__: string;

export const previewSizes = { desktop: [1280, 832], mobile: [342, 684] } as const;

export function takeScreenshot(html: string, device: keyof typeof previewSizes, signal: AbortSignal): Promise<Blob> {
  signal.throwIfAborted();
  const [width, height] = previewSizes[device];
  const frame = document.createElement("iframe");
  frame.title = `Rendering ${device} prototype screenshot`;
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.sandbox.add("allow-scripts");
  // Keep layout active while avoiding interaction and obscuring the editor.
  frame.style.cssText = `position:fixed;top:0;left:0;width:${width}px;height:${height}px;opacity:0;pointer-events:none;border:0;z-index:-1`;
  const code = normalizeBabelCdn(html);
  const doctype = /^\s*<!doctype\s+html\s*>/i.exec(code)?.[0] ?? "";
  frame.srcdoc = doctype + "<script>" + __PREVIEW_RASTERIZER__.replace(/<\/script/gi, "<\\/script") + "</script>" + code.slice(doctype.length);

  return new Promise((resolve, reject) => {
    function finish(result: Blob | Error) {
      clearTimeout(timer);
      window.removeEventListener("message", receive);
      signal.removeEventListener("abort", abort);
      frame.remove();
      if (result instanceof Error) reject(result); else resolve(result);
    }
    function abort() { finish(new Error("Preview capture cancelled.")); }
    function receive(event: MessageEvent) {
      if (event.source !== frame.contentWindow || event.origin !== "null" || event.data?.type !== "prototype-screenshot") return;
      if (typeof event.data.error === "string") {
        finish(new Error(event.data.error.slice(0, 500)));
        return;
      }
      const image: unknown = event.data.image;
      if (!(image instanceof Blob)) finish(new Error("No image file arrived from the preview."));
      else if (image.type !== "image/png") finish(new Error(`Preview capture returned ${image.type || "an untyped file"}; PNG is required.`));
      else if (!image.size) finish(new Error("The preview returned an empty PNG."));
      else if (image.size > 20 * 1024 * 1024) finish(new Error(`The preview PNG exceeds 20 MiB (${image.size} bytes).`));
      else finish(image);
    }
    const timer = window.setTimeout(() => finish(new Error(`${device} preview capture timed out.`)), 30000);
    signal.addEventListener("abort", abort, { once: true });
    window.addEventListener("message", receive);
    document.body.appendChild(frame);
  });
}
