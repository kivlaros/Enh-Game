// Общие константы клиента.

export const DEFAULT_SERVER_URL = 'ws://localhost:3000/game';

/** Базовый HTTP-адрес сервера (для картинок карт: /static/...). */
export const SERVER_HTTP_URL = DEFAULT_SERVER_URL.replace(/^ws/, 'http').replace(/\/game$/, '');

/** Ключ localStorage с именем игрока (чтобы не вводить каждый раз). */
export const PLAYER_NAME_KEY = 'card-game-client:player-name';

/** Сколько живёт тост с ошибкой или уведомлением. */
export const TOAST_TTL_MS = 5000;
