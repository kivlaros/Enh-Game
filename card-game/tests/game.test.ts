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
  expect(engine.state.phase).toBe('awaitingDefense');
  engine.handle(b.id, { type: 'DECLINE_DEFEND' });
  expect(b.health).toBe(19);
  expect(a.powerThisTurn).toBe(1);
  engine.handle(a.id, { type: 'END_TURN' });
  expect(a.hand).toHaveLength(5);
  expect(a.powerThisTurn).toBe(0);
  expect(a.discardPile).toContain(wand);
  engine.handle(b.id, { type: 'END_TURN' });
  expect(engine.state.currentTurnIndex).toBe(0);
});

test('покупка списывает мощь, но не пополняет рынок до конца хода', () => {
  const engine = game();
  const { players: [a], market } = engine.state;
  const card = market[0];
  a.addPower(card.cost);
  engine.handle(a.id, { type: 'BUY_CARD', payload: { zone: 'market', cardIndex: 0 } });
  expect(a.powerThisTurn).toBe(0);
  expect(a.discardPile[0]).toBe(card);
  expect(market).toHaveLength(4);
  expect(market).not.toContain(card);
});

test('рынок пополняется до 5 в начале следующего хода', () => {
  const engine = game();
  const { players: [a], market } = engine.state;
  const card = market[0];
  a.addPower(card.cost);
  engine.handle(a.id, { type: 'BUY_CARD', payload: { zone: 'market', cardIndex: 0 } });
  expect(market).toHaveLength(4);

  engine.handle(a.id, { type: 'END_TURN' });

  expect(market).toHaveLength(5);
  expect(engine.state.log.some(line => line.includes('барахолка пополнена'))).toBe(true);
});

test('за ход можно купить несколько карт, рынок уменьшается', () => {
  const engine = game();
  const { players: [a], market } = engine.state;
  const first = market[0];
  const second = market[1];
  a.addPower(first.cost + second.cost);

  engine.handle(a.id, { type: 'BUY_CARD', payload: { zone: 'market', cardIndex: 0 } });
  engine.handle(a.id, { type: 'BUY_CARD', payload: { zone: 'market', cardIndex: 0 } });

  expect(market).toHaveLength(3);
  expect(a.discardPile).toContain(first);
  expect(a.discardPile).toContain(second);
});

test('вялые палочки лежат отдельно и не попадают на рынок', () => {
  const engine = game();
  expect(engine.state.limpWandDeck).toHaveLength(16);
  expect(engine.state.mainDeck.some(c => c.type === 'LimpWand')).toBe(false);
  expect(engine.state.market.some(c => c.type === 'LimpWand')).toBe(false);
});

test('вялые палочки нельзя купить', () => {
  const engine = game();
  const [a] = engine.state.players;
  a.addPower(10);

  expect(() => engine.handle(a.id, {
    type: 'BUY_CARD',
    payload: { zone: 'limpWand' as any },
  })).toThrow();

  const wand = createCardInstance('limp_wand');
  engine.state.market.push(wand);
  expect(() => engine.handle(a.id, {
    type: 'BUY_CARD',
    payload: { zone: 'market', cardIndex: engine.state.market.length - 1 },
  })).toThrow();

  expect(engine.state.market).toContain(wand);
  expect(a.discardPile).not.toContain(wand);
  expect(a.powerThisTurn).toBe(10);
});

test('giveLimpWand выдаёт вялую палочку из отдельной стопки', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  const card = createCardInstance('priuktovy_zad', a.id);
  a.addToHand(card);
  const before = engine.state.limpWandDeck.length;

  engine.handle(a.id, { type: 'PLAY_CARD', payload: { cardInstanceId: card.instanceId } });
  expect(engine.state.phase).toBe('awaitingDefense');
  engine.handle(b.id, { type: 'DECLINE_DEFEND' });

  expect(engine.state.limpWandDeck).toHaveLength(before - 1);
  expect(b.discardPile.some(c => c.type === 'LimpWand')).toBe(true);
  expect(engine.state.log.some(line => line.includes('получает «Вялая палочка»'))).toBe(true);
  expect(a.powerThisTurn).toBe(2);
});

