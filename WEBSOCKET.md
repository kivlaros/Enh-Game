# WEBSOCKET.md — контракт сервера и задание для нового веб-клиента

Документ самодостаточен: по нему можно написать клиент с нуля, не читая серверный код. Примеры проверены интеграционным тестом `tests/websocket.test.ts`.

## 1. Что уже есть на сервере

Сервер на Bun + Elysia, один WebSocket-маршрут: `ws://localhost:3000/game`. Сервер не отдаёт HTML, клиент запускается отдельно. Состояние хранится в памяти: перезапуск сервера сбрасывает комнаты.

Уже работают:

- создание комнаты, вход по `roomId`, готовность, старт хостом;
- режим наблюдателя за конкретной комнатой;
- выход из комнаты, смена хоста при уходе хоста;
- раздача 5 карт на руку, розыгрыш карты, покупка с рынка и «Шальной магии»;
- завершение хода: сброс руки и сыгранных карт, добор 5, передача хода;
- просмотр верхних карт своей колоды (`look`): игрок выбирает, взять карту, уничтожить её, вернуть наверх или оставить как есть;
- смерть и возрождение: при 0 жизней игрок получает случайный жетон дохлого колдуна и возвращается с 20 жизнями; пул — 4 × игроков, при опустении партия переходит в `ended`.

Защита от атак работает: карта с блоком «Атака» после розыгрыша ждёт решений целей, каждая цель может сбросить карту защиты с руки (`DEFEND`) или отказаться (`DECLINE_DEFEND`). Защита отменяет только атаку — мощь и остальной текст карты уже применены. Даже если карт защиты на руке нет, цель обязана ответить (`DECLINE_DEFEND`), чтобы атака разрешилась.

Ещё **не** работают: легенды и групповые атаки, индивидуальные эффекты жетонов дохлых колдунов, главный приз, подсчёт очков и победа, переподключение к идущей партии. Выход любого игрока прерывает партию: оставшиеся возвращаются в лобби.

## 2. Формат сообщений

Один кадр — один JSON-объект. Клиент отправляет `ws.send(JSON.stringify(command))`, сервер отвечает такими же JSON-строками.

- Команда — объект с полем `type`, регистр важен.
- Не оборачивай команду в `{ playerId, action }`: отправитель определяется по соединению.
- `playerId` выдаёт сервер в `roomCreated` или `joined`; его нужно запомнить.
- Любая ошибка приходит только отправителю: `{"type":"error","message":"текст"}`. При ошибке состояние игры не меняется (невалидный розыгрыш не списывает карту, нехватка мощи не покупает карту), поэтому покажи сообщение и оставь поле как есть.
- Неизвестный `type` или неверные поля тоже дают `error`.

## 3. Команды лобби

| Команда (пример) | Что происходит и что придёт |
|---|---|
| `{"type":"create","roomName":"Стол 1","playerName":"Лёха","maxPlayers":4}` | Создаёт комнату. Автору: `roomCreated` с `room` и `playerId`. `roomName` можно опустить, `maxPlayers` по умолчанию 4, минимум 2, `playerName` обязателен. |
| `{"type":"join","roomId":"ID","playerName":"Ира"}` | Вход в комнату до старта и при свободном месте. Новому игроку: `joined` с `room` и `playerId`, затем **всем** `playerJoined`. |
| `{"type":"ready","ready":false}` | Только до старта. Меняет флаг игрока, всем `playerReady`. При входе игрок уже готов (`ready: true`), для старта нужны все `true`. |
| `{"type":"start"}` | Только хост. Нужно минимум 2 игрока и все готовы. Всем `gameStarted` с `gameState`, затем каждому `gamestate` с его персональным состоянием. |
| `{"type":"obs","roomId":"ID"}` | Наблюдатель: получит `{"type":"message","st":"OK","room":...}`, а если игра идёт, ещё и `gamestate`. Играть наблюдатель не может. |
| `{"type":"leave"}` | Выход. Автору `left`. Остальным в комнате: `playerLeft`, а если игроков не осталось — `roomClosed`. Закрытие сокета равносильно выходу без `left`. |

Из одной комнаты нельзя создать/войти в другую, пока не вышел (`Сначала выйдите из комнаты`).

### Объект Room

