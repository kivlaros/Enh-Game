import './styles.css';
import { AppController } from './core/controller';
import { GameSocket } from './core/socket';
import { initialState, Store } from './core/store';
import { mountApp } from './ui/app';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Не найден корневой элемент #app');

const store = new Store(initialState());
const socket = new GameSocket();
const controller = new AppController(store, socket);

socket.onMessage = message => controller.onServerMessage(message);
socket.onStatus = (status, detail) => controller.onStatus(status, detail);
socket.onInvalidMessage = raw => controller.onInvalidMessage(raw);

mountApp(root, store, controller);

// Отладочный доступ из консоли браузера.
(window as unknown as { __cardGame?: unknown }).__cardGame = { store, controller };