test('пустая стопка вялых палочек: наказание пропускается, остальные эффекты работают', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  engine.state.limpWandDeck.splice(0);
  const card = createCardInstance('priuktovy_zad', a.id);
  a.addToHand(card);

  engine.handle(a.id, { type: 'PLAY_CARD', payload: { cardInstanceId: card.instanceId } });
  expect(engine.state.phase).toBe('awaitingDefense');
  engine.handle(b.id, { type: 'DECLINE_DEFEND' });

  expect(b.discardPile.some(c => c.type === 'LimpWand')).toBe(false);
  expect(a.powerThisTurn).toBe(2);
  expect(engine.state.log.some(line => line.includes('Вялых палочек не осталось'))).toBe(true);
});

test('режим тестовых рук: атаки, защиты и просмотр в стартовой руке', () => {
  const engine = new Engine('test-hands', [
    { playerId: 'p1', name: 'A' },
    { playerId: 'p2', name: 'B' },
  ], { testHands: true });

  for (const player of engine.state.players) {
    const ids = player.hand.map(card => card.id);
    expect(ids).toHaveLength(8);
    expect(ids).toContain('wand');
    expect(ids).toContain('chetoy_to');
    expect(ids).toContain('krysy_skeytery_s_marsa');
    expect(ids).toContain('utorilla');
    expect(ids).toContain('nechestivyy_graal');
    expect(ids).toContain('wizard_979024');
    expect(ids).toContain('acid_dragon');
    expect(ids).toContain('utorelyy_orzhenosts');
  }
  expect(engine.state.log.some(line => line.includes('тестовых рук'))).toBe(true);
});

test('тестовая раздача: атака палочкой и защита крысами', () => {
  const engine = new Engine('test-hands', [
    { playerId: 'p1', name: 'A' },
    { playerId: 'p2', name: 'B' },
  ], { testHands: true });
  const [a, b] = engine.state.players;
  const wand = a.hand.find(card => card.id === 'wand')!;
  const guard = b.hand.find(card => card.id === 'krysy_skeytery_s_marsa')!;

  engine.handle(a.id, {
    type: 'PLAY_CARD',
    payload: { cardInstanceId: wand.instanceId, targetPlayerId: b.id },
  });
  expect(engine.state.phase).toBe('awaitingDefense');

  engine.handle(b.id, { type: 'DEFEND', payload: { cardInstanceId: guard.instanceId } });

  expect(b.health).toBe(20);
  expect(engine.state.phase).toBe('playerTurn');
});

test('тестовая раздача: карта просмотра запускает awaitingLook', () => {
  const engine = new Engine('test-hands', [
    { playerId: 'p1', name: 'A' },
    { playerId: 'p2', name: 'B' },
  ], { testHands: true });
  const [a] = engine.state.players;
  const wizard = a.hand.find(card => card.id === 'wizard_979024')!;
  const top = a.drawDeck[0];

  engine.handle(a.id, { type: 'PLAY_CARD', payload: { cardInstanceId: wizard.instanceId } });

  expect(engine.state.phase).toBe('awaitingLook');
  expect(engine.state.pendingLook?.cards.map(card => card.instanceId)).toEqual([top.instanceId]);

  engine.handle(a.id, { type: 'RESOLVE_LOOK', payload: { action: 'take' } });

  expect(engine.state.phase).toBe('playerTurn');
  expect(a.hand).toContain(top);
});
test('команды защиты проходят парсинг', () => {

  expect(parseCommand({ type: 'DEFEND', payload: { cardInstanceId: 'card-1' } }))
    .toEqual({ type: 'DEFEND', payload: { cardInstanceId: 'card-1' } });
  expect(parseCommand({ type: 'DECLINE_DEFEND' })).toEqual({ type: 'DECLINE_DEFEND' });
  expect(() => parseCommand({ type: 'DEFEND' })).toThrow();
});

