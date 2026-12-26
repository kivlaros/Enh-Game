import { defineConfig } from 'vite';

// Сервер игры запускается отдельно (ws://localhost:3000/game), прокси не нужен.
export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
  },
});
