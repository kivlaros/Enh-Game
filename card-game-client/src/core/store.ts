// Состояние приложения: экран, комната, gamestate, роль, тосты.

import { DEFAULT_SERVER_URL } from '../config';
import type { GameStateView, Room, SocketRole } from '../protocol/messages';
import type { SocketStatus } from './socket';

export type Screen = 'connection' | 'home' | 'lobby' | 'game' | 'spectator';

export type ToastKind = 'error' | 'info';

export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

export interface AppState {
  /** Растёт при каждом изменении, которое должно перерисовать экран. Тосты не двигают rev. */
  rev: number;
  screen: Screen;
  connection: SocketStatus;
  connectionDetail: string | null;
  serverUrl: string;
  playerId: string | null;
  role: SocketRole | null;
  room: Room | null;
  gamestate: GameStateView | null;
  /** Карта из руки, для которой сейчас выбирается цель (chosenEnemy). */
  pendingTargetCardId: string | null;
  toasts: Toast[];
}

export function initialState(): AppState {
  return {
    rev: 0,
    screen: 'connection',
    connection: 'idle',
    connectionDetail: null,
    serverUrl: DEFAULT_SERVER_URL,
    playerId: null,
    role: null,
    room: null,
    gamestate: null,
    pendingTargetCardId: null,
    toasts: [],
  };
}

type Patch = Partial<AppState> | ((state: AppState) => Partial<AppState>);

export type StateListener = (state: AppState, previous: AppState) => void;

export class Store {
  private state: AppState;
  private listeners = new Set<StateListener>();

  constructor(state: AppState) {
    this.state = state;
  }

  get(): AppState {
    return this.state;
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Изменение, которое перерисовывает экран. */
  set(patch: Patch): void {
    this.apply(patch, true);
  }

  /** Изменение без перерисовки экрана (используется для тостов). */
  setSilently(patch: Patch): void {
    this.apply(patch, false);
  }

  private apply(patch: Patch, bumpRev: boolean): void {
    const previous = this.state;
    const partial = typeof patch === 'function' ? patch(previous) : patch;
    this.state = {
      ...previous,
      ...partial,
      rev: bumpRev ? previous.rev + 1 : previous.rev,
    };
    for (const listener of this.listeners) listener(this.state, previous);
  }
}
