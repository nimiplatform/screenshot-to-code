import { normalizeBabelCdn } from '../../lib/babelCdn';

/** Do not navigate the protected editor or grant its origin to generated HTML. */
export function openIsolatedPreview(code: string) {
  const frame = document.createElement('iframe');
  frame.title = 'Expanded prototype';
  frame.setAttribute('sandbox', 'allow-scripts allow-forms');
  frame.style.cssText = 'width:100%;height:100%;border:0;display:block';
  frame.srcdoc = normalizeBabelCdn(code);
  const blob = new Blob(
    ['<!doctype html><meta charset="utf-8"><title>Prototype preview</title><style>html,body{margin:0;width:100%;height:100%}</style>', frame.outerHTML],
    { type: 'text/html' },
  );
  const url = URL.createObjectURL(blob);
  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  if (!opened) {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'Expanded prototype');
    dialog.style.cssText = 'position:fixed;inset:0;margin:auto;width:96vw;height:94vh;max-width:none;max-height:none;border:0;padding:0;background:white;color:#171923';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Close preview';
    close.style.cssText = 'padding:8px 16px';
    close.onclick = () => dialog.close();
    frame.style.height = 'calc(100% - 42px)';
    dialog.append(close, frame);
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
    close.focus();
  }
}
