import { defineConfig } from 'vite';

// base './' = funziona su GitHub Pages in qualunque sottocartella (https://utente.github.io/nome-repo/)
export default defineConfig({
  base: './',
  server: { host: true, port: 5173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
});