```json
{
  "roomId": "UUID", "name": "Стол 1", "hostId": "UUID",
  "maxPlayers": 4, "status": "waiting",
  "players": [{ "playerId": "UUID", "name": "Лёха", "ready": true }]
}
```

`status`: `waiting` (лобби) | `playing` (идёт партия) | `finished` (сейчас не используется). События `playerJoined`, `playerReady`, `playerLeft`, `roomClosed` содержат `{ type, room, players }` (`players` дублирует `room.players`). После `playerLeft` и `roomClosed` проверь `room.hostId`: хост мог смениться. На `playerLeft` игровое поле нужно сбросить и вернуться в лобби.

## 4. Игровые команды

Доступны только игроку, чей `playerId === gamestate.turnOrder[gamestate.currentTurnIndex]`, в фазе `playerTurn`. Иначе — `error`. Исключения: `DEFEND`/`DECLINE_DEFEND` доступны целям атаки в фазе `awaitingDefense`, `RESOLVE_LOOK` — владельцу просмотра в фазе `awaitingLook`.

| Команда | Результат |
|---|---|
| `{"type":"PLAY_CARD","payload":{"cardInstanceId":"UUID"}}` | Разыграть карту из своей руки (для карт, не требующих выбора цели). |
| `{"type":"PLAY_CARD","payload":{"cardInstanceId":"UUID","targetPlayerId":"ID_ВРАГА"}}` | Для карт с целью `chosenEnemy` (например, «Палочка»). `targetPlayerId` — `id` противника из `gamestate.players`. |
| `{"type":"BUY_CARD","payload":{"zone":"market","cardIndex":0}}` | Купить карту рынка. Индекс с нуля, обязателен. Нужна мощь не меньше `cost`. Карта уходит в сброс покупателя; рынок не пополняется до начала следующего хода. |
| `{"type":"BUY_CARD","payload":{"zone":"wildMagic"}}` | Купить верхнюю карту «Шальной магии» (`wildMagicDeck[0]`). Индекс не принимается. |
| `{"type":"END_TURN"}` | Рука и сыгранные карты идут в сброс, мощь обнуляется, игрок берёт 5 карт, ход переходит следующему. |
| `{"type":"DEFEND","payload":{"cardInstanceId":"UUID"}}` | Защититься от текущей атаки: только цель атаки в фазе `awaitingDefense`. Карта должна быть в руке и иметь блок «Защита»; она уходит в сброс, её защитные эффекты выполняются, атака по защитившемуся не применяется. |
| `{"type":"DECLINE_DEFEND"}` | Отказаться от защиты: атака применяется к вам в полном объёме. |
| `{"type":"RESOLVE_LOOK","payload":{"action":"take"}}` | Решение по верхним картам своей колоды в фазе `awaitingLook`. `action`: `take` (взять верхнюю карту на руку), `destroy` (уничтожить), `return` (оставить на верху) или `skip` (ничего не делать). Для `destroy` при просмотре нескольких карт обязателен `cardInstanceId` карты из `pendingLook.cards`. |

Вялые палочки не покупаются: они лежат в отдельной стопке `limpWandDeck` (16 карт) и выдаются только эффектами `giveLimpWand`. Попытка купить карту типа `LimpWand` или отправить `zone: "limpWand"` вернёт `error`.

После успешной игровой команды **всем** в комнате (включая наблюдателей) приходит свежий `gamestate`. Других подтверждений на игровые команды нет: только `gamestate` или `error`.

Как выбрать цель на клиенте: возьми `[...(card.onPlayEffects ?? []), ...(card.attackEffects ?? [])]`. Если у любого эффекта `target === "chosenEnemy"`, перед отправкой `PLAY_CARD` нужно выбрать противника. Если передать корректный `targetPlayerId` карте без такой цели, это не ошибка, но для не-`chosenEnemy` карт лучше его не передавать.

Не реализованы и вернут `error`: `USE_PROPERTY`, покупка `legend`.

Атака: если у разыгранной карты есть блок «Атака» с целями-врагами, сервер переходит в `awaitingDefense` и присылает `pendingDefense`. Каждая цель отвечает `DEFEND` или `DECLINE_DEFEND` (даже если карт защиты на руке нет); когда ответили все, атака применяется по часовой стрелке к незащитившимся, и ход продолжается.

