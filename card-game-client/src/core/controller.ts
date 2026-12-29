// Контроллер: превращает сообщения сервера в состояние и отправляет команды.

import { PLAYER_NAME_KEY, TOAST_TTL_MS } from '../config';
import type { ClientCommand, LookOption, ServerMessage } from '../protocol/messages';
import type { GameSocket, SocketStatus } from './socket';
import type { Screen, Store, Toast, ToastKind } from './store';

let nextToastId = 0;

export interface CreateRoomInput {
  playerName: string;
  roomName: string;
  maxPlayers: number;
}

export class AppController {
  constructor(
    private readonly store: Store,
    private readonly socket: GameSocket,
  ) {}

  // ---------- Соединение ----------

  connect(url: string): void {
    const serverUrl = url.trim();
    if (!serverUrl) {
      this.notify('Укажите адрес WebSocket-сервера', 'error');
      return;
    }
    this.store.set({ serverUrl });
    this.socket.connect(serverUrl);
  }

  disconnect(): void {
    this.socket.disconnect();
  }

  showConnectionScreen(): void {
    this.store.set({ screen: 'connection' });
  }

  /** Возврат на главный экран; если мы в комнате — сначала выходим из неё. */
  goHome(): void {
    if (this.store.get().room) {
      this.leaveRoom();
      return;
    }
    this.store.set({ screen: 'home' });
  }

  onStatus(status: SocketStatus, detail?: string): void {
    const state = this.store.get();

    if (status === 'connecting') {
      this.store.set({ connection: 'connecting', connectionDetail: null });
      return;
    }

    if (status === 'open') {
      const screen: Screen = state.screen === 'connection' ? 'home' : state.screen;
      this.store.set({ connection: 'open', connectionDetail: null, screen });
      return;
    }

    if (status === 'closed') {
      const lostSession = Boolean(state.playerId || state.room || state.role);
      this.store.set({
        connection: 'closed',
        connectionDetail: detail ?? 'Соединение закрыто',
        screen: state.screen === 'connection' ? 'connection' : 'home',
        playerId: null,
        role: null,
        room: null,
        gamestate: null,
        pendingTargetCardId: null,
      });
      if (lostSession) this.notify('Соединение с сервером потеряно', 'error');
    }
  }

  onInvalidMessage(raw: string): void {
    console.warn('Некорректное сообщение от сервера:', raw);
    this.notify('Сервер прислал некорректное сообщение', 'error');
  }

  // ---------- Сообщения сервера ----------

  onServerMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'roomCreated':
      case 'joined':
        this.store.set({
          room: message.room,
          playerId: message.playerId,
          role: 'player',
          screen: 'lobby',
          gamestate: null,
          pendingTargetCardId: null,
        });
        return;

      case 'message':
        // Ответ на obs: комната для наблюдения.
        this.store.set({
          room: message.room,
          role: 'spectator',
          screen: 'spectator',
          gamestate: null,
          pendingTargetCardId: null,
        });
        this.notify(`Наблюдение за комнатой «${message.room.name}»`);
        return;

      case 'playerJoined':
      case 'playerReady':
        this.store.set({ room: message.room });
        return;

      case 'playerLeft': {
        const state = this.store.get();
        const gameWasInterrupted = state.gamestate !== null;
        this.store.set({
          room: message.room,
          gamestate: null,
          pendingTargetCardId: null,
          screen: state.role === 'spectator' ? 'spectator' : 'lobby',
        });
        this.notify(
          gameWasInterrupted ? 'Игрок покинул комнату — партия прервана' : 'Игрок покинул комнату',
          gameWasInterrupted ? 'error' : 'info',
        );
        return;
      }

      case 'roomClosed':
        this.resetSession();
        this.store.set({ screen: 'home' });
        this.notify('Комната закрыта');
        return;

      case 'gameStarted':
        this.store.set({
          gamestate: message.gameState,
          pendingTargetCardId: null,
          screen: this.gameScreen(),
        });
        return;

      case 'gamestate':
        this.store.set({
          gamestate: message.gamestate,
          pendingTargetCardId: null,
          screen: this.gameScreen(),
        });
        return;

      case 'left':
        this.resetSession();
        this.store.set({ screen: 'home' });
        return;

      case 'error':
        this.notify(message.message, 'error');
        return;

