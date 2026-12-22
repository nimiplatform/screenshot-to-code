import { previewEditor } from './preview-frame';
import { createContext, destroyContext, domToBlob } from "modern-screenshot";

// This script runs inside the opaque-origin prototype frame.
const editor = previewEditor();
window.addEventListener("load", async () => {
  try {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const root = document.documentElement;
    const width = innerWidth;
    const height = Math.max(innerHeight, root.scrollHeight);
    if (height > 16384) throw new Error("The page exceeds the full-page preview height limit.");

    let failedImage = false;
    const context = await createContext(root, {
      width, height, scale: 1, backgroundColor: "#fff",
      filter: node => node.nodeName !== "SCRIPT",
      fetch: { requestInit: { credentials: "omit" }, placeholderImage: () => { failedImage = true; return ""; } },
    });
    // Sibling documents of an opaque frame are inaccessible. Copy computed
    // styles in full instead of comparing them with a live iframe's defaults.
    context.sandbox = document.createElement("iframe");
    try {
      const image = await domToBlob(context);
      if (failedImage) throw new Error("A referenced image could not be captured.");
      editor.postMessage({ type: "prototype-screenshot", image }, "*");
    } finally {
      destroyContext(context);
    }
  } catch (error) {
    editor.postMessage({ type: "prototype-screenshot", error: String(error) }, "*");
  }
}, { once: true });