test('невалидные сообщения отклоняются', () => {
  for (const message of [null, 'json', {}, { type: 'PLAY_CARD' }, { type: 'obs' },
    { type: 'BUY_CARD', payload: { zone: 'market', cardIndex: -1 } },
    { type: 'BUY_CARD', payload: { zone: 'limpWand' } }]) {
    expect(() => parseCommand(message)).toThrow();
  }
});

test('неподдержанный эффект и нехватка мощи не меняют состояние', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  const unsupported = createCardInstance('wizard_059311', a.id);
  a.addToHand(unsupported);
  const before = JSON.stringify(engine.state);
  expect(() => engine.handle(a.id, {
    type: 'PLAY_CARD',
    payload: { cardInstanceId: unsupported.instanceId, targetPlayerId: b.id },
  })).toThrow();
  expect(() => engine.handle(a.id, { type: 'BUY_CARD', payload: { zone: 'wildMagic' } })).toThrow();
  expect(JSON.stringify(engine.state)).toBe(before);
});

test('пул жетонов дохлых колдунов: по 4 на каждого игрока', () => {
  const engine = game();
  expect(engine.state.deadTokensPool).toHaveLength(8);
  expect(engine.state.players.every(p => p.deadTokens.length === 0)).toBe(true);
});

test('смерть: жетон, возрождение с 20 жизнями и запись в журнале', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  b.health = 1;
  const wand = createCardInstance('wand', a.id);
  a.addToHand(wand);

  engine.handle(a.id, {
    type: 'PLAY_CARD',
    payload: { cardInstanceId: wand.instanceId, targetPlayerId: b.id },
  });
  engine.handle(b.id, { type: 'DECLINE_DEFEND' });

  expect(b.health).toBe(20);
  expect(b.deadTokens).toHaveLength(1);
  expect(b.deadTokens[0].victoryPointsPenalty).toBe(3);
  expect(engine.state.deadTokensPool).toHaveLength(7);
  expect(engine.state.log.some(line => line.includes('погибает'))).toBe(true);

  const view = engine.viewFor(a.id);
  expect(view.players.find(p => p.id === b.id)?.deadTokens).toHaveLength(1);
  expect(view.deadTokensPool).toHaveLength(7);
});

test('смерть: избыточный урон не мешает возрождению', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  b.health = 5;
  const mega = createCardInstance('mega_fisting', a.id);
  a.addToHand(mega);

  engine.handle(a.id, { type: 'PLAY_CARD', payload: { cardInstanceId: mega.instanceId } });
  expect(engine.state.phase).toBe('awaitingDefense');
  engine.handle(b.id, { type: 'DECLINE_DEFEND' });

  expect(b.health).toBe(20);
  expect(b.deadTokens).toHaveLength(1);
  expect(engine.state.deadTokensPool).toHaveLength(7);
});

test('урон без смерти не выдаёт жетон', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  b.health = 20;
  const wand = createCardInstance('wand', a.id);
  a.addToHand(wand);

  engine.handle(a.id, {
    type: 'PLAY_CARD',
    payload: { cardInstanceId: wand.instanceId, targetPlayerId: b.id },
  });
  engine.handle(b.id, { type: 'DECLINE_DEFEND' });

  expect(b.health).toBe(19);
  expect(b.deadTokens).toHaveLength(0);
  expect(engine.state.deadTokensPool).toHaveLength(8);
});

test('смерть без жетонов завершает игру', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  engine.state.deadTokensPool.splice(0);
  b.health = 1;
  const wand = createCardInstance('wand', a.id);
  a.addToHand(wand);

  engine.handle(a.id, {
    type: 'PLAY_CARD',
    payload: { cardInstanceId: wand.instanceId, targetPlayerId: b.id },
  });
  expect(engine.state.phase).toBe('awaitingDefense');
  engine.handle(b.id, { type: 'DECLINE_DEFEND' });

  expect(engine.state.phase).toBe('ended');
  expect(b.deadTokens).toHaveLength(0);
  expect(engine.state.log.some(line => line.includes('Игра окончена'))).toBe(true);
});

