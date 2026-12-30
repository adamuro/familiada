import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { gameServer } from './server/gameServer.ts';

export default defineConfig({
  plugins: [react(), gameServer()],
  server: {
    // Rok premiery Familiady. Port jest sztywny, żeby panel i tablica
    // nie wylądowały przypadkiem na dwóch różnych serwerach.
    port: 1994,
    strictPort: true,
    watch: { ignored: ['**/data/**'] },
  },
});
