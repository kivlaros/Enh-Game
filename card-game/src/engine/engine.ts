import type { GameState, Card, DeadToken, ClientAction } from "../types/types";
import { Player } from "./player";
import {
  createCardInstance,
  createMultipleInstances,
  shuffleArray,
  generateMainDeckCardList,
} from "./utilities/card-utils";
import {
  canUseAsDefense,
  planAttack,
  resolveAttack,
  resolveDefense,
  resolvePlay,
  type AttackPlan,
  type LookPlan,
  type PlayContext,
} from "./effect-resolver";

type EngineState = Omit<GameState, 'players'> & { players: Player[] };

const DEAD_TOKEN_NAME = 'Дохлый колдун';
const MAX_LOG_ENTRIES = 200;

function createDeadTokenPool(playerCount: number): DeadToken[] {
  const total = playerCount * 4;
  return Array.from({ length: total }, (_, index) => ({
    id: `dead_token_${index + 1}`,
    name: DEAD_TOKEN_NAME,
    isPermanent: false,
    victoryPointsPenalty: 3,
    reviveHealth: 20,
  }));
}

/** Стартовая рука для проверки атаки, защиты и просмотра верхних карт (режим TEST_HANDS=1). */
const TEST_HAND_IDS = [
  'wand', // атака 1 по выбранному врагу
  'chetoy_to', // атака 3 по всем врагам
  'krysy_skeytery_s_marsa', // защита: сброс карты
  'utorilla', // защита: сброс + добор
  'nechestivyy_graal', // защита: сброс + 5 урона атакующему
  'wizard_979024', // просмотр: взять или уничтожить верхнюю карту
  'acid_dragon', // просмотр: уничтожить или вернуть верхнюю карту
  'utorelyy_orzhenosts', // просмотр: уничтожить 1 из 2 верхних карт или пропустить
];

function dealTestHands(players: Player[]): void {
  for (const player of players) {
    const returned = player.hand.splice(0);
    player.drawDeck = shuffleArray([...player.drawDeck, ...returned]);
    player.hand = TEST_HAND_IDS.map(id => createCardInstance(id, player.id));
  }
}

export class Engine {
  readonly state: EngineState;
  /**
   * Атака, которую нужно начать после решения по просмотру карт.
   * Карты с look и атакой на врагов встречаются редко, но порядок фаз сохраняем.
   */
  private deferredAttack?: {
    attacker: Player;
    card: Card;
    plan: AttackPlan;
    chosenTargetId?: string;
  };

  constructor(
    gameId: string,
    seats: { playerId: string; name: string }[],
    options: { testHands?: boolean } = {},
  ) {
    const players = seats.map(p => new Player(p.playerId, p.name));
    const testHands = options.testHands ?? process.env.TEST_HANDS === '1';
    if (testHands) dealTestHands(players);
    this.state = this.initializeGameState(players, gameId);
    if (testHands) {
      this.log('Режим тестовых рук: в стартовой руке есть атаки, защиты и карты просмотра');
    }
    this.startTurn();
  }

