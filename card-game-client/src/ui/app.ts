// Корневой рендер: выбирает экран по состоянию и обновляет слой тостов.

import type { AppController } from '../core/controller';
import type { AppState, Store } from '../core/store';
import { renderToasts } from './toasts';
import { connectionScreen } from './screens/connection';
import { homeScreen } from './screens/home';
import { lobbyScreen } from './screens/lobby';
import { gameScreen } from './screens/game';
import { spectatorScreen } from './screens/spectator';

export function mountApp(root: HTMLElement, store: Store, controller: AppController): void {
  const toastLayer = document.getElementById('toasts');
  let lastRev = -1;

  const render = (): void => {
    const state = store.get();

    // Тосты обновляются всегда, но экран пересобираем только при росте rev:
    // это сохраняет значения полей ввода и фокус при показе ошибки.
    if (toastLayer) renderToasts(toastLayer, state.toasts, id => controller.dismissToast(id));
    if (state.rev === lastRev) return;
    lastRev = state.rev;

    root.replaceChildren(renderScreen(state, controller));
  };

  store.subscribe(render);
  render();
}

function renderScreen(state: AppState, controller: AppController): HTMLElement {
  switch (state.screen) {
    case 'connection':
      return connectionScreen(state, controller);
    case 'home':
      return homeScreen(state, controller);
    case 'lobby':
      return lobbyScreen(state, controller);
    case 'game':
      return gameScreen(state, controller);
    case 'spectator':
      return spectatorScreen(state, controller);
  }
}