test('журнал фиксирует розыгрыш, мощь и урон', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  const wand = createCardInstance('wand', a.id);
  a.addToHand(wand);

  engine.handle(a.id, {
    type: 'PLAY_CARD',
    payload: { cardInstanceId: wand.instanceId, targetPlayerId: b.id },
  });
  engine.handle(b.id, { type: 'DECLINE_DEFEND' });

  expect(engine.state.log.some(line => line.includes('разыгрывает «Палочка»'))).toBe(true);
  expect(engine.state.log.some(line => line.includes('мощь +1'))).toBe(true);
  expect(engine.state.log.some(line => line.includes('получает урон: 1 (20 → 19)'))).toBe(true);
});

test('журнал фиксирует лечение и добор', () => {
  const engine = game();
  const [a] = engine.state.players;
  a.health = 15;
  const card = createCardInstance('abrakadabrador', a.id);
  a.addToHand(card);

  engine.handle(a.id, { type: 'PLAY_CARD', payload: { cardInstanceId: card.instanceId } });

  expect(engine.state.log.some(line => line.includes('лечится: +2 (15 → 17)'))).toBe(true);
  expect(engine.state.log.some(line => line.includes('берёт карты: 1'))).toBe(true);
});

test('журнал фиксирует покупку и пополнение рынка в начале следующего хода', () => {
  const engine = game();
  const { players: [a], market } = engine.state;
  const card = market[0];
  a.addPower(card.cost);

  engine.handle(a.id, { type: 'BUY_CARD', payload: { zone: 'market', cardIndex: 0 } });

  expect(engine.state.log.some(line => line.includes(`покупает «${card.name}»`))).toBe(true);
  expect(engine.state.log.some(line => line.includes('На барахолку выходит'))).toBe(false);

  engine.handle(a.id, { type: 'END_TURN' });

  expect(engine.state.log.some(line => line.includes('барахолка пополнена'))).toBe(true);
});

test('журнал фиксирует конец хода и передачу хода', () => {
  const engine = game();
  const [a, b] = engine.state.players;

  engine.handle(a.id, { type: 'END_TURN' });

  expect(engine.state.log.some(line => line.includes('заканчивает ход'))).toBe(true);
  expect(engine.state.log.some(line => line.includes(`Ход переходит к ${b.name}`))).toBe(true);
});

test('защита: карта защиты сбрасывается и отменяет урон', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  a.hand.splice(0);
  b.hand.splice(0);
  const wand = createCardInstance('wand', a.id);
  a.addToHand(wand);
  const guard = createCardInstance('krysy_skeytery_s_marsa', b.id);
  b.addToHand(guard);

  engine.handle(a.id, {
    type: 'PLAY_CARD',
    payload: { cardInstanceId: wand.instanceId, targetPlayerId: b.id },
  });

  expect(engine.state.phase).toBe('awaitingDefense');
  expect(engine.state.pendingDefense?.awaitingIds).toEqual([b.id]);
  expect(b.health).toBe(20);

  engine.handle(b.id, { type: 'DEFEND', payload: { cardInstanceId: guard.instanceId } });

  expect(engine.state.phase).toBe('playerTurn');
  expect(engine.state.pendingDefense).toBeUndefined();
  expect(b.health).toBe(20);
  expect(b.hand).not.toContain(guard);
  expect(b.discardPile).toContain(guard);
  expect(a.powerThisTurn).toBe(1);
});

test('отказ от защиты: атака применяется полностью', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  a.hand.splice(0);
  b.hand.splice(0);
  const wand = createCardInstance('wand', a.id);
  a.addToHand(wand);
  b.addToHand(createCardInstance('krysy_skeytery_s_marsa', b.id));

  engine.handle(a.id, {
    type: 'PLAY_CARD',
    payload: { cardInstanceId: wand.instanceId, targetPlayerId: b.id },
  });
  expect(engine.state.phase).toBe('awaitingDefense');

  engine.handle(b.id, { type: 'DECLINE_DEFEND' });

  expect(engine.state.phase).toBe('playerTurn');
  expect(b.health).toBe(19);
});

