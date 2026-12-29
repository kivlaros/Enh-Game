// ==================== Базовые перечисления ====================

// Типы карт (из правил)
export type CardType =
  | "Sign" // Знак
  | "Spell" // Заклинание
  | "Creature" // Тварь
  | "Treasure" // Сокровище
  | "Wizard" // Волшебник
  | "Mayhem" // Беспредел
  | "Legend" // Легенда
  | "Location" // Место
  | "Familiar" // Фамильяр
  | "Wand" // Палочка (стартовая)
  | "Pshik" // Пшик
  | "LimpWand" // Вялая палочка
  | "WildMagic"; // Шальная магия

// Ключевые слова эффектов (добавлены новые)
export type EffectKeyword =
  | "power"
  | "damage"
  | "draw"
  | "heal"
  | "discard"
  | "destroy"
  | "look"
  | "mayhem"
  | "groupAttack"
  // новые:
  | "retrieveFromDiscard"      // взять карту из сброса
  | "damagePerLegend"          // урон за каждую легенду в сбросе
  | "damagePerLimpWand"        // урон за каждую вялую палочку
  | "giveCardFromHandOrDiscard" // отдать карту врагу
  | "revealHandAndDamage"      // раскрыть руку и нанести урон
  | "lookAndChoose"            // посмотреть верхнюю карту и выбрать
  | "discardOpponentCard"      // враг сбрасывает карту
  | "discardAllHand"           // сбросить всю руку
  | "drawCards"                // взять карты (уже есть draw, но оставим для ясности)
  | "ifFirstCard"              // условие "первая карта в ходу"
  | "moveCardToOpponentDiscard" // положить карту в сброс атакующего
  | "discardSelf"               // сбросить эту карту (для защиты)
  | "giveLimpWand"              // дать врагу карту "Вялая палочка"
  | "lookAndHealByCost"         // раскрыть карту и накрутить жизни по её стоимости
  | "destroyFromHandOrDiscard"   // уничтожить карту из руки или сброса
  | "putNextPurchasedOnTop"      // следующую купленную карту положить наверх колоды
  | "destroyFromDiscard"         // уничтожить карту из своего сброса
  | "retrieveSpellFromDiscard"   // взять заклинание из своего сброса
  | "powerPerDeadToken"          // мощь, уменьшаемая на число жетонов дохлых колдунов
  | "revealTopAndDiscard"        // раскрыть верхнюю карту врага и опционально сбросить
  | "damageWeakerEnemies";       // урон врагам с меньшим здоровьем

// Типы целей (добавлен "attacker")
export type TargetType =
  | "self"
  | "leftEnemy"
  | "rightEnemy"
  | "allEnemies"
  | "chosenEnemy"
  | "strongestEnemy"
  | "weakestEnemy"
  | "allPlayers"
  | "mayhemOrder"
  | "attacker"; // для защитных эффектов

/** Что можно сделать с картами, которые игрок посмотрел на верху колоды. */
export type LookOption =
  | "take" // взять карту на руку
  | "destroy" // уничтожить карту
  | "return" // вернуть/оставить на верху колоды
  | "skip"; // ничего не делать (для «можешь»)

// ==================== Эффекты карт ====================

export interface CardEffect {
  keyword: EffectKeyword;
  value?: number; // величина эффекта (урон, мощность и т.п.)
  target?: TargetType; // цель (по умолчанию 'self')
  optional?: boolean; // для карт с выбором (например, Шальная магия)
  condition?: string; // условие (упрощённо, позже расширим)
  then?: CardEffect[]; // вложенные эффекты
  cardId?: string;
  /** Для look: какие решения доступны после просмотра верхних карт. */
  options?: LookOption[];
}

// ==================== Карты (шаблон и экземпляр) ====================

// Шаблон карты (статичные данные)
export interface CardTemplate {
  id: string;
  name: string;
  type: CardType;
  cost: number;
  power?: number; // базовая мощь (для простых карт, но лучше использовать эффекты)
  victoryPoints?: number;
  // Эффекты по фазам карты (единый стандарт):
  onPlayEffects?: CardEffect[];      // при розыгрыше (текст вне меток)
  attackEffects?: CardEffect[];      // под «Атака:»
  defenseEffects?: CardEffect[];     // под «Защита:»
  groupAttackEffects?: CardEffect[]; // под «Групповая атака:» (легенды)
  isPermanent: boolean;
  familiarOf?: string;
  /** Путь к изображению карты, раздаётся сервером как /static/<файл>. */
  image?: string;
  /** Распознанный с карты текст (черновик для структурирования эффектов). */
  description?: string;
  // defenseEffect убран, используем defenseEffects
}

// Экземпляр карты в игре (копия шаблона с уникальным id)
export interface Card extends CardTemplate {
  instanceId: string; // уникальный ID конкретной карты (UUID)
  ownerId?: string; // ID игрока-владельца (для отслеживания)
}

// ==================== Игрок ====================

export interface Player {
  id: string; // уникальный ID игрока (сессия)
  name: string; // имя (можно задать при создании)

