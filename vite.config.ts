import fs from 'fs'
import path from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import {
  extensionReloaderBuildStep,
  extensionReloaderWatchExternal,
  extensionReloaderWebSocket
} from 'vite-plugin-extension-reloader'

// const manifestPath = path.resolve(__dirname, 'public/manifest.json');
// const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

export default defineConfig({
  plugins: [
    react(),
    extensionReloaderBuildStep('public/manifest.json'),
    extensionReloaderWatchExternal('src/**/*'),
    extensionReloaderWebSocket({ port: 3001 })

  ],
  build: {
    outDir: 'dist/animedown',
    sourcemap: true,
    minify: false, 
    rollupOptions: {
      input: {
        background: 'src/background.ts',
        content: 'src/content.ts',
        popup: 'src/popup.tsx',
      },
      output: {
        entryFileNames: '[name].js'
      }
    }
  }
})
