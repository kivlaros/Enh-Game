// Экран подключения к WebSocket-серверу.

import type { AppController } from '../../core/controller';
import type { AppState } from '../../core/store';
import { el } from '../dom';

export function connectionScreen(state: AppState, controller: AppController): HTMLElement {
  const connecting = state.connection === 'connecting';

  const urlInput = el('input', {
    class: 'input',
    type: 'text',
    value: state.serverUrl,
    placeholder: 'ws://localhost:3000/game',
    spellcheck: 'false',
    autocomplete: 'off',
  });

  const submit = el(
    'button',
    { class: 'btn btn--primary', type: 'submit', disabled: connecting },
    connecting ? 'Подключение…' : 'Подключиться',
  );

  const form = el(
    'form',
    {
      class: 'stack',
      onsubmit: (event: Event) => {
        event.preventDefault();
        controller.connect(urlInput.value);
      },
    },
    el('label', { class: 'field' }, el('span', { class: 'field__label', text: 'Адрес WebSocket' }), urlInput),
    submit,
    state.connection === 'closed'
      ? el('p', { class: 'error-text', text: state.connectionDetail ?? 'Не удалось подключиться' })
      : null,
  );

  return el(
    'div',
    { class: 'screen screen--center' },
    el(
      'div',
      { class: 'panel panel--narrow' },
      el('h1', { class: 'title', text: 'Шальные палочки' }),
      el('p', {
        class: 'muted',
        text: 'Клиент карточной игры. Подключитесь к серверу, чтобы создать комнату, войти по коду или наблюдать за партией.',
      }),
      form,
      el('p', {
        class: 'muted small',
        text: 'Сервер запускается отдельно: cd card-game && bun run dev',
      }),
    ),
  );
}