test('защита может нанести ответный урон атакующему', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  a.hand.splice(0);
  b.hand.splice(0);
  const wand = createCardInstance('wand', a.id);
  a.addToHand(wand);
  const graal = createCardInstance('nechestivyy_graal', b.id);
  b.addToHand(graal);

  engine.handle(a.id, {
    type: 'PLAY_CARD',
    payload: { cardInstanceId: wand.instanceId, targetPlayerId: b.id },
  });
  engine.handle(b.id, { type: 'DEFEND', payload: { cardInstanceId: graal.instanceId } });

  expect(a.health).toBe(15);
  expect(b.health).toBe(20);
  expect(b.hand).toHaveLength(1);
  expect(engine.state.log.some(line => line.includes('защищается картой'))).toBe(true);
});

test('нельзя защититься картой без блока «Защита»', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  a.hand.splice(0);
  b.hand.splice(0);
  const wand = createCardInstance('wand', a.id);
  a.addToHand(wand);
  b.addToHand(createCardInstance('krysy_skeytery_s_marsa', b.id));
  const sign = createCardInstance('sign', b.id);
  b.addToHand(sign);

  engine.handle(a.id, {
    type: 'PLAY_CARD',
    payload: { cardInstanceId: wand.instanceId, targetPlayerId: b.id },
  });

  expect(() => engine.handle(b.id, { type: 'DEFEND', payload: { cardInstanceId: sign.instanceId } })).toThrow();
  expect(engine.state.phase).toBe('awaitingDefense');
  expect(b.hand).toContain(sign);
});

test('атака по всем врагам: каждая цель отвечает отдельно', () => {
  const seats = [
    { playerId: 'p1', name: 'A' },
    { playerId: 'p2', name: 'B' },
    { playerId: 'p3', name: 'C' },
  ];
  const engine = new Engine('test3', seats);
  const [a, b, c] = engine.state.players;
  a.hand.splice(0);
  b.hand.splice(0);
  c.hand.splice(0);
  const card = createCardInstance('chetoy_to', a.id);
  a.addToHand(card);
  b.addToHand(createCardInstance('utorilla', b.id));

  engine.handle(a.id, { type: 'PLAY_CARD', payload: { cardInstanceId: card.instanceId } });

  expect(engine.state.phase).toBe('awaitingDefense');
  expect(engine.state.pendingDefense?.awaitingIds).toEqual([b.id, c.id]);
  expect(engine.state.log.some(line => line.includes(`${c.name} не может защититься`))).toBe(true);

  engine.handle(b.id, { type: 'DECLINE_DEFEND' });
  expect(engine.state.phase).toBe('awaitingDefense');
  engine.handle(c.id, { type: 'DECLINE_DEFEND' });

  expect(b.health).toBe(17);
  expect(c.health).toBe(17);
  expect(engine.state.phase).toBe('playerTurn');
});

test('цель без карт защиты всё равно получает выбор', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  a.hand.splice(0);
  b.hand.splice(0);
  const wand = createCardInstance('wand', a.id);
  a.addToHand(wand);

  engine.handle(a.id, {
    type: 'PLAY_CARD',
    payload: { cardInstanceId: wand.instanceId, targetPlayerId: b.id },
  });

  expect(engine.state.phase).toBe('awaitingDefense');
  expect(engine.state.pendingDefense?.awaitingIds).toEqual([b.id]);
  expect(b.health).toBe(20);

  engine.handle(b.id, { type: 'DECLINE_DEFEND' });

  expect(b.health).toBe(19);
  expect(engine.state.phase).toBe('playerTurn');
});

test('во время ожидания защиты нельзя завершить ход', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  a.hand.splice(0);
  b.hand.splice(0);
  const wand = createCardInstance('wand', a.id);
  a.addToHand(wand);
  b.addToHand(createCardInstance('krysy_skeytery_s_marsa', b.id));

  engine.handle(a.id, {
    type: 'PLAY_CARD',
    payload: { cardInstanceId: wand.instanceId, targetPlayerId: b.id },
  });

  expect(() => engine.handle(a.id, { type: 'END_TURN' })).toThrow();
  expect(engine.state.phase).toBe('awaitingDefense');
});

