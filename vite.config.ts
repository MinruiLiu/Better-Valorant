import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import electron from 'vite-plugin-electron/simple'
import renderer from 'vite-plugin-electron-renderer'

export default defineConfig({
  plugins: [
    react(),
    renderer(),
    electron({
      main: {
        entry: 'electron/main.ts',
        vite: {
          build: {
            rollupOptions: {
              /**
               * Bundling `ws` pulls optional `bufferutil` / `utf-8-validate` into static imports
               * and crashes at runtime. Keep `ws` as a normal Node dependency.
               */
              external: ['ws'],
            },
          },
        },
      },
      preload: {
        input: 'electron/preload.ts',
        vite: {
          build: {
            rollupOptions: {
              output: {
                /**
                 * With `"type": "module"`, the plugin defaults to `preload.mjs` while the bundle is still CJS (`require('electron')`).
                 * Loading it as ESM can throw before `contextBridge` runs → no `window.electronAPI`.
                 */
                entryFileNames: 'preload.cjs',
              },
            },
          },
        },
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  base: './',
})
