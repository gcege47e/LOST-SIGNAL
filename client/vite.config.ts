import { defineConfig } from 'vite';

const allowed = process.env.ALLOWED_HOST ? [process.env.ALLOWED_HOST] : [];

export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: allowed,
    proxy: {
      '/matchmake': {
        target: 'http://127.0.0.1:2567',
        changeOrigin: true,
        ws: true,
      },
      '/sector09': {
        target: 'http://127.0.0.1:2567',
        changeOrigin: true,
        ws: true,
      },
      // Colyseus opens its room socket on /<processId>/<roomId>?sessionId=...
      '^/[A-Za-z0-9_-]{8,14}/[A-Za-z0-9_-]{8,14}(\\?|$)': {
        target: 'http://127.0.0.1:2567',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 4000,
    sourcemap: false,
  },
  resolve: {
    dedupe: ['@babylonjs/core'],
  },
});
