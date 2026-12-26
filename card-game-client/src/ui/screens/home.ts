// Главный экран: имя игрока, создание комнаты, вход по коду и наблюдение.

import type { AppController } from '../../core/controller';
import type { AppState } from '../../core/store';
import { el } from '../dom';

const MAX_PLAYERS_OPTIONS = [2, 3, 4];

export function homeScreen(state: AppState, controller: AppController): HTMLElement {
  const online = state.connection === 'open';
  const connecting = state.connection === 'connecting';

  const nameInput = el('input', {
    class: 'input',
    type: 'text',
    placeholder: 'Например, Лёха',
    maxlength: '24',
    autocomplete: 'nickname',
    value: controller.savedPlayerName,
    oninput: (event: Event) => controller.savePlayerName((event.target as HTMLInputElement).value),
  });

  // --- Создание комнаты ---
  const roomNameInput = el('input', {
    class: 'input',
    type: 'text',
    placeholder: 'Название стола (необязательно)',
    maxlength: '40',
  });
  const maxPlayersSelect = el(
    'select',
    { class: 'input' },
    ...MAX_PLAYERS_OPTIONS.map(count => el('option', { value: String(count) }, `${count} игрока`)),
  );
  maxPlayersSelect.value = '4';

  const createForm = el(
    'form',
    {
      class: 'panel stack',
      onsubmit: (event: Event) => {
        event.preventDefault();
        controller.createRoom({
          playerName: nameInput.value,
          roomName: roomNameInput.value,
          maxPlayers: Number(maxPlayersSelect.value),
        });
      },
    },
    el('h2', { class: 'panel__title', text: 'Создать комнату' }),
    el('label', { class: 'field' }, el('span', { class: 'field__label', text: 'Название стола' }), roomNameInput),
    el('label', { class: 'field' }, el('span', { class: 'field__label', text: 'Мест за столом' }), maxPlayersSelect),
    el(
      'button',
      { class: 'btn btn--primary', type: 'submit', disabled: !online },
      'Создать комнату',
    ),
  );

  // --- Вход по коду ---
  const joinRoomInput = el('input', {
    class: 'input',
    type: 'text',
    placeholder: 'Код комнаты (UUID)',
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const joinForm = el(
    'form',
    {
      class: 'panel stack',
      onsubmit: (event: Event) => {
        event.preventDefault();
        controller.joinRoom(nameInput.value, joinRoomInput.value);
      },
    },
    el('h2', { class: 'panel__title', text: 'Войти в комнату' }),
    el('label', { class: 'field' }, el('span', { class: 'field__label', text: 'Код комнаты' }), joinRoomInput),
    el('button', { class: 'btn btn--primary', type: 'submit', disabled: !online }, 'Войти'),
  );

  // --- Наблюдение ---
  const observeRoomInput = el('input', {
    class: 'input',
    type: 'text',
    placeholder: 'Код комнаты (UUID)',
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const observeForm = el(
    'form',
    {
      class: 'panel stack',
      onsubmit: (event: Event) => {
        event.preventDefault();
        controller.observeRoom(observeRoomInput.value);
      },
    },
    el('h2', { class: 'panel__title', text: 'Наблюдать' }),
    el('label', { class: 'field' }, el('span', { class: 'field__label', text: 'Код комнаты' }), observeRoomInput),
    el('button', { class: 'btn', type: 'submit', disabled: !online }, 'Наблюдать'),
  );

  const statusBadge = el('span', {
    class: `badge ${
      online ? 'badge--ok' : connecting ? 'badge--warn' : 'badge--danger'
    }`,
    text: online ? 'подключено' : connecting ? 'подключение…' : 'нет соединения',
  });

  const connectionButton = el(
    'button',
    {
      class: 'btn',
      type: 'button',
      onclick: () => (online ? controller.disconnect() : controller.connect(state.serverUrl)),
    },
    online ? 'Отключиться' : 'Переподключиться',
  );

  const offlineNote =
    !online && !connecting
      ? el(
          'p',
          { class: 'warning-text' },
          `Нет соединения с сервером${
            state.connectionDetail ? `: ${state.connectionDetail}` : ''
          }. Запустите сервер (cd card-game && bun run dev) и нажмите «Переподключиться».`,
        )
      : null;

  return el(
    'div',
    { class: 'screen' },
    el(
      'header',
      { class: 'panel home__head' },
      el(
        'div',
        { class: 'home__title' },
        el('h1', { class: 'title', text: 'Шальные палочки' }),
        el(
          'p',
          { class: 'muted small' },
          'Сервер: ',
          el('code', { text: state.serverUrl }),
          ' ',
          statusBadge,
        ),
      ),
      el(
        'div',
        { class: 'actions' },
        connectionButton,
        el(
          'button',
          {
            class: 'btn btn--ghost',
            type: 'button',
            onclick: () => controller.showConnectionScreen(),
          },
          'Сменить адрес',
        ),
      ),
    ),
    el(
      'section',
      { class: 'panel stack' },
      el('h2', { class: 'panel__title', text: 'Ваше имя' }),
      el('label', { class: 'field' }, el('span', { class: 'field__label', text: 'Имя игрока' }), nameInput),
      offlineNote,
    ),
    el('div', { class: 'home__grid' }, createForm, joinForm, observeForm),
  );
}
