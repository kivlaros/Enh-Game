import { expect, test } from 'bun:test';
import { createApp } from '../src/index';

test('WebSocket: две независимые комнаты, наблюдение и выход', async () => {
  const app = createApp().listen({ hostname: '127.0.0.1', port: 0 });
  const sockets: WebSocket[] = [];
  async function connect() {
    const ws = new WebSocket(`ws://127.0.0.1:${app.server!.port}/game`);
    sockets.push(ws);
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = reject;
    });
    const queue = new ReadableStream<string>({
      start(controller) { ws.onmessage = e => controller.enqueue(String(e.data)); },
    }).getReader();
    return {
      send: (data: object) => ws.send(JSON.stringify(data)),
      async next(type: string) {
        const msg = JSON.parse((await queue.read()).value!);
        expect(msg.type).toBe(type);
        return msg;
      },
    };
  }
  async function start() {
    const a = await connect();
    const b = await connect();
    a.send({ type: 'create', playerName: 'А' });
    const { room: { roomId }, playerId } = await a.next('roomCreated');
    b.send({ type: 'join', roomId, playerName: 'Б' });
    await b.next('joined');
    await b.next('playerJoined');
    await a.next('playerJoined');
    a.send({ type: 'start' });
    for (const client of [a, b]) {
      await client.next('gameStarted');
      const { gamestate } = await client.next('gamestate');
      expect(gamestate.players[client === a ? 0 : 1].hand).toHaveLength(5);
      expect(gamestate.players[client === a ? 1 : 0].hand).toHaveLength(0);
      expect(gamestate.mainDeck).toBeUndefined();
      expect(gamestate.deadTokensPool).toHaveLength(8);
    }
    return { a, b, roomId, playerId };
  }
  try {
    const first = await start();
    const second = await start();
    const obs = await connect();
    obs.send({ type: 'obs', roomId: first.roomId });
    await obs.next('message');
    for (const p of (await obs.next('gamestate')).gamestate.players) expect(p.hand).toHaveLength(0);
    first.b.send({ type: 'END_TURN', playerId: first.playerId });
    await first.b.next('error');
    first.a.send({ type: 'END_TURN' });
    expect((await obs.next('gamestate')).gamestate.currentTurnIndex).toBe(1);
    await first.b.next('gamestate');
    second.a.send({ type: 'leave' });
    await second.a.next('left');
    expect((await second.b.next('playerLeft')).room.status).toBe('waiting');
    sockets[0].close();
    await first.b.next('playerLeft');
  } finally {
    for (const ws of sockets) ws.close();
    await app.stop(true);
  }
});

test('WebSocket: атака ждёт защиту, отказ применяет урон', async () => {
  const app = createApp({ testHands: true }).listen({ hostname: '127.0.0.1', port: 0 });
  const sockets: WebSocket[] = [];
  async function connect() {
    const ws = new WebSocket(`ws://127.0.0.1:${app.server!.port}/game`);
    sockets.push(ws);
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = reject;
    });
    const queue = new ReadableStream<string>({
      start(controller) { ws.onmessage = e => controller.enqueue(String(e.data)); },
    }).getReader();
    return {
      send: (data: object) => ws.send(JSON.stringify(data)),
      async next(type: string) {
        const msg = JSON.parse((await queue.read()).value!);
        expect(msg.type).toBe(type);
        return msg;
      },
    };
  }
  try {
    const a = await connect();
    const b = await connect();
    a.send({ type: 'create', playerName: 'А' });
    const { room: { roomId } } = await a.next('roomCreated');
    b.send({ type: 'join', roomId, playerName: 'Б' });
    await b.next('joined');
    await b.next('playerJoined');
    await a.next('playerJoined');
    a.send({ type: 'start' });

    await a.next('gameStarted');
    const aState = (await a.next('gamestate')).gamestate;
    await b.next('gameStarted');
    const bState = (await b.next('gamestate')).gamestate;
    const bId = bState.players[1].id;
    const wand = aState.players[0].hand.find((card: { id: string }) => card.id === 'wand');
    expect(wand).toBeTruthy();

    a.send({ type: 'PLAY_CARD', payload: { cardInstanceId: wand.instanceId, targetPlayerId: bId } });
    const afterAttack = (await a.next('gamestate')).gamestate;
    expect(afterAttack.phase).toBe('awaitingDefense');
    expect(afterAttack.pendingDefense.awaitingIds).toContain(bId);
    expect(afterAttack.players.find((p: { id: string }) => p.id === bId).health).toBe(20);
    await b.next('gamestate');

    b.send({ type: 'DECLINE_DEFEND' });
    await b.next('gamestate');
    const afterDecline = (await a.next('gamestate')).gamestate;
    expect(afterDecline.phase).toBe('playerTurn');
    expect(afterDecline.pendingDefense).toBeUndefined();
    expect(afterDecline.players.find((p: { id: string }) => p.id === bId).health).toBe(19);
  } finally {
    for (const ws of sockets) ws.close();
    await app.stop(true);
  }
});