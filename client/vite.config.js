import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Relative base makes the built site work from any GitHub Pages project path.
// envDir points at the repo root so the existing root .env is picked up when
// running the client workspace (Vite's default is the client folder).
export default defineConfig({
  plugins: [react()],
  base: './',
  envDir: path.resolve(__dirname, '..'),
  build: {
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) return 'firebase';
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) return 'react-vendor';
          if (id.includes('/src/data/') || id.includes('\\src\\data\\')) return 'seed-data';
        },
      },
    },
  },
});
