// Игровое поле: своя рука, противники, рынок, стопки и журнал.

import type { AppController } from '../../core/controller';
import type { AppState } from '../../core/store';
import type {
  Card,
  GameStateView,
  LookOption,
  PendingDefense,
  PendingLook,
  PlayerView,
} from '../../protocol/messages';
import {
  canDefendWith,
  cardNeedsTarget,
  currentTurnPlayerId,
  isPlayerTurn,
  lookOptionLabel,
  phaseLabel,
} from '../../protocol/cards';
import { el } from '../dom';
import { cardView } from '../components/card';

export interface BoardOptions {
  spectator: boolean;
}

export function gameScreen(state: AppState, controller: AppController): HTMLElement {
  if (!state.gamestate) {
    return el(
      'div',
      { class: 'screen screen--center' },
      el(
        'div',
        { class: 'panel panel--narrow' },
        el('p', { class: 'muted', text: 'Ожидание состояния игры…' }),
        el('button', { class: 'btn', type: 'button', onclick: () => controller.leaveRoom() }, 'Покинуть комнату'),
      ),
    );
  }
  return renderBoard(state, controller, { spectator: false });
}

export function renderBoard(state: AppState, controller: AppController, options: BoardOptions): HTMLElement {
  const game = state.gamestate;
  if (!game) throw new Error('Нет gamestate для отрисовки поля');

  const myId = options.spectator ? null : state.playerId;
  const me = myId ? game.players.find(player => player.id === myId) ?? null : null;
  const opponents = game.players.filter(player => player.id !== myId);
  const myTurn = isPlayerTurn(game, myId);
  const current = game.players.find(player => player.id === currentTurnPlayerId(game)) ?? null;
  const pendingDefense = game.pendingDefense ?? null;
  const pendingLook = game.pendingLook ?? null;
  const mustDefend = Boolean(myId && pendingDefense && pendingDefense.awaitingIds.includes(myId));
  const mustLook = Boolean(myId && pendingLook && pendingLook.playerId === myId);
  const pendingCard =
    state.pendingTargetCardId && me
      ? me.hand.find(card => card.instanceId === state.pendingTargetCardId) ?? null
      : null;

  const main = el('div', { class: 'game__main' });
  if (pendingDefense) {
    main.append(renderDefensePanel(game, pendingDefense, myId, mustDefend, controller));
  }
  if (pendingLook) {
    main.append(renderLookPanel(game, pendingLook, mustLook, controller));
  }
  if (!options.spectator) {
    main.append(renderMyPanel(me, myTurn, pendingCard, controller, mustDefend));
  }
  main.append(renderMarket(game, me, myTurn, controller));
  main.append(renderLog(game));

  const aside = el('div', { class: 'game__aside' });
  aside.append(renderOpponents(opponents, pendingCard, current, controller));
  aside.append(renderPiles(game));

  return el(
    'div',
    { class: 'screen game' },
    renderTopBar(state, controller, options, current, myTurn),
    el('div', { class: 'game__cols' }, main, aside),
  );
}

function renderTopBar(
  state: AppState,
  controller: AppController,
  options: BoardOptions,
  current: PlayerView | null,
  myTurn: boolean,
): HTMLElement {
  const room = state.room;
  const phase = state.gamestate?.phase;
  return el(
    'header',
    { class: 'panel game__top' },
    el(
      'div',
      {},
      el('h1', { class: 'title title--small', text: room ? `Стол «${room.name}»` : 'Игра' }),
      room
        ? el('p', { class: 'muted small' }, 'Код комнаты: ', el('code', { text: room.roomId }))
        : null,
    ),
    el(
      'div',
      { class: 'game__status' },
      options.spectator ? el('span', { class: 'badge badge--accent', text: 'наблюдение' }) : null,
      el('span', { class: 'badge', text: current ? `ход: ${current.name}` : 'ход не определён' }),
      myTurn ? el('span', { class: 'badge badge--accent', text: 'ваш ход' }) : null,
      phase && phase !== 'playerTurn'
        ? el('span', { class: 'badge badge--warn', text: phaseLabel(phase) })
        : null,
    ),
    el(
      'div',
      { class: 'actions' },
      el(
        'button',
        { class: 'btn btn--ghost', type: 'button', onclick: () => controller.leaveRoom() },
        options.spectator ? 'Покинуть просмотр' : 'Покинуть комнату',
      ),
    ),
  );
}

