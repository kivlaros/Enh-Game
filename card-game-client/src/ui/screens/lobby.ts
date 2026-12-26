// Лобби комнаты: игроки, готовность, старт хостом, выход.

import type { AppController } from '../../core/controller';
import type { AppState } from '../../core/store';
import { el } from '../dom';
import { playersList } from '../components/players-list';

export function lobbyScreen(state: AppState, controller: AppController): HTMLElement {
  const room = state.room;
  if (!room) {
    return el(
      'div',
      { class: 'screen screen--center' },
      el(
        'div',
        { class: 'panel panel--narrow' },
        el('p', { class: 'muted', text: 'Комната не выбрана.' }),
        el('button', { class: 'btn', type: 'button', onclick: () => controller.goHome() }, 'На главный экран'),
      ),
    );
  }

  const me = room.players.find(player => player.playerId === state.playerId);
  const isHost = room.hostId === state.playerId;
  const ready = me?.ready ?? false;
  const everyoneReady = room.players.length >= 2 && room.players.every(player => player.ready);
  const readyCount = room.players.filter(player => player.ready).length;

  const readyButton = el(
    'button',
    {
      class: ready ? 'btn' : 'btn btn--primary',
      type: 'button',
      disabled: !me,
      onclick: () => controller.setReady(!ready),
    },
    ready ? 'Снять готовность' : 'Я готов',
  );

  const startButton = isHost
    ? el(
        'button',
        {
          class: 'btn btn--primary',
          type: 'button',
          disabled: !everyoneReady,
          title: everyoneReady ? undefined : 'Нужно минимум 2 игрока и готовность всех участников',
          onclick: () => controller.startGame(),
        },
        'Начать игру',
      )
    : null;

  return el(
    'div',
    { class: 'screen' },
    el(
      'header',
      { class: 'panel lobby__head' },
      el(
        'div',
        {},
        el('h1', { class: 'title title--small', text: `Стол «${room.name}»` }),
        el(
          'p',
          { class: 'muted small' },
          'Код комнаты: ',
          el('code', { text: room.roomId }),
          ' ',
          el(
            'button',
            { class: 'btn btn--ghost btn--small', type: 'button', onclick: () => copyRoomCode(room.roomId, controller) },
            'Скопировать',
          ),
        ),
      ),
      isHost
        ? el('span', { class: 'badge badge--gold', text: 'вы — хост' })
        : el('span', { class: 'badge', text: 'ожидание хоста' }),
    ),
    el(
      'section',
      { class: 'panel' },
      el(
        'header',
        { class: 'panel__head' },
        el('h2', { class: 'panel__title', text: `Игроки (${room.players.length}/${room.maxPlayers})` }),
        el('span', { class: 'badge', text: `готовы: ${readyCount}/${room.players.length}` }),
      ),
      playersList(room, state.playerId),
      el('p', {
        class: 'muted small',
        text: 'Для старта нужны минимум 2 игрока и готовность всех участников. Старт доступен только хосту.',
      }),
    ),
    el(
      'div',
      { class: 'actions actions--wide' },
      readyButton,
      startButton,
      el(
        'button',
        { class: 'btn btn--ghost', type: 'button', onclick: () => controller.leaveRoom() },
        'Покинуть комнату',
      ),
    ),
  );
}

function copyRoomCode(code: string, controller: AppController): void {
  if (!navigator.clipboard) {
    controller.notify(`Код комнаты: ${code}`);
    return;
  }
  navigator.clipboard.writeText(code).then(
    () => controller.notify('Код комнаты скопирован'),
    () => controller.notify('Не удалось скопировать код', 'error'),
  );
}
