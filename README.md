# Card Game Monorepo

Один репозиторий для сервера и клиента карточной игры.

## Структура

- `card-game/` — сервер на Bun + Elysia, WebSocket `ws://localhost:3000/game`.
- `card-game-client/` — клиент на Vite + TypeScript, `http://localhost:5173`.
- `rules.md` — правила игры.
- `WEBSOCKET.md` — контракт WebSocket.
- `ROADMAP.md` — дорожная карта.

## Запуск на Windows

1. `card-game/start-server.bat`
2. `card-game-client/start-client.bat`

Сервер должен быть запущен до клиента.

Для проверки атаки, защиты и просмотра колоды: `card-game/start-server-test.bat` (алиас — `start-server-test-hands.bat`). Каждому в стартовую руку попадут «Палочка» (`wand`), «Чегой-то» (`chetoy_to`), «Крысы-скеитеры с Марса» (`krysy_skeytery_s_marsa`), «Уторилла» (`utorilla`), «Нечестивый Грааль» (`nechestivyy_graal`), «Волшебник» (`wizard_979024`), «Кислотный Дракон» (`acid_dragon`) и «Угорелый Оруженосец» (`utorelyy_orzhenosts`). Вручную: `$env:TEST_HANDS="1"; bun run dev` в `card-game`.

## Проверки

```bash
cd card-game && bun test
cd card-game-client && npm run build
```
