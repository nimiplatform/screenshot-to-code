import { resolve } from 'node:path';
import { defineConfig, loadEnv, mergeConfig } from 'vite';
import { nimiWebViteConfig } from '@nimiplatform/app-tools/web';
import base from './vite.config.js';
const root = import.meta.dirname;
export default defineConfig(({ command, mode }) => mergeConfig(mergeConfig(base, {
  cacheDir: resolve(root,'node_modules/.vite-web'), optimizeDeps: { entries:['src/main.web.tsx'] },
  plugins:[{name:'screenshot-to-code-web-entry',transformIndexHtml:{order:'pre',handler:(html:string)=>html.replace('/src/main.tsx','/src/main.web.tsx')}}],
  build:{outDir:resolve(root,'dist-web')},
}), nimiWebViteConfig({credentialMode:'same-origin-cookie', root, env:{...loadEnv(mode,root,''),...process.env}, serve:command==='serve', release:mode==='web-release'})));
