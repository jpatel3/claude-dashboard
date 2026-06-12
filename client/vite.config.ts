import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // http-proxy rewrites Host to the target authority by default, satisfying the server's ALLOWED_HOSTS list
    proxy: { '/api': 'http://127.0.0.1:3456' },
  },
});
