import type { Card, CardEffect, LookOption, TargetType } from '../types/types';
import type { Player } from './player';

export interface PlayContext {
  /** Вызывается сразу после урона: движок успевает проверить смерть до следующего эффекта. */
  onDamage?: (target: Player, amount: number, source: Player) => void;
  /** Берёт вялую палочку из отдельной стопки и кладёт в сброс цели. */
  giveLimpWand?: (target: Player) => Card | undefined;
  /** Пишет событие в журнал игры. */
  log?: (message: string) => void;
}

interface PlannedStep {
  keyword: string;
  value?: number;
  targets: Player[];
}

export interface AttackPlan {
  /** Эффекты «Атака» на самого атакующего: применяются сразу при розыгрыше. */
  selfSteps: PlannedStep[];
  /** Эффекты «Атака» против врагов: применяются после решений о защите. */
  enemySteps: PlannedStep[];
  /** ID целей, которые могут защищаться от атаки. */
  targetIds: string[];
}

/** Просмотр верхних карт колоды, который ждёт решения игрока. */
export interface LookPlan {
  /** Сколько верхних карт смотреть. */
  count: number;
  /** Какие решения разрешены описанием карты. */
  options: LookOption[];
}

/** Для этих keyword значение обязательно. */
const VALUE_KEYWORDS = new Set(['power', 'damage', 'draw', 'heal']);
/** Что движок умеет исполнять при розыгрыше карты. */
export const PLAY_KEYWORDS = new Set(['power', 'damage', 'draw', 'heal', 'giveLimpWand', 'look']);
/** Что движок умеет исполнять в блоке «Атака». */
export const ATTACK_KEYWORDS = new Set(['power', 'damage', 'draw', 'heal', 'giveLimpWand']);
/** Что движок умеет исполнять в блоке «Защита». */
export const DEFENSE_KEYWORDS = new Set(['power', 'damage', 'draw', 'heal', 'giveLimpWand', 'discardSelf']);
/** Решения, которые можно предложить после просмотра верхних карт. */
const LOOK_OPTIONS = new Set<LookOption>(['take', 'destroy', 'return', 'skip']);

function assertSupported(effects: CardEffect[], allowed: Set<string>, label: string): void {
  for (const effect of effects) {
    const valueMissing = VALUE_KEYWORDS.has(effect.keyword) && effect.value === undefined;
    if (effect.condition || effect.then || effect.optional || !allowed.has(effect.keyword) || valueMissing) {
      throw new Error(`${label}: эффект пока не поддерживается (${effect.keyword})`);
    }
  }
}

/** Годится ли карта как защитная: есть блок «Защита» и все его эффекты поддержаны. */
export function canUseAsDefense(card: Card): boolean {
  const effects = card.defenseEffects ?? [];
  if (effects.length === 0) return false;
  try {
    assertSupported(effects, DEFENSE_KEYWORDS, 'Защита');
    return true;
  } catch {
    return false;
  }
}

/** Игроки по часовой стрелке, начиная со следующего после source. */
function clockwise(players: Player[], source: Player): Player[] {
  const index = players.indexOf(source);
  if (index === -1) return [...players];
  return [...players.slice(index + 1), ...players.slice(0, index)];
}

function resolveTargets(
  source: Player,
  target: TargetType | undefined,
  players: Player[],
  targetId: string | undefined,
  attacker: Player | undefined,
  restrictTo?: Set<string>,
): Player[] {
  const enemies = clockwise(players, source);
  const enemy = targetId === undefined ? undefined : players.find(p => p.id === targetId && p !== source);
  let list: Player[];
  switch (target ?? 'self') {
    case 'self':
      return [source];
    case 'chosenEnemy':
      if (!enemy) throw new Error('Выберите противника');
      list = [enemy];
      break;
    case 'leftEnemy':
      list = [players[(players.indexOf(source) + 1) % players.length]];
      break;
    case 'rightEnemy':
      list = [players[(players.indexOf(source) + players.length - 1) % players.length]];
      break;
    case 'allEnemies':
      list = enemies;
      break;
    case 'allPlayers':
      list = [...enemies, source];
      break;
    case 'strongestEnemy': {
      const sorted = [...enemies].sort((a, b) => b.health - a.health);
      list = sorted.length ? [sorted[0]] : [];
      break;
    }
    case 'weakestEnemy': {
      const sorted = [...enemies].sort((a, b) => a.health - b.health);
      list = sorted.length ? [sorted[0]] : [];
      break;
    }
    case 'attacker':
      if (!attacker) throw new Error('Нет атакующего для ответного эффекта');
      list = [attacker];
      break;
    default:
      throw new Error(`Не поддерживается цель: ${target}`);
  }
  // При разрешении уже объявленной атаки бьём только по объявленным целям.
  return restrictTo && (target ?? 'self') !== 'self' ? list.filter(player => restrictTo.has(player.id)) : list;
}

