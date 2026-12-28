import { Elysia } from 'elysia';
import { parseCommand } from './protocol';
import { RoomManager } from './room-manager/room-manager';

export function createApp(options: { testHands?: boolean } = {}) {
  const rooms = new RoomManager(options);
  return new Elysia()
    // Раздача изображений карт: GET /static/<файл>.png
    .get('/static/*', ({ params }: { params: Record<string, string> }) => {
      const name = params['*'] ?? '';
      if (!name || name.includes('..')) return new Response('Not found', { status: 404 });
      return Bun.file(`src/static/${name}`);
    })
    .ws('/game', {
    message(ws, message) {
      try {
        rooms.handle(ws, parseCommand(message));
      } catch (error) {
        ws.send({ type: 'error', message: error instanceof Error ? error.message : 'Ошибка команды' });
      }
    },
    close(ws) {
      rooms.leave(ws.id);
    },
  });
}

if (import.meta.main) createApp().listen(3000);