  handle(playerId: string, action: ClientAction): void {
    const state = this.state;
    if (state.phase === 'ended') throw new Error('Игра завершена');

    if (action.type === 'RESOLVE_LOOK') {
      this.handleLookAction(playerId, action);
      return;
    }

    if (action.type === 'DEFEND' || action.type === 'DECLINE_DEFEND') {
      this.handleDefenseAction(playerId, action);
      return;
    }

    const player = state.players[state.currentTurnIndex];
    if (state.phase !== 'playerTurn' || player.id !== playerId) {
      throw new Error('Сейчас не ваш ход');
    }
    switch (action.type) {
      case 'PLAY_CARD': {
        const { cardInstanceId, targetPlayerId } = action.payload;
        const card = player.hand.find(c => c.instanceId === cardInstanceId);
        if (!card) throw new Error('Карты нет в руке');
        const result = resolvePlay(player, card, state.players, targetPlayerId, this.playContext());
        if (result.look) {
          if (result.attack) {
            this.deferredAttack = {
              attacker: player,
              card,
              plan: result.attack,
              chosenTargetId: targetPlayerId,
            };
          }
          this.beginLook(player, card, result.look);
        } else if (result.attack) {
          this.beginDefense(player, card, result.attack, targetPlayerId);
        }
        break;
      }
      case 'BUY_CARD': {
        const { zone, cardIndex = 0 } = action.payload;
        const pile = zone === 'market'
          ? state.market
          : zone === 'wildMagic'
            ? state.wildMagicDeck
            : undefined;
        if (!pile) throw new Error('Неизвестная зона покупки');
        const card = pile[cardIndex];
        if (!card) throw new Error('Нет карты с таким индексом');
        if (card.type === 'LimpWand') throw new Error('Вялые палочки нельзя купить');
        if (player.powerThisTurn < card.cost) throw new Error('Не хватает мощи');
        player.powerThisTurn -= card.cost;
        card.ownerId = player.id;
        pile.splice(cardIndex, 1);
        player.addToDiscard(card);
        const sourceLabel = zone === 'wildMagic' ? 'из шальной магии' : 'с барахолки';
        this.log(
          `${player.name} покупает «${card.name}» ${sourceLabel} за ${card.cost}; остаток мощи: ${player.powerThisTurn}`,
        );
        break;
      }
      case 'END_TURN': {
        const handSize = player.hand.length;
        const playedCount = player.playArea.length;
        const unspentPower = player.powerThisTurn;
        this.log(
          `${player.name} заканчивает ход; сбрасывает карты с руки: ${handSize}; сыграно карт: ${playedCount}; неиспользованная мощь: ${unspentPower}`,
        );
        player.discardHand();
        player.discardPile.push(...player.playArea.splice(0));
        player.resetPower();
        const drawn = player.drawCards(5);
        this.log(`${player.name} берёт карты: ${drawn}`);
        state.currentTurnIndex = (state.currentTurnIndex + 1) % state.players.length;
        const nextPlayer = state.players[state.currentTurnIndex];
        this.log(`Ход переходит к ${nextPlayer.name}`);
        this.startTurn();
        break;
      }
    }
  }

  /** Общий контекст исполнения эффектов: журнал, урон со смертью, вялые палочки. */
  private playContext(): PlayContext {
    const state = this.state;
    return {
      onDamage: (target, amount, source) => this.handleDamage(target, amount, source),
      giveLimpWand: target => {
        const wand = state.limpWandDeck.shift();
        if (!wand) return undefined;
        wand.ownerId = target.id;
        target.addToDiscard(wand);
        return wand;
      },
      log: message => this.log(message),
    };
  }

  /** Запускает фазу защиты, если кому-то из целей есть чем защищаться. */
  private beginDefense(attacker: Player, card: Card, plan: AttackPlan, chosenTargetId?: string): void {
    const state = this.state;
    // По правилам каждая цель объявляет, защищается она или нет, даже если защищаться нечем.
    const awaitingIds = [...plan.targetIds];
    for (const id of plan.targetIds) {
      const target = state.players.find(p => p.id === id);
      if (target && !target.hand.some(canUseAsDefense)) {
        this.log(`${target.name} не может защититься (нет карт защиты)`);
      }
    }
    state.pendingDefense = {
      requestId: crypto.randomUUID(),
      attackerId: attacker.id,
      cardId: card.id,
      cardName: card.name,
      chosenTargetId,
      targetIds: [...plan.targetIds],
      awaitingIds,
      defendedIds: [],
      attackEffects: card.attackEffects ?? [],
    };
    if (awaitingIds.length === 0) {
      this.finishAttack();
      return;
    }
    state.phase = 'awaitingDefense';
    const names = awaitingIds.map(id => state.players.find(p => p.id === id)?.name ?? id);
    this.log(`Атака «${card.name}»: цели ${names.join(', ')} решают, защищаться ли`);
  }

  /** Показывает верхние карты колоды и ждёт решения игрока. */
  private beginLook(player: Player, card: Card, plan: LookPlan): void {
    const state = this.state;
    const cards = player.peekTopCards(plan.count);
    if (cards.length === 0) {
      this.log(`«${card.name}»: в колоде и сбросе нет карт для просмотра`);
      this.finishLook();
      return;
    }
    state.pendingLook = {
      requestId: crypto.randomUUID(),
      playerId: player.id,
      cardId: card.id,
      cardName: card.name,
      cards,
      options: [...plan.options],
    };
    state.phase = 'awaitingLook';
    this.log(
      `${player.name} смотрит верхние карты колоды (${cards.length}): ` +
        cards.map(card => `«${card.name}»`).join(', '),
    );
  }

