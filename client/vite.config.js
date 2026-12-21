import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base makes the built site work from any GitHub Pages project path.
export default defineConfig({
  plugins: [react()],
  base: './',
});