Просмотр колоды: карта с эффектом `look` переводит игру в `awaitingLook` и присылает `pendingLook`. Только владелец видит `pendingLook.cards`; остальные получают тот же объект с пустым `cards`. Владелец отвечает `RESOLVE_LOOK`, после чего ход продолжается. Если в колоде и сбросе нет карт, просмотр сразу закрывается.

## 5. gamestate: что видит клиент

`gamestate` — персональный снимок. Внутренние колоды и чужие руки не отправляются.

```json
{
  "gameId": "UUID", "turnOrder": ["UUID_A","UUID_B"], "currentTurnIndex": 0,
  "phase": "playerTurn", "log": ["Игра началась: ...", "Первым ходит ..."],
  "mainDeckCount": 55, "legendStackCount": 0,
  "market": [Card, Card, Card, Card, Card],
  "wildMagicDeck": [Card, ...], "limpWandDeck": [Card, ...],
  "mayhemDiscard": [], "destroyedCards": [], "deadTokensPool": [DeadToken, ...],
  "players": [PlayerView, PlayerView]
}
```

Каждый `PlayerView`:

```json
{
  "id": "UUID", "name": "Лёха", "health": 19, "maxHealth": 25,
  "powerThisTurn": 1, "handCount": 4, "drawDeckCount": 5,
  "hand": [Card, ...], "discardPile": [Card], "playArea": [Card],
  "permanentArea": [], "deadTokens": [], "defenseUsed": false
}
```

- `hand` заполнена **только у тебя**, другим всегда `[]`. Своя рука — `players.find(p => p.id === myPlayerId).hand`.
- `drawDeck` не отправляется никогда, вместо него `drawDeckCount`. `mainDeck` и `legendStack` заменены на `mainDeckCount` и `legendStackCount`.
- Карты рынка, `wildMagicDeck`, `limpWandDeck`, `playArea`, `discardPile` видны полностью.
- `limpWandDeck` — отдельная стопка вялых палочек (16 карт). Они не входят в `mainDeck`, не попадают на `market` и не покупаются; пополняются только эффектами `giveLimpWand`.
- `turnOrder[0]` — первый игрок. Порядок хода сохраняется до конца партии.
- Поля со значением `undefined` в JSON отсутствуют: `grandPrizeHolderId`, `rlyehControllerId`, `pendingDefense`, `pendingLook`, `familiar`, `propertyToken`, `ownerId`. Читай их через `field ?? null`.
- `deadTokens` — жетоны, уже полученные игроком; `deadTokensPool` — оставшиеся в пуле. При 0 жизней сервер сразу выдаёт случайный жетон, сбрасывает жизни до 20 и добавляет запись в `log`. Если пул пуст, `phase` становится `ended`.
- `log` — журнал событий: розыгрыши, покупки, изменение мощи, урон, лечение, добор, смерть, защита и смена хода. Сервер хранит последние 200 записей.
- `pendingDefense` появляется в фазе `awaitingDefense`: `{ requestId, attackerId, cardId, cardName, chosenTargetId?, targetIds, awaitingIds, defendedIds, attackEffects }`. `awaitingIds` — кто ещё не решил, `defendedIds` — кто уже защитился. Когда атаки нет, поля нет.
- `pendingLook` появляется в фазе `awaitingLook`: `{ requestId, playerId, cardId, cardName, cards, options }`. `cards` заполнены только для владельца (`playerId === myPlayerId`), остальным приходит пустой массив. `options` — допустимые ответы `RESOLVE_LOOK`: `take`, `destroy`, `return`, `skip`.
- `destroyedCards` — открытая стопка уничтоженных карт (кроме беспределов, для них `mayhemDiscard`).
- `market` может содержать меньше 5 карт в течение хода. Сервер пополняет её до 5 в начале следующего хода — это первый шаг «Порядка хода» по правилам.

Объект `Card` (одинаковый в руке, на рынке и в сбросе):

```json
{
  "id": "wand", "name": "Палочка", "type": "Wand", "cost": 0,
  "power": 1, "victoryPoints": 0, "isPermanent": false,
  "onPlayEffects": [],
  "attackEffects": [{"keyword":"damage","value":1,"target":"chosenEnemy"}],
  "instanceId": "UUID", "ownerId": "UUID"
}
```

