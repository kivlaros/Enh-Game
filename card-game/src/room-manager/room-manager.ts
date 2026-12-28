import { Engine } from '../engine/engine';
import type { Command } from '../protocol';
import type { Room } from '../types/types';

interface Connection {
  id: string;
  send(message: string): void;
}

interface Session {
  room: Room;
  clients: Map<string, Connection>;
  engine?: Engine;
}

// Не включаем соединения и движок в сериализуемый объект Room.
export class RoomManager {
  private rooms = new Map<string, Session>();
  private members = new Map<string, { session: Session; playerId?: string }>();

  constructor(private readonly engineOptions: { testHands?: boolean } = {}) {}

  handle(ws: Connection, command: Command) {
    const member = this.members.get(ws.id);
    if (command.type === 'leave') {
      this.leave(ws.id);
      ws.send(JSON.stringify({ type: 'left' }));
      return;
    }
    if (command.type === 'create' || command.type === 'join' || command.type === 'obs') {
      if (member) throw new Error('Сначала выйдите из комнаты');
      if (command.type === 'create') {
        const roomId = crypto.randomUUID();
        const hostId = crypto.randomUUID();
        const room: Room = {
          roomId, hostId, status: 'waiting', maxPlayers: command.maxPlayers,
          name: command.roomName || `Room ${roomId.slice(0, 4)}`,
          players: [{ playerId: hostId, name: command.playerName, ready: true }],
        };
        const session = { room, clients: new Map([[ws.id, ws]]) };
        this.rooms.set(roomId, session);
        this.members.set(ws.id, { session, playerId: hostId });
        ws.send(JSON.stringify({ type: 'roomCreated', room, playerId: hostId }));
        return;
      }
      const session = this.rooms.get(command.roomId);
      if (!session) throw new Error('Комната не найдена');
      const { room, clients, engine } = session;
      if (command.type === 'obs') {
        clients.set(ws.id, ws);
        this.members.set(ws.id, { session });
        ws.send(JSON.stringify({ type: 'message', st: 'OK', room }));
        if (engine) ws.send(JSON.stringify({ type: 'gamestate', gamestate: engine.viewFor() }));
        return;
      }
      if (room.status !== 'waiting' || room.players.length >= room.maxPlayers) {
        throw new Error('Комната заполнена или игра уже началась');
      }
      const playerId = crypto.randomUUID();
      room.players.push({ playerId, name: command.playerName, ready: true });
      clients.set(ws.id, ws);
      this.members.set(ws.id, { session, playerId });
      ws.send(JSON.stringify({ type: 'joined', room, playerId }));
      this.broadcast(session, 'playerJoined');
      return;
    }

    if (!member?.playerId) throw new Error('Сначала войдите как игрок');
    const { session, playerId } = member;
    const { room } = session;
    switch (command.type) {
      case 'ready':
        if (room.status !== 'waiting') throw new Error('Игра уже началась');
        room.players.find(p => p.playerId === playerId)!.ready = command.ready;
        this.broadcast(session, 'playerReady');
        return;
      case 'start':
        if (room.hostId !== playerId) throw new Error('Начать может только хост');
        if (session.engine) throw new Error('Игра уже началась');
        if (room.players.length < 2 || !room.players.every(p => p.ready)) {
          throw new Error('Нужны хотя бы два игрока и готовность всех участников');
        }
        session.engine = new Engine(room.roomId, room.players, this.engineOptions);
        room.status = 'playing';
        this.publish(session, session.engine, true);
        return;
      default:
        if (!session.engine) throw new Error('Игра не начата');
        session.engine.handle(playerId, command);
        this.publish(session, session.engine);
    }
  }

  leave(connectionId: string) {
    const member = this.members.get(connectionId);
    if (!member) return;
    const { session, playerId } = member;
    const { clients, room } = session;
    clients.delete(connectionId);
    this.members.delete(connectionId);
    if (!playerId) return;
    room.players = room.players.filter(p => p.playerId !== playerId);
    if (!room.players.length) {
      this.rooms.delete(room.roomId);
      for (const id of clients.keys()) this.members.delete(id);
      this.broadcast(session, 'roomClosed');
      return;
    }
    if (room.hostId === playerId) room.hostId = room.players[0].playerId;
    // До появления переподключения не оставляем ход за отсутствующим игроком.
    session.engine = undefined;
    room.status = 'waiting';
    this.broadcast(session, 'playerLeft');
  }

  private broadcast(session: Session, type: string) {
    const message = JSON.stringify({ type, room: session.room, players: session.room.players });
    for (const ws of session.clients.values()) ws.send(message);
  }

  private publish(session: Session, engine: Engine, start = false) {
    for (const ws of session.clients.values()) {
      const gamestate = engine.viewFor(this.members.get(ws.id)?.playerId);
      if (start) ws.send(JSON.stringify({ type: 'gameStarted', gameState: gamestate }));
      ws.send(JSON.stringify({ type: 'gamestate', gamestate }));
    }
  }
}