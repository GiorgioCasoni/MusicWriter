import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: {
    build: {
      rolldownOptions: { input: { index: resolve('src/main/index.ts') } },
    },
  },
  preload: {
    build: {
      // Sandboxed preload scripts must be CommonJS: ESM preloads are not supported with `sandbox: true`.
      externalizeDeps: false,
      rolldownOptions: {
        input: { index: resolve('src/preload/index.ts') },
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: {
    root: resolve('src/ui'),
    build: {
      rolldownOptions: {
        input: {
          index: resolve('src/ui/index.html'),
          print: resolve('src/ui/print.html'),
          layout: resolve('src/ui/layout.html'),
        },
      },
    },
    plugins: [react()],
  },
});
