import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { defineConfig, type UserConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { nimiAppVitePlugin } from '@nimiplatform/app-tools/vite';

const root = import.meta.dirname;

function previewScript(name: string) {
  return JSON.stringify(buildSync({
    entryPoints: [resolve(root, `frontend/src/components/preview/${name}.ts`)],
    bundle: true, format: 'iife', minify: true, write: false,
  }).outputFiles[0].text);
}

export function createBaseConfig(options?: {
  readonly outDir?: string;
  readonly cacheDir?: string;
  readonly env?: Record<string, string | undefined>;
  readonly release?: boolean;
}): UserConfig {
  const outDir = options?.outDir ?? resolve(root, 'dist/renderer');
  return {
    root: resolve(root, 'frontend'),
    base: './',
    cacheDir: options?.cacheDir ?? resolve(root, '.vite'),
    plugins: [
      nimiAppVitePlugin({
        root,
        credentialMode: 'same-origin-cookie',
        ...(options?.env ? { env: options.env } : {}),
        ...(options?.release !== undefined ? { release: options.release } : {}),
      }),
      react(),
      tailwind(),
      {
        name: 'product-license-notices',
        generateBundle() {
          for (const [file, destination] of [
            ['LICENSE', 'legal/LICENSE.txt'],
            ['licenses/nimi-app-template.txt', 'legal/nimi-app-template.txt'],
            ['frontend/node_modules/modern-screenshot/LICENSE', 'legal/modern-screenshot.txt'],
          ]) {
            this.emitFile({ type: 'asset', fileName: destination, source: readFileSync(resolve(root, file)) });
          }
        },
      },
    ],
    define: {
      __EDITOR_VERSION__: JSON.stringify(JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version),
      __PREVIEW_INSPECTOR__: previewScript('preview-inspector'),
      __PREVIEW_RASTERIZER__: previewScript('rasterize-preview'),
    },
    resolve: {
      alias: { '@': resolve(root, 'frontend/src') },
      dedupe: ['react', 'react-dom'],
    },
    css: { postcss: { plugins: [] } },
    build: { outDir, emptyOutDir: true },
  };
}

export default defineConfig(createBaseConfig());
