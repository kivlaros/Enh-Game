// Хелперы по картам и ходу: то, что нужно одинаково всем экранам.

import type { Card, CardEffect, GameStateView, LookOption } from './messages';

const TYPE_LABELS: Record<string, string> = {
  Sign: 'Знак',
  Spell: 'Заклинание',
  Creature: 'Тварь',
  Treasure: 'Сокровище',
  Wizard: 'Волшебник',
  Mayhem: 'Беспредел',
  Legend: 'Легенда',
  Location: 'Место',
  Familiar: 'Фамильяр',
  Wand: 'Палочка',
  Pshik: 'Пшик',
  LimpWand: 'Вялая палочка',
  WildMagic: 'Шальная магия',
};

const TARGET_LABELS: Record<string, string> = {
  self: 'себе',
  chosenEnemy: 'выбранному врагу',
  allEnemies: 'всем врагам',
  leftEnemy: 'соседу слева',
  rightEnemy: 'соседу справа',
  allPlayers: 'всем игрокам',
  strongestEnemy: 'сильнейшему врагу',
  weakestEnemy: 'слабейшему врагу',
  attacker: 'атакующему',
};

const LOOK_OPTION_LABELS: Record<string, string> = {
  take: 'взять',
  destroy: 'уничтожить',
  return: 'вернуть наверх',
  skip: 'оставить',
};

const PHASE_LABELS: Record<string, string> = {
  playerTurn: 'Ход игрока',
  awaitingDefense: 'Ожидание защиты',
  awaitingLook: 'Просмотр колоды',
  resolvingMayhem: 'Разрешение беспредела',
  resolvingLegend: 'Разрешение легенды',
  ended: 'Игра завершена',
  waiting: 'Ожидание',
};

export function cardTypeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type;
}

export function phaseLabel(phase: string): string {
  return PHASE_LABELS[phase] ?? phase;
}

export function lookOptionLabel(option: LookOption): string {
  return LOOK_OPTION_LABELS[option] ?? option;
}

/** Эффекты, которые срабатывают при розыгрыше карты. */
export function cardEffects(card: Card): CardEffect[] {
  return card.onPlayEffects ?? [];
}

/** Карте нужен выбор противника перед PLAY_CARD (учитываем и блок «Атака»). */
export function cardNeedsTarget(card: Card): boolean {
  return [...(card.onPlayEffects ?? []), ...(card.attackEffects ?? [])]
    .some(effect => effect.target === 'chosenEnemy');
}

/** Карта может защитить: у неё есть блок «Защита». */
export function canDefendWith(card: Card): boolean {
  return (card.defenseEffects ?? []).length > 0;
}

export function effectLabel(effect: CardEffect): string {
  const value = effect.value ?? 0;
  const target = effect.target ? TARGET_LABELS[effect.target] : undefined;
  const suffix = target && effect.target !== 'self' ? ` → ${target}` : '';
  switch (effect.keyword) {
    case 'power':
      return `+${value} мощи${suffix}`;
    case 'damage':
      return `урон ${value}${suffix}`;
    case 'heal':
      return `+${value} здоровья${suffix}`;
    case 'draw':
      return `взять ${value} ${plural(value, ['карту', 'карты', 'карт'])}${suffix}`;
    case 'giveLimpWand':
      return `вялая палочка${suffix}`;
    case 'look':
      return `посмотреть ${value} ${plural(value, ['верхнюю карту', 'верхние карты', 'верхних карт'])}` +
        ` (${(effect.options ?? []).map(option => LOOK_OPTION_LABELS[option] ?? option).join(' / ')})`;
    case 'discardSelf':
      return 'сбросить эту карту';
    default:
      return `${effect.keyword}${value ? ` ${value}` : ''}${suffix}`;
  }
}

/** Кто ходит сейчас (id по turnOrder, а не по порядку players). */
export function currentTurnPlayerId(game: GameStateView): string | null {
  return game.turnOrder[game.currentTurnIndex] ?? null;
}

export function isPlayerTurn(game: GameStateView, playerId: string | null): boolean {
  return game.phase === 'playerTurn' && playerId !== null && currentTurnPlayerId(game) === playerId;
}

function plural(count: number, forms: [string, string, string]): string {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last > 1 && last < 5) return forms[1];
  if (last === 1) return forms[0];
  return forms[2];
}
