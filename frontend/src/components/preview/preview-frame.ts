import { normalizeBabelCdn } from '../../lib/babelCdn';

// Hosted Web supplies a credential-free sandbox. Only its nested stage runs
// prototype code. The desktop renderer already hosts an opaque preview frame.
export function connectPreview(
  frame: HTMLIFrameElement,
  sandboxUrl: string | undefined,
  script: string,
  receive: (event: MessageEvent) => void,
) {
  let ready = false;
  let html: string;
  const stage = () => {
    const host = frame.contentWindow;
    if (!sandboxUrl) return host;
    return host?.length ? host[0] : null;
  };
  function render() {
    if (!sandboxUrl) frame.srcdoc = html;
    else if (ready) frame.contentWindow?.postMessage({ type: 'nimi:sandbox-render', html }, '*');
  }

  function onMessage(event: MessageEvent) {
    if (event.origin !== 'null' || !event.source) return;
    if (sandboxUrl && event.source === frame.contentWindow && event.data?.type === 'nimi:sandbox-ready') {
      ready = true;
      render();
      return;
    }
    if (event.source === stage()) receive(event);
  }

  window.addEventListener('message', onMessage);
  if (sandboxUrl) frame.src = sandboxUrl;
  return {
    update(code: string) {
      const source = normalizeBabelCdn(code);
      const doctype = /^\s*<!doctype\s+html\s*>/i.exec(source)?.[0] ?? '';
      const tag = sandboxUrl ? '<script data-nested>' : '<script>';
      html = doctype + tag + script.replace(/<\/script/gi, '<\\/script') + '</script>' + source.slice(doctype.length);
      render();
    },
    post(data: unknown) { stage()?.postMessage(data, '*'); },
    dispose() { window.removeEventListener('message', onMessage); },
  };
}

export function previewEditor() {
  return document.currentScript?.hasAttribute('data-nested') ? parent.parent : parent;
}