function planEffects(
  source: Player,
  effects: CardEffect[],
  players: Player[],
  targetId: string | undefined,
  attacker: Player | undefined,
  restrictTo?: Set<string>,
): PlannedStep[] {
  return effects.map(effect => ({
    keyword: effect.keyword,
    value: effect.value,
    targets: resolveTargets(source, effect.target, players, targetId, attacker, restrictTo),
  }));
}

/** Проверяет и рассчитывает блок «Атака» до любых изменений состояния. */
export function planAttack(
  attacker: Player,
  effects: CardEffect[],
  players: Player[],
  options: { targetId?: string; restrictTo?: Set<string> } = {},
): AttackPlan {
  assertSupported(effects, ATTACK_KEYWORDS, 'Атака');
  const selfEffects = effects.filter(effect => (effect.target ?? 'self') === 'self');
  const enemyEffects = effects.filter(effect => (effect.target ?? 'self') !== 'self');
  const selfSteps = planEffects(attacker, selfEffects, players, options.targetId, undefined);
  const enemySteps = planEffects(attacker, enemyEffects, players, options.targetId, undefined, options.restrictTo);
  const targetIds = [...new Set(enemySteps.flatMap(step => step.targets.map(target => target.id)))]
    .filter(id => id !== attacker.id);
  return { selfSteps, enemySteps, targetIds };
}

/** Проверяет эффект look и возвращает план просмотра до изменения колоды. */
function planLook(effects: CardEffect[]): LookPlan | undefined {
  const lookEffects = effects.filter(effect => effect.keyword === 'look');
  if (lookEffects.length === 0) return undefined;
  if (lookEffects.length > 1) throw new Error('Разыгрыш: поддерживается только один look');
  const effect = lookEffects[0];
  if ((effect.target ?? 'self') !== 'self') {
    throw new Error('Разыгрыш: look работает только со своей колодой');
  }
  if (typeof effect.value !== 'number' || !Number.isSafeInteger(effect.value) || effect.value < 1) {
    throw new Error('Разыгрыш: у look должно быть целое value ≥ 1');
  }
  if (!effect.options?.length) {
    throw new Error('Разыгрыш: у look должен быть список options');
  }
  for (const option of effect.options) {
    if (!LOOK_OPTIONS.has(option)) throw new Error(`Разыгрыш: неизвестное решение look (${option})`);
  }
  return { count: effect.value, options: [...effect.options] };
}

/** Проверяет и рассчитывает защиту; вызывать до сброса карты. */
export function planDefense(
  defender: Player,
  card: Card,
  players: Player[],
  attacker: Player,
): PlannedStep[] {
  const effects = card.defenseEffects ?? [];
  if (effects.length === 0) throw new Error('Эта карта не защищает');
  assertSupported(effects, DEFENSE_KEYWORDS, 'Защита');
  return planEffects(
    defender,
    effects.filter(effect => effect.keyword !== 'discardSelf'),
    players,
    undefined,
    attacker,
  );
}

