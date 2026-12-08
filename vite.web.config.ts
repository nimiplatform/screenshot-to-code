import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import { createBaseConfig } from './vite.config.js';

const root = import.meta.dirname;

export default defineConfig(({ mode }) =>
  createBaseConfig({
    outDir: resolve(root, 'dist-web'),
    cacheDir: resolve(root, 'node_modules/.vite-web'),
    env: { ...loadEnv(mode, root, ''), ...process.env },
    release: mode === 'web-release',
  }),
);
