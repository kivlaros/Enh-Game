import { expect, test } from 'bun:test';
import { Engine } from '../src/engine/engine';
import { createCardInstance } from '../src/engine/utilities/card-utils';
import { testDataRoom } from '../src/room-manager/test-data';
import { parseCommand } from '../src/protocol';

function game() {
  return new Engine('test', testDataRoom.players);
}

test('неверная цель не тратит карту; второй игрок получает урон и ход', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  const wand = createCardInstance('wand', a.id);
  a.addToHand(wand);
  const payload = { cardInstanceId: wand.instanceId };
  expect(() => engine.handle(a.id, { type: 'PLAY_CARD', payload })).toThrow();
  expect(a.hand).toContain(wand);
  expect(a.powerThisTurn).toBe(0);
  engine.handle(a.id, { type: 'PLAY_CARD', payload: { ...payload, targetPlayerId: b.id } });
  expect(b.health).toBe(19);
  expect(a.powerThisTurn).toBe(1);
  engine.handle(a.id, { type: 'END_TURN' });
  expect(a.hand).toHaveLength(5);
  expect(a.powerThisTurn).toBe(0);
  expect(a.discardPile).toContain(wand);
  engine.handle(b.id, { type: 'END_TURN' });
  expect(engine.state.currentTurnIndex).toBe(0);
});

test('покупка списывает мощь и пополняет рынок', () => {
  const engine = game();
  const { players: [a], market } = engine.state;
  const card = market[0];
  a.addPower(card.cost);
  engine.handle(a.id, { type: 'BUY_CARD', payload: { zone: 'market', cardIndex: 0 } });
  expect(a.powerThisTurn).toBe(0);
  expect(a.discardPile[0]).toBe(card);
  expect(market).toHaveLength(5);
  expect(market[0]).not.toBe(card);
});

test('невалидные сообщения отклоняются', () => {
  for (const message of [null, 'json', {}, { type: 'PLAY_CARD' }, { type: 'obs' },
    { type: 'BUY_CARD', payload: { zone: 'market', cardIndex: -1 } }]) {
    expect(() => parseCommand(message)).toThrow();
  }
});

test('неподдержанный эффект и нехватка мощи не меняют состояние', () => {
  const engine = game();
  const [a] = engine.state.players;
  const dragon = createCardInstance('acid_dragon', a.id);
  a.addToHand(dragon);
  const before = JSON.stringify(engine.state);
  expect(() => engine.handle(a.id, { type: 'PLAY_CARD', payload: { cardInstanceId: dragon.instanceId } })).toThrow();
  expect(() => engine.handle(a.id, { type: 'BUY_CARD', payload: { zone: 'wildMagic' } })).toThrow();
  expect(JSON.stringify(engine.state)).toBe(before);
});