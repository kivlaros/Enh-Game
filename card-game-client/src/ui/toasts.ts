// Слой уведомлений. Живёт отдельно от экранов, поэтому не сбрасывает формы.

import type { Toast } from '../core/store';
import { el } from './dom';

export function renderToasts(
  container: HTMLElement,
  toasts: Toast[],
  onDismiss: (id: number) => void,
): void {
  container.replaceChildren(
    ...toasts.map(toast =>
      el(
        'div',
        { class: `toast toast--${toast.kind}`, role: 'status' },
        el('span', { class: 'toast__text', text: toast.message }),
        el(
          'button',
          {
            class: 'toast__close',
            type: 'button',
            'aria-label': 'Закрыть',
            onclick: () => onDismiss(toast.id),
          },
          '×',
        ),
      ),
    ),
  );
}
