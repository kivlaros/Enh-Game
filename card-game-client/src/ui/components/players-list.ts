// Список игроков лобби: имя, готовность, хост, отметка «вы».

import type { Room } from '../../protocol/messages';
import { el } from '../dom';

export function playersList(room: Room, viewerId: string | null): HTMLElement {
  return el(
    'ul',
    { class: 'players' },
    ...room.players.map(player => {
      const badges: HTMLElement[] = [
        player.ready
          ? el('span', { class: 'badge badge--ok', text: 'готов' })
          : el('span', { class: 'badge', text: 'не готов' }),
      ];
      if (player.playerId === room.hostId) {
        badges.push(el('span', { class: 'badge badge--gold', text: 'хост' }));
      }
      if (viewerId && player.playerId === viewerId) {
        badges.push(el('span', { class: 'badge badge--accent', text: 'вы' }));
      }
      return el(
        'li',
        { class: 'players__item' },
        el('span', { class: 'players__name', text: player.name }),
        el('span', { class: 'players__badges' }, ...badges),
      );
    }),
  );
}
