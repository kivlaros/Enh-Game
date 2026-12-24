import { Elysia } from 'elysia';
import { parseCommand } from './protocol';
import { RoomManager } from './room-manager/room-manager';

export function createApp() {
  const rooms = new RoomManager();
  return new Elysia().ws('/game', {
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