// Транспорт WebSocket: подключение, очередь команд до onopen, обработка обрыва.

import type { ClientCommand, ServerMessage } from '../protocol/messages';

export type SocketStatus = 'idle' | 'connecting' | 'open' | 'closed';

interface SocketCallbacks {
  onMessage?: (message: ServerMessage) => void;
  onStatus?: (status: SocketStatus, detail?: string) => void;
  onInvalidMessage?: (raw: string) => void;
}

export class GameSocket {
  onMessage: (message: ServerMessage) => void = () => {};
  onStatus: (status: SocketStatus, detail?: string) => void = () => {};
  onInvalidMessage: (raw: string) => void = () => {};

  private ws: WebSocket | null = null;
  private queue: string[] = [];
  private status: SocketStatus = 'idle';

  constructor(callbacks: SocketCallbacks = {}) {
    if (callbacks.onMessage) this.onMessage = callbacks.onMessage;
    if (callbacks.onStatus) this.onStatus = callbacks.onStatus;
    if (callbacks.onInvalidMessage) this.onInvalidMessage = callbacks.onInvalidMessage;
  }

  getStatus(): SocketStatus {
    return this.status;
  }

  /** Подключается к серверу. Предыдущее соединение (если было) закрывается без событий. */
  connect(url: string): void {
    this.teardown();
    this.status = 'connecting';
    this.onStatus('connecting');

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.setStatus('closed', 'Неверный адрес WebSocket');
      return;
    }

    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.flush();
      this.setStatus('open');
    };

    ws.onmessage = (event: MessageEvent) => {
      if (this.ws !== ws) return;
      const message = parseMessage(event.data);
      if (message) this.onMessage(message);
      else this.onInvalidMessage(String(event.data));
    };

    ws.onclose = (event: CloseEvent) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.queue = [];
      this.setStatus('closed', event.reason || undefined);
    };
  }

  /** Пользовательский разрыв соединения. */
  disconnect(): void {
    if (!this.ws && this.status !== 'connecting' && this.status !== 'open') return;
    this.teardown();
    this.setStatus('closed');
  }

  /**
   * Ставит команду в очередь, если сокет ещё открывается, и отправляет сразу,
   * если он уже открыт. Возвращает false, когда соединения нет.
   */
  send(command: ClientCommand): boolean {
    if (this.status !== 'open' && this.status !== 'connecting') return false;
    const data = JSON.stringify(command);
    if (this.status === 'open' && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(data);
    } else {
      this.queue.push(data);
    }
    return true;
  }

  private flush(): void {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    for (const data of this.queue.splice(0)) ws.send(data);
  }

  /** Закрывает сокет, не давая старым колбэкам влиять на состояние. */
  private teardown(): void {
    const ws = this.ws;
    this.ws = null;
    this.queue = [];
    if (!ws) return;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onclose = null;
    ws.onerror = null;
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close();
  }

  private setStatus(status: SocketStatus, detail?: string): void {
    this.status = status;
    this.onStatus(status, detail);
  }
}

function parseMessage(data: unknown): ServerMessage | null {
  if (typeof data !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(data);
    if (!parsed || typeof parsed !== 'object') return null;
    const { type } = parsed as { type?: unknown };
    if (typeof type !== 'string') return null;
    return parsed as ServerMessage;
  } catch {
    return null;
  }
}
