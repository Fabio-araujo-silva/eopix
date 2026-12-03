import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// O front mora em web/. Em desenvolvimento, /api vai pro servidor local
// (scripts/dev.mjs sobe os dois).
export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: {
    port: Number(process.env.PORTA) || 5270,
    strictPort: true,
    proxy: { '/api': `http://localhost:${Number(process.env.PORTA_API) || 5271}` },
  },
});
