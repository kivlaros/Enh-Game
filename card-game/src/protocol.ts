import type { ClientAction, LookOption } from './types/types';

export type Command = ClientAction
  | { type: 'create'; playerName: string; roomName: string; maxPlayers: number }
  | { type: 'join'; playerName: string; roomId: string }
  | { type: 'obs'; roomId: string }
  | { type: 'ready'; ready: boolean }
  | { type: 'start' }
  | { type: 'leave' };

function fields(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Ожидается JSON-объект');
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, key: string) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Проверьте ${key}`);
  return value.trim();
}

export function parseCommand(raw: unknown): Command {
  const data = fields(raw);
  const { type } = data;
  switch (type) {
    case 'create': {
      const maxPlayers = data.maxPlayers ?? 4;
      if (typeof maxPlayers !== 'number' || !Number.isSafeInteger(maxPlayers) || maxPlayers < 2) {
        throw new Error('maxPlayers: целое число от 2');
      }
      const roomName = typeof data.roomName === 'string' ? data.roomName.trim() : '';
      return { type, maxPlayers, roomName, playerName: text(data.playerName, 'playerName') };
    }
    case 'join':
      return { type, roomId: text(data.roomId, 'roomId'), playerName: text(data.playerName, 'playerName') };
    case 'obs': return { type, roomId: text(data.roomId, 'roomId') };
    case 'ready':
      if (typeof data.ready !== 'boolean') throw new Error('ready: нужен boolean');
      return { type, ready: data.ready };
    case 'start': case 'leave': case 'END_TURN': case 'DECLINE_DEFEND': return { type };
    case 'DEFEND': {
      const p = fields(data.payload);
      return { type, payload: { cardInstanceId: text(p.cardInstanceId, 'cardInstanceId') } };
    }
    case 'PLAY_CARD': {
      const p = fields(data.payload);
      return { type, payload: {
        cardInstanceId: text(p.cardInstanceId, 'cardInstanceId'),
        targetPlayerId: p.targetPlayerId == null ? undefined : text(p.targetPlayerId, 'targetPlayerId'),
      } };
    }
    case 'BUY_CARD': {
      const { zone, cardIndex } = fields(data.payload);
      if (zone === 'wildMagic') return { type, payload: { zone } };
      if (zone !== 'market' || typeof cardIndex !== 'number' || !Number.isSafeInteger(cardIndex) || cardIndex < 0) {
        throw new Error('Проверьте zone и cardIndex');
      }
      return { type, payload: { zone, cardIndex } };
    }
    case 'RESOLVE_LOOK': {
      const p = fields(data.payload);
      const allowed = ['take', 'destroy', 'return', 'skip'];
      if (typeof p.action !== 'string' || !allowed.includes(p.action)) {
        throw new Error('Проверьте action для RESOLVE_LOOK');
      }
      return { type, payload: {
        action: p.action as LookOption,
        cardInstanceId: p.cardInstanceId == null ? undefined : text(p.cardInstanceId, 'cardInstanceId'),
      } };
    }
    default: throw new Error('Неизвестная или пока не реализованная команда');
  }
}