test('look: Волшебник берёт верхнюю карту по выбору', () => {
  const engine = game();
  const [a] = engine.state.players;
  const top = createCardInstance('sign', a.id);
  const below = createCardInstance('pshik', a.id);
  a.drawDeck = [top, below];
  const wizard = createCardInstance('wizard_979024', a.id);
  a.addToHand(wizard);

  engine.handle(a.id, { type: 'PLAY_CARD', payload: { cardInstanceId: wizard.instanceId } });

  expect(engine.state.phase).toBe('awaitingLook');
  expect(engine.state.pendingLook?.playerId).toBe(a.id);
  expect(engine.state.pendingLook?.cards.map(card => card.instanceId)).toEqual([top.instanceId]);
  expect(engine.state.pendingLook?.options).toEqual(['take', 'destroy']);

  engine.handle(a.id, { type: 'RESOLVE_LOOK', payload: { action: 'take' } });

  expect(engine.state.phase).toBe('playerTurn');
  expect(engine.state.pendingLook).toBeUndefined();
  expect(a.hand).toContain(top);
  expect(a.drawDeck).not.toContain(top);
  expect(engine.state.destroyedCards).not.toContain(top);
});

test('look: Кислотный Дракон уничтожает или возвращает верхнюю карту', () => {
  const engine = game();
  const [a] = engine.state.players;
  const top = createCardInstance('sign', a.id);
  a.drawDeck = [top, createCardInstance('pshik', a.id)];

  const firstDragon = createCardInstance('acid_dragon', a.id);
  a.addToHand(firstDragon);
  engine.handle(a.id, { type: 'PLAY_CARD', payload: { cardInstanceId: firstDragon.instanceId } });
  expect(engine.state.phase).toBe('awaitingLook');
  expect(engine.state.pendingLook?.options).toEqual(['destroy', 'return']);

  engine.handle(a.id, { type: 'RESOLVE_LOOK', payload: { action: 'return' } });

  expect(engine.state.phase).toBe('playerTurn');
  expect(a.drawDeck[0]).toBe(top);
  expect(a.hand).not.toContain(top);
  expect(engine.state.destroyedCards).not.toContain(top);

  const secondDragon = createCardInstance('acid_dragon', a.id);
  a.addToHand(secondDragon);
  engine.handle(a.id, { type: 'PLAY_CARD', payload: { cardInstanceId: secondDragon.instanceId } });
  engine.handle(a.id, { type: 'RESOLVE_LOOK', payload: { action: 'destroy' } });

  expect(a.drawDeck).not.toContain(top);
  expect(engine.state.destroyedCards).toContain(top);
});

test('look: Угорелый Оруженосец уничтожает одну из двух карт или пропускает', () => {
  const engine = game();
  const [a] = engine.state.players;
  const first = createCardInstance('sign', a.id);
  const second = createCardInstance('pshik', a.id);
  const third = createCardInstance('wand', a.id);
  a.drawDeck = [first, second, third];

  const familiar = createCardInstance('utorelyy_orzhenosts', a.id);
  a.addToHand(familiar);
  engine.handle(a.id, { type: 'PLAY_CARD', payload: { cardInstanceId: familiar.instanceId } });

  expect(engine.state.phase).toBe('awaitingLook');
  expect(engine.state.pendingLook?.cards.map(card => card.id)).toEqual([first.id, second.id]);
  expect(engine.state.pendingLook?.options).toEqual(['destroy', 'skip']);

  engine.handle(a.id, {
    type: 'RESOLVE_LOOK',
    payload: { action: 'destroy', cardInstanceId: second.instanceId },
  });

  expect(a.drawDeck).toEqual([first, third]);
  expect(engine.state.destroyedCards).toContain(second);

  const secondFamiliar = createCardInstance('utorelyy_orzhenosts', a.id);
  a.addToHand(secondFamiliar);
  engine.handle(a.id, { type: 'PLAY_CARD', payload: { cardInstanceId: secondFamiliar.instanceId } });
  engine.handle(a.id, { type: 'RESOLVE_LOOK', payload: { action: 'skip' } });

  expect(a.drawDeck).toEqual([first, third]);
  expect(engine.state.destroyedCards).toEqual([second]);
});