  /** Решение по просмотренным картам: взять, уничтожить, вернуть или пропустить. */
  private handleLookAction(
    playerId: string,
    action: Extract<ClientAction, { type: 'RESOLVE_LOOK' }>,
  ): void {
    const state = this.state;
    const pending = state.pendingLook;
    if (state.phase !== 'awaitingLook' || !pending) {
      throw new Error('Сейчас нет просмотра карт колоды');
    }
    if (pending.playerId !== playerId) throw new Error('Сейчас не ваш ход');
    const player = state.players.find(p => p.id === playerId);
    if (!player) throw new Error('Игрок не найден');

    const { action: option, cardInstanceId } = action.payload;
    if (!pending.options.includes(option)) {
      throw new Error('Это решение недоступно для этой карты');
    }

    const topCard = pending.cards[0];
    switch (option) {
      case 'take': {
        const card = player.takeTopCard();
        if (!card) throw new Error('В колоде нет карт');
        this.log(`${player.name} берёт «${card.name}» с верха колоды`);
        break;
      }
      case 'destroy': {
        const target = cardInstanceId
          ? pending.cards.find(card => card.instanceId === cardInstanceId)
          : pending.cards.length === 1
            ? topCard
            : undefined;
        if (!target) throw new Error('Выберите карту из просмотренных');
        const destroyed = player.removeTopCard(target.instanceId, pending.cards.length);
        if (!destroyed) throw new Error('Этой карты больше нет на верху колоды');
        state.destroyedCards.push(destroyed);
        this.log(`${player.name} уничтожает «${destroyed.name}» из своей колоды`);
        break;
      }
      case 'return':
        this.log(`${player.name} возвращает «${topCard?.name ?? 'карту'}» на верх колоды`);
        break;
      case 'skip':
        this.log(`${player.name} оставляет просмотренные карты на верх колоды`);
        break;
    }

    this.finishLook();
  }

  /** Закрывает просмотр и продолжает ход (или запускает отложенную атаку). */
  private finishLook(): void {
    const state = this.state;
    state.pendingLook = undefined;
    const deferred = this.deferredAttack;
    this.deferredAttack = undefined;
    if (deferred) {
      state.phase = 'playerTurn';
      this.beginDefense(deferred.attacker, deferred.card, deferred.plan, deferred.chosenTargetId);
      return;
    }
    state.phase = 'playerTurn';
  }

  /** Ответ цели атаки: сыграть карту защиты или отказаться. */
  private handleDefenseAction(
    playerId: string,
    action: Extract<ClientAction, { type: 'DEFEND' | 'DECLINE_DEFEND' }>,
  ): void {
    const state = this.state;
    const pending = state.pendingDefense;
    if (state.phase !== 'awaitingDefense' || !pending) {
      throw new Error('Сейчас нет атаки, от которой можно защититься');
    }
    if (!pending.awaitingIds.includes(playerId)) {
      throw new Error('Вы не можете защищаться от этой атаки');
    }
    const defender = state.players.find(p => p.id === playerId);
    if (!defender) throw new Error('Игрок не найден');

    if (action.type === 'DEFEND') {
      const card = defender.hand.find(c => c.instanceId === action.payload.cardInstanceId);
      if (!card) throw new Error('Карты нет в руке');
      if (!canUseAsDefense(card)) throw new Error('Эта карта не может защитить');
      const attacker = state.players.find(p => p.id === pending.attackerId);
      if (!attacker) throw new Error('Атакующий не найден');
      this.log(`${defender.name} защищается картой «${card.name}»`);
      resolveDefense(defender, card, state.players, attacker, this.playContext());
      this.log(`${defender.name} избегает атаки`);
      pending.defendedIds.push(defender.id);
    } else {
      this.log(`${defender.name} не защищается`);
    }

    pending.awaitingIds = pending.awaitingIds.filter(id => id !== playerId);
    if (pending.awaitingIds.length === 0) this.finishAttack();
  }

  /** Применяет атаку к незащитившимся и возвращает игру в обычный ход. */
  private finishAttack(): void {
    const state = this.state;
    const pending = state.pendingDefense;
    if (!pending) return;
    state.pendingDefense = undefined;
    if (state.phase === 'ended') return;
    state.phase = 'playerTurn';
    const attacker = state.players.find(p => p.id === pending.attackerId);
    if (!attacker) return;
    const plan = planAttack(attacker, pending.attackEffects, state.players, {
      targetId: pending.chosenTargetId,
      restrictTo: new Set(pending.targetIds),
    });
    resolveAttack(attacker, plan, pending.defendedIds, this.playContext());
  }

