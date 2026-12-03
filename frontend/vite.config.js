import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development, Vite proxies /api to the backend (like nginx does in production).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: { '/api': process.env.API_URL || 'http://localhost:3000' },
  },
});