function applySteps(steps: PlannedStep[], source: Player, context: PlayContext): void {
  for (const { keyword, value, targets } of steps) {
    for (const player of targets) {
      switch (keyword) {
        case 'power': {
          player.addPower(value!);
          context.log?.(`${player.name}: мощь +${value} (итого ${player.powerThisTurn})`);
          break;
        }
        case 'damage': {
          const before = player.health;
          const actual = player.takeDamage(value!);
          context.log?.(`${player.name} получает урон: ${actual} (${before} → ${player.health})`);
          context.onDamage?.(player, actual, source);
          break;
        }
        case 'heal': {
          const before = player.health;
          const healed = player.heal(value!);
          context.log?.(
            healed > 0
              ? `${player.name} лечится: +${healed} (${before} → ${player.health})`
              : `${player.name} уже на максимуме жизней`,
          );
          break;
        }
        case 'draw': {
          const drawn = player.drawCards(value!);
          context.log?.(`${player.name} берёт карты: ${drawn}`);
          break;
        }
        case 'giveLimpWand': {
          const wand = context.giveLimpWand?.(player);
          if (wand) {
            context.log?.(`${player.name} получает «${wand.name}»`);
          } else {
            context.log?.('Вялых палочек не осталось: эффект не применяется');
          }
          break;
        }
        case 'discardSelf':
          // Карта защиты уже сброшена в сброс как стоимость защиты.
          break;
        case 'look':
          // Просмотр колоды запускается движком отдельной фазой awaitingLook.
          break;
        default:
          throw new Error(`Эффект пока не поддерживается: ${keyword}`);
      }
    }
  }
}

export interface PlayResult {
  /** Атака, которая ждёт решений о защите, или undefined. */
  attack?: AttackPlan;
  /** Просмотр верхних карт, который ждёт решения игрока, или undefined. */
  look?: LookPlan;
}

/**
 * Сначала проверяем ВСЕ эффекты: ошибка цели не должна списать карту или дать мощь.
 * Блок «Атака» с целями-врагами возвращается движку: он запускает фазу защиты.
 * Эффект look возвращается движку: он запускает фазу awaitingLook.
 */
export function resolvePlay(
  source: Player,
  card: Card,
  players: Player[],
  targetId?: string,
  context: PlayContext = {},
): PlayResult {
  const playEffects = card.onPlayEffects ?? [];
  assertSupported(playEffects, PLAY_KEYWORDS, 'Разыгрыш');
  const look = planLook(playEffects);
  const playSteps = planEffects(
    source,
    playEffects.filter(effect => effect.keyword !== 'look'),
    players,
    targetId,
    undefined,
  );
  const attack = card.attackEffects?.length
    ? planAttack(source, card.attackEffects, players, { targetId })
    : undefined;

  const enemy = targetId === undefined ? undefined : players.find(p => p.id === targetId && p !== source);
  context.log?.(
    `${source.name} разыгрывает «${card.name}»${enemy ? ` против ${enemy.name}` : ''}`,
  );

  source.playCard(card.instanceId);
  const basePower = card.power ?? 0;
  if (basePower > 0) {
    source.addPower(basePower);
    context.log?.(`${source.name}: мощь +${basePower} (итого ${source.powerThisTurn})`);
  }
  applySteps(playSteps, source, context);
  if (attack) applySteps(attack.selfSteps, source, context);

  return { attack: attack && attack.enemySteps.length > 0 ? attack : undefined, look };
}

/** Применяет атаку к целям, которые не защитились (порядок уже по часовой стрелке). */
export function resolveAttack(
  attacker: Player,
  plan: AttackPlan,
  defendedIds: string[],
  context: PlayContext,
): void {
  const defended = new Set(defendedIds);
  const steps = plan.enemySteps.map(step => ({
    ...step,
    targets: step.targets.filter(player => player.id === attacker.id || !defended.has(player.id)),
  }));
  applySteps(steps, attacker, context);
}

/** Сбрасывает карту защиты как стоимость и применяет её эффекты (включая урон атакующему). */
export function resolveDefense(
  defender: Player,
  card: Card,
  players: Player[],
  attacker: Player,
  context: PlayContext,
): void {
  const steps = planDefense(defender, card, players, attacker);
  if (!defender.discardFromHand(card.instanceId)) throw new Error('Карты нет в руке');
  applySteps(steps, defender, context);
}