  private startTurn(): void {
    const state = this.state;
    const player = state.players[state.currentTurnIndex];
    const added: string[] = [];
    while (state.market.length < 5 && state.mainDeck.length > 0) {
      const card = state.mainDeck.shift()!;
      state.market.push(card);
      added.push(card.name);
    }
    if (added.length > 0) {
      this.log(`${player.name}: барахолка пополнена (${added.map(name => `«${name}»`).join(', ')})`);
    }
    if (state.market.length < 5) {
      this.log('Основная колода пуста: барахолка не пополнена до 5');
    }
    // TODO: здесь же будут разрешаться беспределы и эффекты «в начале хода».
  }

  private handleDamage(target: Player, _amount: number, _source: Player): void {
    if (target.health > 0) return;
    this.handleDeath(target);
  }

  private handleDeath(player: Player): void {
    const state = this.state;
    if (state.deadTokensPool.length === 0) {
      state.phase = 'ended';
      this.log(`${player.name} погибает, но жетоны дохлых колдунов закончились. Игра окончена.`);
      return;
    }
    const index = Math.floor(Math.random() * state.deadTokensPool.length);
    const [token] = state.deadTokensPool.splice(index, 1);
    player.addDeadToken(token);
    player.health = token.reviveHealth ?? 20;
    this.log(
      `${player.name} погибает и получает жетон «${token.name}». Жизни восстановлены до ${player.health}.`,
    );
  }

  private log(message: string): void {
    this.state.log.push(message);
    if (this.state.log.length > MAX_LOG_ENTRIES) {
      this.state.log.splice(0, this.state.log.length - MAX_LOG_ENTRIES);
    }
  }

  viewFor(viewerId?: string) {
    const { players, mainDeck, legendStack, pendingLook, ...visible } = this.state;
    return {
      ...visible,
      mainDeckCount: mainDeck.length,
      legendStackCount: legendStack.length,
      pendingLook: pendingLook
        ? {
            ...pendingLook,
            cards: pendingLook.playerId === viewerId ? pendingLook.cards : [],
          }
        : undefined,
      players: players.map(({ hand, drawDeck, ...publicPlayer }) => ({
        ...publicPlayer,
        hand: viewerId === publicPlayer.id ? hand : [],
        handCount: hand.length,
        drawDeckCount: drawDeck.length,
      })),
    };
  }

  /**
   * Инициализация начального состояния игры
   */
  private initializeGameState(players: Player[], gameId: string): EngineState {
    // Основная колода: по 2 экземпляра каждой не-стартовой карты
    const nonStarterIds = generateMainDeckCardList();
    const mainDeckCards: Card[] = [];
    nonStarterIds.forEach((templateId) => {
      const instances = createMultipleInstances(templateId, 2);
      mainDeckCards.push(...instances);
    });
    // Вялые палочки не входят в основную колоду: они лежат отдельной стопкой.

    // Перемешиваем основную колоду
    const shuffledMainDeck = shuffleArray(mainDeckCards);

    // Барахолка: первые 5 карт
    const market = shuffledMainDeck.splice(0, 5);

    // Стопка легенд (пока пустая, позже добавим)
    const legendStack: Card[] = [];

    // Стопка шальной магии (отдельно)
    const wildMagicDeck = createMultipleInstances("wild_magic", 5);

    // Стопка вялых палочек: 16 карт, не покупаются, выдаются эффектами.
    const limpWandDeck = createMultipleInstances("limp_wand", 16);

    // Пул жетонов дохлых колдунов: по 4 на каждого игрока.
    const deadTokensPool = createDeadTokenPool(players.length);

    // Порядок ходов — по порядку игроков
    const turnOrder = players.map((p) => p.id);
    const firstPlayer = players.find((p) => p.id === turnOrder[0])!;
    const log = [
      `Игра началась: ${players.map((p) => p.name).join(', ')}`,
      `Первым ходит ${firstPlayer.name}`,
    ];

    return {
      gameId,
      players,
      turnOrder,
      currentTurnIndex: 0,
      phase: "playerTurn",
      mainDeck: shuffledMainDeck,
      market,
      legendStack,
      wildMagicDeck,
      limpWandDeck,
      mayhemDiscard: [],
      destroyedCards: [],
      deadTokensPool,
      grandPrizeHolderId: undefined,
      rlyehControllerId: undefined,
      pendingDefense: undefined,
      pendingLook: undefined,
      log,
    };
  }
}
