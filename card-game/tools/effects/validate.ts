// Validator for the unified effect standard in card-templates.ts.
// Run from card-game dir: bun run tools/effects/validate.ts
import { cardTemplates } from "../../src/card-templates/card-templates";

const KEYWORDS = new Set([
  "power", "damage", "draw", "heal", "discard", "destroy", "look", "mayhem", "groupAttack",
  "retrieveFromDiscard", "damagePerLegend", "damagePerLimpWand", "giveCardFromHandOrDiscard",
  "revealHandAndDamage", "lookAndChoose", "discardOpponentCard", "discardAllHand", "drawCards",
  "ifFirstCard", "moveCardToOpponentDiscard", "discardSelf", "giveLimpWand", "lookAndHealByCost",
  "destroyFromHandOrDiscard", "putNextPurchasedOnTop", "destroyFromDiscard",
  "retrieveSpellFromDiscard", "powerPerDeadToken", "revealTopAndDiscard", "damageWeakerEnemies",
]);
const TARGETS = new Set([
  "self", "leftEnemy", "rightEnemy", "allEnemies", "chosenEnemy", "strongestEnemy",
  "weakestEnemy", "allPlayers", "mayhemOrder", "attacker",
]);
const ARRAYS = ["onPlayEffects", "attackEffects", "defenseEffects", "groupAttackEffects"] as const;
const NEED_VALUE = new Set(["power", "damage", "draw", "heal"]);
const LOOK_OPTIONS = new Set(["take", "destroy", "return", "skip"]);

let flagged = 0;
let totalProblems = 0;

for (const [id, card] of Object.entries(cardTemplates)) {
  const c = card as any;
  const problems: string[] = [];

  if (c.effects !== undefined) problems.push("legacy 'effects' field present");

  const desc = (card.description ?? "").toLowerCase();
  if (!desc.trim()) problems.push("empty description");

  for (const key of ARRAYS) {
    const arr = c[key];
    if (arr === undefined) continue;
    if (!Array.isArray(arr)) {
      problems.push(`${key}: not an array`);
      continue;
    }
    for (const e of arr) {
      if (!KEYWORDS.has(e.keyword)) problems.push(`${key}: unknown keyword '${e.keyword}'`);
      if (e.target !== undefined && !TARGETS.has(e.target))
        problems.push(`${key}: unknown target '${e.target}'`);
      if (NEED_VALUE.has(e.keyword) && typeof e.value !== "number")
        problems.push(`${key}: '${e.keyword}' without value`);
      if (e.keyword === "giveLimpWand" && !e.cardId)
        problems.push(`${key}: giveLimpWand without cardId`);
      if (e.keyword === "look") {
        if (typeof e.value !== "number" || !Number.isSafeInteger(e.value) || e.value < 1)
          problems.push(`${key}: 'look' without positive integer value`);
        if (!Array.isArray(e.options) || e.options.length === 0)
          problems.push(`${key}: 'look' without options`);
        else for (const option of e.options)
          if (!LOOK_OPTIONS.has(option)) problems.push(`${key}: unknown look option '${option}'`);
      }
    }
  }

  // Classification invariants (attack vs on-play)
  const onPlay: any[] = c.onPlayEffects ?? [];
  const atk: any[] = c.attackEffects ?? [];
  const hasAtkLabel = desc.includes("атака");
  if (hasAtkLabel && onPlay.some(e => e.keyword === "damage"))
    problems.push("damage in onPlayEffects though description has 'Атака'");
  if (!hasAtkLabel && atk.length)
    problems.push("attackEffects present though description has no 'Атака'");
  if (hasAtkLabel && atk.length === 0 && onPlay.length === 0)
    problems.push("'Атака' in description but no attackEffects");

  if (problems.length) {
    flagged++;
    totalProblems += problems.length;
    console.log(`\n[${id}] ${card.name}`);
    for (const p of problems) console.log("  -", p);
  }
}

const total = Object.keys(cardTemplates).length;
console.log(`\ncars: ${total}, flagged: ${flagged}, problems: ${totalProblems}`);
if (totalProblems > 0) process.exitCode = 1;