function healthBar(player: PlayerView): HTMLElement {
  const ratio = player.maxHealth > 0 ? Math.max(0, Math.min(1, player.health / player.maxHealth)) : 0;
  return el(
    'div',
    { class: 'health', title: `${player.health} / ${player.maxHealth}` },
    el('div', { class: 'health__fill', style: `width: ${(ratio * 100).toFixed(1)}%` }),
    el('span', { class: 'health__text', text: `${player.health} / ${player.maxHealth}` }),
  );
}


function renderDefensePanel(
  game: GameStateView,
  pending: PendingDefense,
  myId: string | null,
  mustDefend: boolean,
  controller: AppController,
): HTMLElement {
  const nameOf = (id: string) => game.players.find(player => player.id === id)?.name ?? id;
  const statusOf = (id: string) =>
    pending.defendedIds.includes(id)
      ? 'защитился'
      : pending.awaitingIds.includes(id)
        ? 'решает'
        : 'не защищается';
  const defender = myId ? game.players.find(player => player.id === myId) ?? null : null;
  const hasGuard = Boolean(defender?.hand.some(canDefendWith));
  return el(
    'section',
    { class: 'panel defense-panel' },
    el('h2', { class: 'panel__title', text: `Атака: «${pending.cardName}»` }),
    el('p', {
      class: 'muted small',
      text: `Атакует ${nameOf(pending.attackerId)}. Цели: ${pending.targetIds
        .map(id => `${nameOf(id)} (${statusOf(id)})`)
        .join(', ')}.`,
    }),
    mustDefend
      ? el('p', {
          class: 'muted small',
          text: hasGuard
            ? 'Выберите карту защиты на руке или откажитесь от защиты.'
            : 'У вас нет карт защиты на руке — остаётся отказаться от защиты.',
        })
      : myId === pending.attackerId
        ? el('p', { class: 'muted small', text: 'Идёт ожидание решений целей о защите.' })
        : null,
    mustDefend
      ? el(
          'button',
          { class: 'btn btn--ghost', type: 'button', onclick: () => controller.declineDefense() },
          'Не защищаться',
        )
      : null,
  );
}

function renderLookPanel(
  game: GameStateView,
  pending: PendingLook,
  mustLook: boolean,
  controller: AppController,
): HTMLElement {
  const ownerName = game.players.find(player => player.id === pending.playerId)?.name ?? pending.playerId;
  const title = `Просмотр колоды: «${pending.cardName}»`;

  if (!mustLook) {
    return el(
      'section',
      { class: 'panel defense-panel' },
      el('h2', { class: 'panel__title', text: title }),
      el('p', {
        class: 'muted small',
        text: `${ownerName} смотрит верхние карты своей колоды и выбирает, что с ними сделать.`,
      }),
    );
  }

  const actionButton = (option: LookOption, card?: Card) =>
    el(
      'button',
      {
        class: 'btn btn--small btn--primary',
        type: 'button',
        onclick: () => controller.resolveLook(option, card?.instanceId),
      },
      lookOptionLabel(option),
    );

  const cards = pending.cards.map(card =>
    el(
      'div',
      { class: 'look-card' },
      cardView(card),
      el(
        'div',
        { class: 'actions' },
        pending.options.includes('take') ? actionButton('take', card) : null,
        pending.options.includes('destroy') ? actionButton('destroy', card) : null,
        pending.options.includes('return') ? actionButton('return', card) : null,
      ),
    ),
  );

  return el(
    'section',
    { class: 'panel defense-panel' },
    el('h2', { class: 'panel__title', text: title }),
    el('p', {
      class: 'muted small',
      text: 'Выберите, что сделать с верхними картами своей колоды.',
    }),
    cards.length
      ? el('div', { class: 'hand' }, ...cards)
      : el('p', { class: 'muted', text: 'В колоде нет карт.' }),
    pending.options.includes('skip')
      ? el('div', { class: 'actions' }, actionButton('skip'))
      : null,
  );
}