  // Игровые зоны
  drawDeck?: Card[]; // личная колода (перемешана)
  hand?: Card[]; // карты на руке
  discardPile?: Card[]; // личный сброс
  permanentArea?: Card[]; // карты с Постоянкой, лежащие на столе
  playArea?: Card[]; // карты сыгранные лежащие на столе

  // Состояние
  health: number; // текущие жизни (макс 25)
  maxHealth: number; // максимум жизней (обычно 25)
  powerThisTurn: number; // накопленная мощь в текущем ходу

  // Специальные зоны и жетоны
  familiar?: Card; // фамильяр (ещё не куплен, лежит под планшетом)
  propertyToken?: WizardProperty; // жетон колдунского свойства (пока any)
  deadTokens?: DeadToken[]; // полученные жетоны дохлых колдунов

  // Временные флаги для защиты
  defenseUsed?: boolean; // использовал ли защиту в текущей атаке
}

// Пока заглушки для жетонов
export interface WizardProperty {
  id: string;
  // будет дополнено позже
}

export interface DeadToken {
  id: string;
  name: string;
  effect?: CardEffect[]; // эффект жетона (может быть постоянным)
  isPermanent: boolean;
  victoryPointsPenalty: number; // сколько ПО отнимает в конце
  reviveHealth?: number; // с каким запасом жизней воскресает игрок (по умолчанию 20)
}

// ==================== Состояние игры (GameState) ====================

/** Ожидание решений о защите от текущей атаки. */
export interface PendingDefense {
  requestId: string; // уникальный ID запроса
  attackerId: string; // кто атакует
  cardId: string; // шаблон карты атаки
  cardName: string; // имя карты атаки (для лога и клиента)
  chosenTargetId?: string; // выбранная цель для chosenEnemy
  targetIds: string[]; // все цели атаки
  awaitingIds: string[]; // кто ещё не решил, защищаться ли
  defendedIds: string[]; // кто уже защитился
  attackEffects: CardEffect[]; // эффекты «Атака» против врагов
}

/** Ожидание решения по верхним картам своей колоды (эффект look). */
export interface PendingLook {
  requestId: string; // уникальный ID запроса
  playerId: string; // кто смотрит карты и принимает решение
  cardId: string; // шаблон карты, вызвавшей просмотр
  cardName: string; // имя карты (для лога и клиента)
  cards: Card[]; // просмотренные верхние карты (видны только владельцу)
  options: LookOption[]; // какие решения разрешены описанием карты
}

// Фазы игры
export type GamePhase =
  | "waiting" // ожидание игроков (до старта)
  | "playerTurn" // ход игрока
  | "awaitingDefense" // ожидание защиты от атаки
  | "awaitingLook" // ожидание выбора по верхним картам колоды
  | "resolvingMayhem" // разрешение беспредела
  | "resolvingLegend" // разрешение групповой атаки легенды
  | "ended"; // игра завершена

export interface GameState {
  gameId: string; // ID игры (комнаты)
  players: Player[]; // все игроки в этой игре
  turnOrder: string[]; // порядок ходов (ID игроков)
  currentTurnIndex: number; // индекс текущего игрока в turnOrder
  phase: GamePhase; // текущая фаза

  // Общие зоны
  mainDeck: Card[]; // основная колода (перемешана)
  market: Card[]; // барахолка (всегда 5 карт)
  legendStack: Card[]; // стопка легенд (последний элемент - верхушка)
  wildMagicDeck: Card[]; // стопка шальной магии
  limpWandDeck: Card[]; // стопка вялых палочек
  mayhemDiscard: Card[]; // стопка уничтоженных беспределов
  destroyedCards: Card[]; // стопка уничтоженных карт (кроме беспределов)
  deadTokensPool: DeadToken[]; // пул жетонов дохлых колдунов

  // Глобальные объекты
  grandPrizeHolderId?: string; // ID игрока, у которого Главный приз
  rlyehControllerId?: string; // ID игрока, контролирующего Р'льех (если есть)

  // Для обработки защиты
  pendingDefense?: PendingDefense;
  // Для обработки просмотра верхних карт колоды
  pendingLook?: PendingLook;

  // Лог событий (для отображения)
  log: string[];
}

// ==================== Комнаты (управление играми) ====================

export type RoomStatus = "waiting" | "playing" | "finished";

export interface Room {
  roomId: string; // уникальный ID комнаты
  name: string; // название комнаты (может генерироваться)
  hostId: string; // ID создателя комнаты
  players: {
    playerId: string;
    name: string;
    ready: boolean; // готов ли начать
  }[];
  maxPlayers: number; // максимум игроков (обычно 2-4)
  status: RoomStatus;
}

// ==================== Действия (клиент -> сервер) ====================

// Только проверенные игровые действия, без команд лобби.
export type ClientAction =
  | {
      type: "PLAY_CARD";
      payload: { cardInstanceId: string; targetPlayerId?: string };
    }
  | {
      type: "BUY_CARD";
      payload: { zone: "market" | "wildMagic"; cardIndex?: number };
    }
  | { type: "END_TURN" }
  | { type: "DEFEND"; payload: { cardInstanceId: string } }
  | { type: "DECLINE_DEFEND" }
  | {
      type: "RESOLVE_LOOK";
      payload: { action: LookOption; cardInstanceId?: string };
    };