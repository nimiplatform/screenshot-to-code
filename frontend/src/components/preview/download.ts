import { strToU8, zipSync } from 'fflate';
import { normalizeBabelCdn } from '../../lib/babelCdn';

/** Export the actual source without running it or making network requests from generated URLs. */
export function projectZip(code: string): Uint8Array<ArrayBuffer> {
  if (!code.trim()) throw new Error('There is no source code to export.');
  const entries: Record<string, Uint8Array> = {};
  const references = new Map<string, string>();
  const html = normalizeBabelCdn(code).replace(/data:image\/(png|jpe?g|gif|webp|avif|svg\+xml);base64,([a-z0-9+/]+={0,2})(?=[\s'"`)<,]|$)/gi, (url: string, mime: string, data: string) => {
    const previous = references.get(url); if (previous) return previous;
    const ext = mime.toLowerCase().replace('svg+xml', 'svg').replace('jpeg', 'jpg');
    const path = `assets/image-${references.size + 1}.${ext}`;
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    entries[path] = bytes; references.set(url, path); return path;
  });
  entries['index.html'] = strToU8(html);
  return new Uint8Array(zipSync(entries));
}

export function downloadCode(code: string) {
  const blob = new Blob([projectZip(code)], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = 'screenshot-to-code-export.zip';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