function renderMyPanel(
  me: PlayerView | null,
  myTurn: boolean,
  pendingCard: Card | null,
  controller: AppController,
  mustDefend: boolean,
): HTMLElement {
  if (!me) {
    return el(
      'section',
      { class: 'panel' },
      el('p', { class: 'muted', text: 'Вы не участвуете в партии.' }),
    );
  }

  const hand = el(
    'div',
    { class: 'hand' },
    ...(me.hand.length
      ? me.hand.map(card => {
          const canGuard = mustDefend && canDefendWith(card);
          const needsTarget = !canGuard && cardNeedsTarget(card);
          return cardView(card, {
            actionLabel: canGuard ? 'Защититься' : needsTarget ? 'Выбрать цель' : 'Разыграть',
            actionDisabled: canGuard ? false : !myTurn,
            actionTitle: canGuard
              ? 'Сбросить эту карту, чтобы избежать атаки'
              : myTurn
                ? needsTarget
                  ? 'После нажатия выберите противника'
                  : undefined
                : 'Сейчас не ваш ход',
            selected: pendingCard?.instanceId === card.instanceId,
            onAction: () =>
              canGuard
                ? controller.defend(card.instanceId)
                : needsTarget
                  ? controller.beginTargeting(card.instanceId)
                  : controller.playCard(card.instanceId),
          });
        })
      : [el('p', { class: 'muted', text: 'Рука пуста.' })]),
  );

  const targetHint = pendingCard
    ? el(
        'div',
        { class: 'target-hint' },
        el('span', { text: `Выберите противника для «${pendingCard.name}»` }),
        el(
          'button',
          { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => controller.cancelTargeting() },
          'Отмена',
        ),
      )
    : null;

  return el(
    'section',
    { class: 'panel my-panel' },
    el(
      'header',
      { class: 'panel__head' },
      el('h2', { class: 'panel__title', text: `Вы: ${me.name}` }),
      el('span', { class: 'badge', text: `рука: ${me.hand.length}` }),
    ),
    healthBar(me),
    el(
      'div',
      { class: 'stats' },
      el('span', { class: 'stat' }, 'Мощь за ход: ', el('b', { text: String(me.powerThisTurn) })),
      el('span', { class: 'stat', text: `Колода: ${me.drawDeckCount}` }),
      el('span', { class: 'stat', text: `Сброс: ${me.discardPile.length}` }),
      el('span', { class: 'stat', text: `На столе: ${me.playArea.length}` }),
      me.deadTokens.length
        ? el('span', { class: 'stat', text: `Жетоны: ${me.deadTokens.length}` })
        : null,
    ),
    targetHint,
    el('h3', { class: 'panel__subtitle', text: 'Карты на руке' }),
    hand,
    el(
      'div',
      { class: 'actions' },
      el(
        'button',
        {
          class: 'btn btn--primary',
          type: 'button',
          disabled: !myTurn,
          title: myTurn ? undefined : 'Сейчас не ваш ход',
          onclick: () => controller.endTurn(),
        },
        'Закончить ход',
      ),
    ),
  );
}

function renderOpponents(
  opponents: PlayerView[],
  pendingCard: Card | null,
  current: PlayerView | null,
  controller: AppController,
): HTMLElement {
  const targeting = pendingCard !== null;

  const nodes = opponents.map(player => {
    const isCurrent = current?.id === player.id;
    return el(
      'article',
      {
        class: `opponent${targeting ? ' opponent--target' : ''}${isCurrent ? ' opponent--current' : ''}`,
        role: targeting ? 'button' : undefined,
        tabindex: targeting ? '0' : undefined,
        title: targeting ? 'Выбрать целью' : undefined,
        onclick: targeting ? () => controller.chooseTarget(player.id) : undefined,
        onkeydown: targeting
          ? (event: Event) => {
              const key = (event as KeyboardEvent).key;
              if (key === 'Enter' || key === ' ') {
                event.preventDefault();
                controller.chooseTarget(player.id);
              }
            }
          : undefined,
      },
      el(
        'header',
        { class: 'opponent__head' },
        el('h3', { class: 'opponent__name', text: player.name }),
        isCurrent ? el('span', { class: 'badge badge--accent', text: 'ходит' }) : null,
      ),
      healthBar(player),
      el('p', {
        class: 'opponent__stats muted small',
        text: `Мощь: ${player.powerThisTurn} · Рука: ${player.handCount} · Колода: ${player.drawDeckCount} · Сброс: ${player.discardPile.length}`,
      }),
      player.playArea.length
        ? el('p', {
            class: 'opponent__table muted small',
            text: `На столе: ${player.playArea.map(card => card.name).join(', ')}`,
          })
        : null,
      player.deadTokens.length
        ? el('p', {
            class: 'opponent__tokens muted small',
            text: `Жетоны дохлых колдунов: ${player.deadTokens.length}`,
          })
        : null,
    );
  });

  return el(
    'section',
    { class: 'panel' },
    el('h2', { class: 'panel__title', text: 'Противники' }),
    targeting
      ? el('p', { class: 'target-hint__label', text: 'Кликните по противнику, чтобы выбрать цель.' })
      : null,
    ...(nodes.length ? nodes : [el('p', { class: 'muted', text: 'Противников нет.' })]),
  );
}

