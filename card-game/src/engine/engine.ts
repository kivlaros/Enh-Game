import type { GameState, Card, DeadToken, ClientAction } from "../types/types";
import { Player } from "./player";
import {
  createMultipleInstances,
  shuffleArray,
  generateMainDeckCardList,
} from "./utilities/card-utils";
import { resolvePlay } from "./effect-resolver";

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

export class Engine {
  readonly state: EngineState;

  constructor(gameId: string, seats: { playerId: string; name: string }[]) {
    const players = seats.map(p => new Player(p.playerId, p.name));
    this.state = this.initializeGameState(players, gameId);
    this.startTurn();
  }

  handle(playerId: string, action: ClientAction): void {
    const state = this.state;
    const player = state.players[state.currentTurnIndex];
    if (state.phase !== 'playerTurn' || player.id !== playerId) {
      throw new Error('Сейчас не ваш ход');
    }
    switch (action.type) {
      case 'PLAY_CARD': {
        const { cardInstanceId, targetPlayerId } = action.payload;
        const card = player.hand.find(c => c.instanceId === cardInstanceId);
        if (!card) throw new Error('Карты нет в руке');
        resolvePlay(player, card, state.players, targetPlayerId, {
          onDamage: (target, amount, source) => this.handleDamage(target, amount, source),
          giveLimpWand: target => {
            const wand = state.limpWandDeck.shift();
            if (!wand) return undefined;
            wand.ownerId = target.id;
            target.addToDiscard(wand);
            return wand;
          },
          log: message => this.log(message),
        });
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
    const { players, mainDeck, legendStack, ...visible } = this.state;
    return {
      ...visible,
      mainDeckCount: mainDeck.length,
      legendStackCount: legendStack.length,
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
      deadTokensPool,
      grandPrizeHolderId: undefined,
      rlyehControllerId: undefined,
      pendingDefense: undefined,
      log,
    };
  }
}