`instanceId` — конкретная копия карты, нужен для `PLAY_CARD`. `id` — шаблон («знак», «палочка» и т.п.). У карт есть `onPlayEffects` (текст вне меток), `attackEffects` (под «Атака:»), `defenseEffects` (под «Защита:») и `groupAttackEffects` (под «Групповая атака:»). Сейчас поддерживаются `power`, `damage`, `heal`, `draw`, `giveLimpWand`, `look` с целями `self`, `chosenEnemy`, `allEnemies`, `leftEnemy`, `rightEnemy`, `strongestEnemy`, `weakestEnemy`; в защите дополнительно `discardSelf` (сброс карты как стоимость) и цель `attacker`. Для `look` в `value` указано число верхних карт, а в `options` — доступные решения: `take`, `destroy`, `return`, `skip`. `onPlayEffects` применяются сразу, `attackEffects` — после решений о защите, `defenseEffects` — при `DEFEND`. Карта с неподдержанным эффектом (включая `condition`/`then`/`optional`) при попытке розыгрыша даст `error` и останется в руке.

## 6. Сценарий партии

1. Главный экран: подключиться к `ws://localhost:3000/game`, ввести имя игрока.
2. Создать комнату (`create`) или войти по `roomId` (`join`). Наблюдение (`obs`) — отдельный вход по `roomId`.
3. Лобби: показать `room.name`, игроков и их `ready`; отметить `hostId === myPlayerId`. Переключать готовность (`ready`), хост жмёт «Начать» (`start`).
4. Старт: обработай `gameStarted` (состояние внутри `gameState`) и следующий `gamestate`; дальше обновляйся только по `gamestate`.
5. Партия: ход определяй по `gamestate`, рисуй свою руку, здоровье, мощь, рынок и противников. Розыгрыш и покупка описаны в разделе 4. «Закончить ход» — `END_TURN`.
6. Выход: `leave` и размонтировать игру.

Закрытие сокета = выход. Переподключение к идущей партии не поддерживается: после обрыва вернись на главный экран.

## 7. Задание для DeepSeek

Напиши веб-клиент с нуля: **Vite + TypeScript + обычный CSS** (без React и других фреймворков). Структуру каталогов выбери сам, но раздели:

- транспорт WebSocket (подключение, `send`, очередь сообщений, обработка `onclose`);
- состояние приложения (экран, `room`, `gamestate`, `playerId`, тосты ошибок);
- рендер экранов: подключение, главный экран, лобби, игра, наблюдение.

Поведение:

- отправляй только команды из документа, лишние поля не добавляй;
- после любой команды отрисовку меняет только ответ сервера;
- `error` показывай уведомлением, состояние не меняй;
- на `playerJoined`/`playerReady`/`playerLeft`/`roomClosed` обновляй лобби, на `playerLeft`/`roomClosed` убирай игровое поле;
- отключай кнопки, когда команда недоступна (не твой ход, не хост, не хватает мощи);
- для `chosenEnemy` покажи выбор противника;
- не показывай чужие руки, `mainDeck`, `legendStack`: сервер их не отправляет.

Проверь в двух вкладках браузера весь путь: `create` → `join` → `start` → `PLAY_CARD` (с целью и без) → `BUY_CARD` → `END_TURN` → смена хода → `leave` → `playerLeft`.

## 8. Минимальный транспорт для проверки

```js
const ws = new WebSocket('ws://localhost:3000/game');
const send = command => ws.send(JSON.stringify(command));
ws.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  console.log(message.type, message);
};
```

Полезные команды по порядку: `{"type":"create","playerName":"А"}`, затем во второй вкладке `{"type":"join","roomId":"ID","playerName":"Б"}`, в первой — `{"type":"start"}`. После `gamestate`:

```js
const me = state.players.find(p => p.id === myPlayerId);
const card = me.hand.find(c => c.instanceId); // любая карта
send({ type: 'PLAY_CARD', payload: { cardInstanceId: card.instanceId } });
```

Если сервер ответит `Выберите противника`, повтори с `targetPlayerId: state.players.find(p => p.id !== myPlayerId).id`.