function renderMarket(
  game: GameStateView,
  me: PlayerView | null,
  myTurn: boolean,
  controller: AppController,
): HTMLElement {
  const power = me?.powerThisTurn ?? 0;

  const marketCards = game.market.map((card, index) => {
    const affordable = myTurn && power >= card.cost;
    return cardView(card, {
      actionLabel: `Купить · ${card.cost}`,
      actionDisabled: !affordable,
      actionTitle: !myTurn ? 'Сейчас не ваш ход' : power < card.cost ? 'Не хватает мощи' : undefined,
      onAction: () => controller.buyMarketCard(index),
    });
  });

  const wildTop = game.wildMagicDeck[0];
  const wildCard = wildTop
    ? cardView(wildTop, {
        actionLabel: `Купить · ${wildTop.cost}`,
        actionDisabled: !(myTurn && power >= wildTop.cost),
        actionTitle: !myTurn ? 'Сейчас не ваш ход' : power < wildTop.cost ? 'Не хватает мощи' : undefined,
        onAction: () => controller.buyWildMagic(),
      })
    : el('p', { class: 'muted', text: 'Стопка пуста.' });

  return el(
    'section',
    { class: 'panel' },
    el(
      'header',
      { class: 'panel__head' },
      el('h2', { class: 'panel__title', text: 'Барахолка' }),
      el('span', { class: 'badge badge--gold', text: `мощь: ${power}` }),
    ),
    el('p', {
      class: 'muted small',
      text: 'Покупки доступны только в свой ход и при достаточной мощи.',
    }),
    el(
      'div',
      { class: 'market' },
      ...(marketCards.length ? marketCards : [el('p', { class: 'muted', text: 'Рынок пуст.' })]),
    ),
    el('h3', { class: 'panel__subtitle', text: `Шальная магия (${game.wildMagicDeck.length})` }),
    el('div', { class: 'wild' }, wildCard),
  );
}

function renderPiles(game: GameStateView): HTMLElement {
  const rows: [string, number][] = [
    ['Основная колода', game.mainDeckCount],
    ['Стопка легенд', game.legendStackCount],
    ['Вялые палочки', game.limpWandDeck.length],
    ['Уничтоженные беспределы', game.mayhemDiscard.length],
    ['Уничтоженные карты', game.destroyedCards.length],
    ['Жетоны дохлых колдунов', game.deadTokensPool.length],
  ];
  return el(
    'section',
    { class: 'panel' },
    el('h2', { class: 'panel__title', text: 'Колоды и стопки' }),
    el(
      'ul',
      { class: 'piles' },
      ...rows.map(([label, value]) =>
        el('li', { class: 'piles__row' }, el('span', { text: label }), el('b', { text: String(value) })),
      ),
    ),
  );
}

function renderLog(game: GameStateView): HTMLElement {
  const entries = game.log.slice(-30).reverse();
  return el(
    'section',
    { class: 'panel' },
    el('h2', { class: 'panel__title', text: 'Журнал' }),
    el('p', { class: 'muted small', text: 'Последние 30 событий.' }),
    el(
      'ul',
      { class: 'log' },
      ...(entries.length
        ? entries.map(text => el('li', { class: 'log__item', text }))
        : [el('li', { class: 'log__item muted', text: 'Пока пусто.' })]),
    ),
  );
}
