import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The backend proxy owns the same-origin Gemini API routes. Start your API
// server or point PROXY_TARGET at an existing backend, then Vite forwards
// local /api calls (default: http://localhost:8080).
export default defineConfig(() => {
  return {
    base: './',
    server: {
      port: 3000,
      host: '127.0.0.1',
      fs: {
        strict: 'extended' as const,
        allow: ['.', '../shared'],
      },
      proxy: {
        '/api': {
          target: process.env.PROXY_TARGET || 'http://localhost:8080',
          changeOrigin: true,
        },
      },
    },
    plugins: [react()],
  };
});