      default:
        console.warn('Неизвестное сообщение от сервера:', message);
    }
  }

  // ---------- Команды лобби ----------

  createRoom({ playerName, roomName, maxPlayers }: CreateRoomInput): void {
    const name = playerName.trim();
    if (!name) {
      this.notify('Введите имя игрока', 'error');
      return;
    }
    this.savePlayerName(name);
    const title = roomName.trim();
    this.send(
      title
        ? { type: 'create', playerName: name, roomName: title, maxPlayers }
        : { type: 'create', playerName: name, maxPlayers },
    );
  }

  joinRoom(playerName: string, roomId: string): void {
    const name = playerName.trim();
    const id = roomId.trim();
    if (!name) {
      this.notify('Введите имя игрока', 'error');
      return;
    }
    if (!id) {
      this.notify('Введите код комнаты', 'error');
      return;
    }
    this.savePlayerName(name);
    this.send({ type: 'join', playerName: name, roomId: id });
  }

  observeRoom(roomId: string): void {
    const id = roomId.trim();
    if (!id) {
      this.notify('Введите код комнаты', 'error');
      return;
    }
    this.send({ type: 'obs', roomId: id });
  }

  setReady(ready: boolean): void {
    this.send({ type: 'ready', ready });
  }

  startGame(): void {
    this.send({ type: 'start' });
  }

  leaveRoom(): void {
    this.send({ type: 'leave' });
  }

  // ---------- Игровые команды ----------

  playCard(cardInstanceId: string, targetPlayerId?: string): void {
    this.send({
      type: 'PLAY_CARD',
      payload: targetPlayerId ? { cardInstanceId, targetPlayerId } : { cardInstanceId },
    });
  }

  buyMarketCard(cardIndex: number): void {
    this.send({ type: 'BUY_CARD', payload: { zone: 'market', cardIndex } });
  }

  buyWildMagic(): void {
    this.send({ type: 'BUY_CARD', payload: { zone: 'wildMagic' } });
  }

  endTurn(): void {
    this.send({ type: 'END_TURN' });
  }

  /** Ответить на атаку картой защиты с руки. */
  defend(cardInstanceId: string): void {
    this.send({ type: 'DEFEND', payload: { cardInstanceId } });
  }

  /** Отказаться от защиты: атака применяется в полном объёме. */
  declineDefense(): void {
    this.send({ type: 'DECLINE_DEFEND' });
  }

  /** Решение по верхним картам своей колоды после эффекта look. */
  resolveLook(action: LookOption, cardInstanceId?: string): void {
    this.send({
      type: 'RESOLVE_LOOK',
      payload: cardInstanceId ? { action, cardInstanceId } : { action },
    });
  }

  /** Включает режим выбора противника для карты с целью chosenEnemy. */
  beginTargeting(cardInstanceId: string): void {
    this.store.set({ pendingTargetCardId: cardInstanceId });
  }

  cancelTargeting(): void {
    this.store.set({ pendingTargetCardId: null });
  }

  chooseTarget(targetPlayerId: string): void {
    const { pendingTargetCardId } = this.store.get();
    if (!pendingTargetCardId) return;
    this.store.set({ pendingTargetCardId: null });
    this.playCard(pendingTargetCardId, targetPlayerId);
  }

  // ---------- Имя игрока ----------

  get savedPlayerName(): string {
    try {
      return localStorage.getItem(PLAYER_NAME_KEY) ?? '';
    } catch {
      return '';
    }
  }

  savePlayerName(name: string): void {
    try {
      localStorage.setItem(PLAYER_NAME_KEY, name);
    } catch {
      // Приватный режим или запрет storage — просто не запоминаем имя.
    }
  }

  // ---------- Тосты ----------

  notify(message: string, kind: ToastKind = 'info'): void {
    const toast: Toast = { id: ++nextToastId, kind, message };
    this.store.setSilently(state => ({ toasts: [...state.toasts, toast].slice(-4) }));
    window.setTimeout(() => this.dismissToast(toast.id), TOAST_TTL_MS);
  }

  dismissToast(id: number): void {
    this.store.setSilently(state => ({ toasts: state.toasts.filter(toast => toast.id !== id) }));
  }

  // ---------- Внутреннее ----------

  private send(command: ClientCommand): void {
    if (!this.socket.send(command)) {
      this.notify('Нет соединения с сервером', 'error');
    }
  }

  private gameScreen(): Screen {
    return this.store.get().role === 'spectator' ? 'spectator' : 'game';
  }

  private resetSession(): void {
    this.store.set({
      playerId: null,
      role: null,
      room: null,
      gamestate: null,
      pendingTargetCardId: null,
    });
  }
}
