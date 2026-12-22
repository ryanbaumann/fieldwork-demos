import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(() => {
  return {
    base: './',
    server: {
      port: 3004,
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
