import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist', assetsInlineLimit: 4096, chunkSizeWarningLimit: 2000 },
  server: { host: '127.0.0.1', port: 5199 },
});
