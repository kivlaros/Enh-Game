import type { Card } from '../types/types';
import type { Player } from './player';

// Сначала проверяем ВСЕ эффекты: ошибка цели не должна списать карту или дать мощь.
export function resolvePlay(source: Player, card: Card, players: Player[], targetId?: string) {
  const effects = card.onPlayEffects ?? card.effects ?? [];
  const enemy = players.find(p => p.id === targetId && p !== source);
  if (targetId !== undefined && !enemy) throw new Error('Неверная цель');
  const index = players.indexOf(source);
  const steps = effects.map(effect => {
    const { keyword, value, target = 'self' } = effect;
    if (effect.condition || effect.then || (effect.optional && card.id !== 'wild_magic') || value === undefined ||
        !['power', 'damage', 'draw', 'heal'].includes(keyword)) {
      throw new Error(`Эффект пока не поддерживается: ${keyword}`);
    }
    let targets: Player[];
    switch (target) {
      case 'self': targets = [source]; break;
      case 'chosenEnemy':
        if (!enemy) throw new Error('Выберите противника');
        targets = [enemy];
        break;
      case 'allEnemies': targets = players.filter(p => p !== source); break;
      case 'leftEnemy': targets = [players[(index + 1) % players.length]]; break;
      case 'rightEnemy': targets = [players[(index + players.length - 1) % players.length]]; break;
      default: throw new Error(`Не поддерживается цель: ${target}`);
    }
    return { keyword, value, targets };
  });

  source.playCard(card.instanceId);
  source.addPower(card.power ?? 0);
  for (const { keyword, value, targets } of steps) {
    for (const player of targets) {
      switch (keyword) {
        case 'power': player.addPower(value); break;
        case 'damage': player.takeDamage(value); break;
        case 'heal': player.heal(value); break;
        case 'draw': player.drawCards(value); break;
      }
    }
  }
}