test('look: недоступное решение и чужая карта отклоняются без изменений', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  const first = createCardInstance('sign', a.id);
  const second = createCardInstance('pshik', a.id);
  const third = createCardInstance('wand', a.id);
  a.drawDeck = [first, second, third];
  const familiar = createCardInstance('utorelyy_orzhenosts', a.id);
  a.addToHand(familiar);
  engine.handle(a.id, { type: 'PLAY_CARD', payload: { cardInstanceId: familiar.instanceId } });
  const before = JSON.stringify(engine.state);

  expect(() => engine.handle(a.id, { type: 'RESOLVE_LOOK', payload: { action: 'take' } })).toThrow();
  expect(() => engine.handle(b.id, { type: 'RESOLVE_LOOK', payload: { action: 'skip' } })).toThrow();
  expect(() => engine.handle(a.id, { type: 'RESOLVE_LOOK', payload: { action: 'destroy' } })).toThrow();
  expect(() => engine.handle(a.id, {
    type: 'RESOLVE_LOOK',
    payload: { action: 'destroy', cardInstanceId: third.instanceId },
  })).toThrow();

  expect(JSON.stringify(engine.state)).toBe(before);
  expect(engine.state.phase).toBe('awaitingLook');
});

test('look: просмотренные карты видны только владельцу', () => {
  const engine = game();
  const [a, b] = engine.state.players;
  a.drawDeck = [createCardInstance('sign', a.id), createCardInstance('pshik', a.id)];
  const familiar = createCardInstance('utorelyy_orzhenosts', a.id);
  a.addToHand(familiar);
  engine.handle(a.id, { type: 'PLAY_CARD', payload: { cardInstanceId: familiar.instanceId } });

  expect(engine.viewFor(a.id).pendingLook?.cards).toHaveLength(2);
  expect(engine.viewFor(b.id).pendingLook?.cards).toHaveLength(0);
  expect(engine.viewFor().pendingLook?.cards).toHaveLength(0);
  expect(engine.viewFor(b.id).pendingLook?.cardName).toBe('Угорелый Оруженосец');
});

test('look: пустая колода и сброс сразу закрывают просмотр', () => {
  const engine = game();
  const [a] = engine.state.players;
  a.drawDeck = [];
  a.discardPile = [];
  const dragon = createCardInstance('acid_dragon', a.id);
  a.addToHand(dragon);

  engine.handle(a.id, { type: 'PLAY_CARD', payload: { cardInstanceId: dragon.instanceId } });

  expect(engine.state.phase).toBe('playerTurn');
  expect(engine.state.pendingLook).toBeUndefined();
  expect(engine.state.log.some(line => line.includes('нет карт для просмотра'))).toBe(true);
});

test('команда RESOLVE_LOOK проходит парсинг', () => {
  expect(parseCommand({ type: 'RESOLVE_LOOK', payload: { action: 'skip' } }))
    .toEqual({ type: 'RESOLVE_LOOK', payload: { action: 'skip', cardInstanceId: undefined } });
  expect(parseCommand({
    type: 'RESOLVE_LOOK',
    payload: { action: 'destroy', cardInstanceId: 'card-1' },
  })).toEqual({
    type: 'RESOLVE_LOOK',
    payload: { action: 'destroy', cardInstanceId: 'card-1' },
  });
  expect(() => parseCommand({ type: 'RESOLVE_LOOK', payload: { action: 'draw' } })).toThrow();
  expect(() => parseCommand({ type: 'RESOLVE_LOOK' })).toThrow();
});

