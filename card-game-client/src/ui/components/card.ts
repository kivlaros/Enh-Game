// Отображение карты в руке, на рынке и в стопках.

import type { Card, CardEffect } from '../../protocol/messages';
import { cardTypeLabel, effectLabel } from '../../protocol/cards';
import { SERVER_HTTP_URL } from '../../config';
import { el } from '../dom';

const TYPE_CLASS: Record<string, string> = {
  Sign: 'card--sign',
  Pshik: 'card--sign',
  Spell: 'card--spell',
  Creature: 'card--creature',
  Treasure: 'card--treasure',
  Wizard: 'card--wizard',
  Wand: 'card--wand',
  LimpWand: 'card--limp',
  WildMagic: 'card--wild',
  Legend: 'card--legend',
  Mayhem: 'card--mayhem',
  Location: 'card--location',
  Familiar: 'card--familiar',
};

export interface CardViewOptions {
  actionLabel?: string;
  actionDisabled?: boolean;
  actionTitle?: string;
  onAction?: () => void;
  selected?: boolean;
}

export function cardView(card: Card, options: CardViewOptions = {}): HTMLElement {
  const effectGroups: { label: string | null; effects: CardEffect[] }[] = [
    { label: null, effects: card.onPlayEffects ?? [] },
    { label: 'Атака', effects: card.attackEffects ?? [] },
    { label: 'Защита', effects: card.defenseEffects ?? [] },
  ];
  const effectRows = effectGroups.flatMap(group =>
    group.effects.map(effect =>
      el('li', {}, group.label ? el('b', { text: `${group.label}: ` }) : null, effectLabel(effect)),
    ),
  );
  const classes = ['card', TYPE_CLASS[card.type] ?? ''];
  if (options.selected) classes.push('card--selected');
  if (options.actionDisabled) classes.push('card--disabled');

  const meta = [
    el('span', { class: 'card__type', text: cardTypeLabel(card.type) }),
    typeof card.power === 'number' ? el('span', { class: 'card__power', text: `Мощь ${card.power}` }) : null,
    card.victoryPoints ? el('span', { class: 'card__vp', text: `ПО ${card.victoryPoints}` }) : null,
  ].filter((node): node is HTMLElement => node !== null);

  const action = options.actionLabel
    ? el(
        'button',
        {
          class: 'btn btn--small btn--primary card__action',
          type: 'button',
          disabled: options.actionDisabled,
          title: options.actionTitle,
          onclick: options.onAction,
        },
        options.actionLabel,
      )
    : null;

  return el(
    'article',
    { class: classes.filter(Boolean).join(' ') },
    card.image
      ? el('img', {
          class: 'card__image',
          src: card.image.startsWith('http') ? card.image : SERVER_HTTP_URL + card.image,
          alt: card.name,
          loading: 'lazy',
          style: 'display:block;width:100%;height:140px;object-fit:cover;border-radius:8px;margin-bottom:6px;',
        })
      : null,
    el(
      'header',
      { class: 'card__head' },
      el('h4', { class: 'card__name', text: card.name }),
      el('span', { class: 'card__cost', title: 'Стоимость', text: String(card.cost) }),
    ),
    el('div', { class: 'card__meta' }, ...meta),
    effectRows.length
      ? el('ul', { class: 'card__effects' }, ...effectRows)
      : el('p', { class: 'card__effects card__effects--empty', text: 'Без эффекта' }),
    action,
  );
}
