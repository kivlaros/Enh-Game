// Экран наблюдателя: до старта — состав комнаты, после старта — поле без действий.

import type { AppController } from '../../core/controller';
import type { AppState } from '../../core/store';
import { el } from '../dom';
import { playersList } from '../components/players-list';
import { renderBoard } from './game';

export function spectatorScreen(state: AppState, controller: AppController): HTMLElement {
  if (state.gamestate) {
    return renderBoard(state, controller, { spectator: true });
  }

  const room = state.room;
  if (!room) {
    return el(
      'div',
      { class: 'screen screen--center' },
      el(
        'div',
        { class: 'panel panel--narrow' },
        el('p', { class: 'muted', text: 'Наблюдение не выбрано.' }),
        el('button', { class: 'btn', type: 'button', onclick: () => controller.goHome() }, 'На главный экран'),
      ),
    );
  }

  return el(
    'div',
    { class: 'screen' },
    el(
      'header',
      { class: 'panel lobby__head' },
      el(
        'div',
        {},
        el('h1', { class: 'title title--small', text: `Наблюдение: «${room.name}»` }),
        el('p', { class: 'muted small' }, 'Код комнаты: ', el('code', { text: room.roomId })),
      ),
      el('span', { class: 'badge badge--accent', text: 'наблюдатель' }),
    ),
    el(
      'section',
      { class: 'panel' },
      el('h2', {
        class: 'panel__title',
        text: `Игроки (${room.players.length}/${room.maxPlayers})`,
      }),
      playersList(room, null),
      el('p', {
        class: 'muted small',
        text: 'Партия ещё не началась. Игровое поле появится автоматически после старта.',
      }),
    ),
    el(
      'div',
      { class: 'actions' },
      el(
        'button',
        { class: 'btn btn--ghost', type: 'button', onclick: () => controller.leaveRoom() },
        'Покинуть просмотр',
      ),
    ),
  );
}
