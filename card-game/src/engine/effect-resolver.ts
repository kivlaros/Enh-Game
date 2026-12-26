import type { Card } from '../types/types';
import type { Player } from './player';

export interface PlayContext {
  /** Вызывается сразу после урона: движок успевает проверить смерть до следующего эффекта. */
  onDamage?: (target: Player, amount: number, source: Player) => void;
  /** Берёт вялую палочку из отдельной стопки и кладёт в сброс цели. */
  giveLimpWand?: (target: Player) => Card | undefined;
  /** Пишет событие в журнал игры. */
  log?: (message: string) => void;
}

// Сначала проверяем ВСЕ эффекты: ошибка цели не должна списать карту или дать мощь.
export function resolvePlay(
  source: Player,
  card: Card,
  players: Player[],
  targetId?: string,
  context: PlayContext = {},
) {
  const playEffects = card.onPlayEffects ?? card.effects ?? [];
  const punishmentEffects = (card.attackEffects ?? []).filter(
    effect => effect.keyword === 'giveLimpWand' && !effect.condition && !effect.then && !effect.optional,
  );
  const effects = [...playEffects, ...punishmentEffects];
  const enemy = players.find(p => p.id === targetId && p !== source);
  if (targetId !== undefined && !enemy) throw new Error('Неверная цель');
  const index = players.indexOf(source);
  const steps = effects.map(effect => {
    const { keyword, value, target = 'self' } = effect;
    const supportedKeywords = ['power', 'damage', 'draw', 'heal', 'giveLimpWand'];
    if (effect.condition || effect.then || (effect.optional && card.id !== 'wild_magic') ||
        !supportedKeywords.includes(keyword) || (keyword !== 'giveLimpWand' && value === undefined)) {
      throw new Error(`Эффект пока не поддерживается: ${keyword}`);
    }
    let targets: Player[];
    switch (target) {
      case 'self': targets = [source]; break;
      case 'chosenEnemy':
        if (!enemy) throw new Error('Выберите противника');
        targets = [enemy];
        break;
      case 'allEnemies':
        // По правилам эффект применяется по часовой стрелке, начиная со следующего игрока.
        targets = [...players.slice(index + 1), ...players.slice(0, index)];
        break;
      case 'leftEnemy': targets = [players[(index + 1) % players.length]]; break;
      case 'rightEnemy': targets = [players[(index + players.length - 1) % players.length]]; break;
      default: throw new Error(`Не поддерживается цель: ${target}`);
    }
    return { keyword, value, targets };
  });

  const chosenTarget = effects.some(effect => effect.target === 'chosenEnemy') ? enemy : undefined;
  context.log?.(
    `${source.name} разыгрывает «${card.name}»${chosenTarget ? ` против ${chosenTarget.name}` : ''}`,
  );

  source.playCard(card.instanceId);
  const basePower = card.power ?? 0;
  if (basePower > 0) {
    source.addPower(basePower);
    context.log?.(`${source.name}: мощь +${basePower} (итого ${source.powerThisTurn})`);
  }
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
      }
    }
  }
}