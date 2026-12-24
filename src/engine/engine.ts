import type { GameState, Card, DeadToken, ClientAction } from "../types/types";
import { Player } from "./player";
import {
  createMultipleInstances,
  shuffleArray,
  generateMainDeckCardList,
} from "./utilities/card-utils";
import { resolvePlay } from "./effect-resolver";

type EngineState = Omit<GameState, 'players'> & { players: Player[] };

export class Engine {
  readonly state: EngineState;

  constructor(gameId: string, seats: { playerId: string; name: string }[]) {
    const players = seats.map(p => new Player(p.playerId, p.name));
    this.state = this.initializeGameState(players, gameId);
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
        resolvePlay(player, card, state.players, targetPlayerId);
        break;
      }
      case 'BUY_CARD': {
        const { zone, cardIndex = 0 } = action.payload;
        const pile = zone === 'market' ? state.market : state.wildMagicDeck;
        const card = pile[cardIndex];
        if (!card) throw new Error('Нет карты с таким индексом');
        if (player.powerThisTurn < card.cost) throw new Error('Не хватает мощи');
        player.powerThisTurn -= card.cost;
        card.ownerId = player.id;
        pile.splice(cardIndex, 1);
        player.addToDiscard(card);
        if (zone === 'market' && state.mainDeck.length) {
          pile.splice(cardIndex, 0, state.mainDeck.shift()!);
        }
        break;
      }
      case 'END_TURN':
        player.discardHand();
        player.discardPile.push(...player.playArea.splice(0));
        player.resetPower();
        player.drawCards(5);
        state.currentTurnIndex = (state.currentTurnIndex + 1) % state.players.length;
        break;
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
    let mainDeckCards: Card[] = [];
    nonStarterIds.forEach((templateId) => {
      const instances = createMultipleInstances(templateId, 2);
      mainDeckCards.push(...instances);
    });
    // Добавляем дополнительные вялые палочки
    const extraLimpWands = createMultipleInstances("limp_wand", 5);
    mainDeckCards.push(...extraLimpWands);

    // Перемешиваем основную колоду
    const shuffledMainDeck = shuffleArray(mainDeckCards);

    // Барахолка: первые 5 карт
    const market = shuffledMainDeck.splice(0, 5);

    // Стопка легенд (пока пустая, позже добавим)
    const legendStack: Card[] = [];

    // Стопка шальной магии (отдельно)
    const wildMagicDeck = createMultipleInstances("wild_magic", 5);

    // Стопка вялых палочек (отдельно)
    const limpWandDeck = createMultipleInstances("limp_wand", 10);

    // Пул жетонов дохлых колдунов (пока пустой)
    const deadTokensPool: DeadToken[] = [];

    // Порядок ходов — по порядку игроков
    const turnOrder = players.map((p) => p.id);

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
      log: ["Игра началась"],
    };
  }
}
