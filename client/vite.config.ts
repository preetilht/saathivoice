import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The browser only ever talks to its own origin (:5173). Vite forwards /api and /ws
// to the backend, so there is no CORS, and the same build works on localhost, a LAN IP
// (phone on the same Wi-Fi) or a cloud preview URL.
// API_TARGET is http://server:4000 inside docker compose and localhost for local dev.
const target = process.env.API_TARGET ?? 'http://localhost:4000';

const proxy = {
  '/api': { target, changeOrigin: true },
  '/ws': { target: target.replace(/^http/, 'ws'), ws: true, changeOrigin: true },
};

export default defineConfig({
  plugins: [react()],
  server: { host: '0.0.0.0', port: 5173, strictPort: true, proxy, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 5173, strictPort: true, proxy, allowedHosts: true },
});
