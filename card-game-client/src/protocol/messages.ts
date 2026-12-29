// Типы WebSocket-протокола. Источник истины — ../WEBSOCKET.md в корне проекта.

/** Роль соединения в комнате: игрок или наблюдатель. */
export type SocketRole = 'player' | 'spectator';

export type RoomStatus = 'waiting' | 'playing' | 'finished';

export interface LobbyPlayer {
  playerId: string;
  name: string;
  ready: boolean;
}

/** Комната лобби (см. раздел 3 WEBSOCKET.md). */
export interface Room {
  roomId: string;
  name: string;
  hostId: string;
  maxPlayers: number;
  status: RoomStatus;
  players: LobbyPlayer[];
}

export interface CardEffect {
  keyword: string;
  value?: number;
  target?: string;
  optional?: boolean;
  condition?: string;
  then?: CardEffect[];
  cardId?: string;
  /** Для look: какие решения доступны после просмотра. */
  options?: LookOption[];
}

/** Что можно сделать с просмотренными верхними картами колоды. */
export type LookOption = 'take' | 'destroy' | 'return' | 'skip';

/** Текущая атака, ожидающая решений о защите. */
export interface PendingDefense {
  requestId: string;
  attackerId: string;
  cardId: string;
  cardName: string;
  chosenTargetId?: string;
  targetIds: string[];
  awaitingIds: string[];
  defendedIds: string[];
  attackEffects: CardEffect[];
}

/** Ожидание решения по верхним картам своей колоды. */
export interface PendingLook {
  requestId: string;
  playerId: string;
  cardId: string;
  cardName: string;
  cards: Card[];
  options: LookOption[];
}

/** Карта в руке, на рынке или в сбросе. */
export interface Card {
  id: string;
  name: string;
  type: string;
  cost: number;
  power?: number;
  victoryPoints?: number;
  isPermanent?: boolean;
  image?: string;
  onPlayEffects?: CardEffect[];
  attackEffects?: CardEffect[];
  defenseEffects?: CardEffect[];
  groupAttackEffects?: CardEffect[];
  instanceId: string;
  ownerId?: string;
}

export interface DeadToken {
  id: string;
  name: string;
  victoryPointsPenalty?: number;
  reviveHealth?: number;
}

/** Персональная проекция игрока в gamestate: чужие руки всегда пустые. */
export interface PlayerView {
  id: string;
  name: string;
  health: number;
  maxHealth: number;
  powerThisTurn: number;
  handCount: number;
  drawDeckCount: number;
  hand: Card[];
  discardPile: Card[];
  playArea: Card[];
  permanentArea: Card[];
  deadTokens: DeadToken[];
  defenseUsed?: boolean;
}

/** Персональный снимок игры, который присылает сервер. */
export interface GameStateView {
  gameId: string;
  turnOrder: string[];
  currentTurnIndex: number;
  phase: string;
  log: string[];
  mainDeckCount: number;
  legendStackCount: number;
  market: Card[];
  wildMagicDeck: Card[];
  limpWandDeck: Card[];
  mayhemDiscard: Card[];
  destroyedCards: Card[];
  deadTokensPool: DeadToken[];
  players: PlayerView[];
  grandPrizeHolderId?: string;
  rlyehControllerId?: string;
  pendingDefense?: PendingDefense;
  pendingLook?: PendingLook;
}

/**
 * Команды клиента. Отправляем только их и только с полями из документа:
 * сервер определяет отправителя по соединению и не ждёт лишних данных.
 */
export type ClientCommand =
  | { type: 'create'; playerName: string; roomName?: string; maxPlayers: number }
  | { type: 'join'; playerName: string; roomId: string }
  | { type: 'obs'; roomId: string }
  | { type: 'ready'; ready: boolean }
  | { type: 'start' }
  | { type: 'leave' }
  | { type: 'PLAY_CARD'; payload: { cardInstanceId: string; targetPlayerId?: string } }
  | { type: 'BUY_CARD'; payload: { zone: 'market'; cardIndex: number } }
  | { type: 'BUY_CARD'; payload: { zone: 'wildMagic' } }
  | { type: 'END_TURN' }
  | { type: 'DEFEND'; payload: { cardInstanceId: string } }
  | { type: 'DECLINE_DEFEND' }
  | { type: 'RESOLVE_LOOK'; payload: { action: LookOption; cardInstanceId?: string } };

/** Сообщения сервера. */
export type ServerMessage =
  | { type: 'roomCreated'; room: Room; playerId: string }
  | { type: 'joined'; room: Room; playerId: string }
  | { type: 'message'; st: string; room: Room }
  | { type: 'playerJoined'; room: Room; players: LobbyPlayer[] }
  | { type: 'playerReady'; room: Room; players: LobbyPlayer[] }
  | { type: 'playerLeft'; room: Room; players: LobbyPlayer[] }
  | { type: 'roomClosed'; room: Room; players: LobbyPlayer[] }
  | { type: 'gameStarted'; gameState: GameStateView }
  | { type: 'gamestate'; gamestate: GameStateView }
  | { type: 'left' }
  | { type: 'error'; message: string };
