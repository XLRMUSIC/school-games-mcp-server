import type { RpgClass, RpgEnemy, RpgState, RpgStats } from "../store/types.js";

const CLASS_TEMPLATES: Record<
  RpgClass,
  {
    label: string;
    hp: number;
    mp: number;
    ac: number;
    stats: RpgStats;
    inventory: string[];
    weaponDice: string;
    primaryStat: keyof RpgStats;
  }
> = {
  warrior: {
    label: "Воин",
    hp: 28,
    mp: 6,
    ac: 15,
    stats: { str: 16, dex: 12, int: 8, cha: 10, con: 15 },
    inventory: ["Железный меч", "Щит", "Зелье лечения", "Зелье лечения", "Факел"],
    weaponDice: "1d8",
    primaryStat: "str",
  },
  mage: {
    label: "Маг",
    hp: 18,
    mp: 22,
    ac: 12,
    stats: { str: 8, dex: 12, int: 16, cha: 12, con: 11 },
    inventory: ["Посох искр", "Зелье лечения", "Зелье маны", "Гримуар"],
    weaponDice: "1d6",
    primaryStat: "int",
  },
  rogue: {
    label: "Плут",
    hp: 22,
    mp: 10,
    ac: 14,
    stats: { str: 10, dex: 16, int: 12, cha: 14, con: 12 },
    inventory: ["Парные кинжалы", "Отмычки", "Зелье лечения", "Дымовая шашка"],
    weaponDice: "1d6",
    primaryStat: "dex",
  },
  ranger: {
    label: "Следопыт",
    hp: 24,
    mp: 12,
    ac: 14,
    stats: { str: 12, dex: 15, int: 11, cha: 10, con: 14 },
    inventory: ["Длинный лук", "Охотничий нож", "Зелье лечения", "Верёвка"],
    weaponDice: "1d8",
    primaryStat: "dex",
  },
};

export const BESTIARY: Record<string, RpgEnemy> = {
  goblin: {
    name: "Гоблин-налётчик",
    hp: 14,
    maxHp: 14,
    attackBonus: 3,
    damageDice: "1d6+1",
    ac: 12,
    xpReward: 40,
    goldReward: 15,
  },
  skeleton: {
    name: "Древний скелет",
    hp: 18,
    maxHp: 18,
    attackBonus: 4,
    damageDice: "1d6+2",
    ac: 13,
    xpReward: 55,
    goldReward: 20,
  },
  bandit: {
    name: "Разбойник с большой дороги",
    hp: 22,
    maxHp: 22,
    attackBonus: 4,
    damageDice: "1d8+2",
    ac: 13,
    xpReward: 70,
    goldReward: 35,
  },
  spider: {
    name: "Гигантский пещерный паук",
    hp: 24,
    maxHp: 24,
    attackBonus: 5,
    damageDice: "1d8+2",
    ac: 14,
    xpReward: 80,
    goldReward: 25,
  },
  orc: {
    name: "Орк-берсерк",
    hp: 34,
    maxHp: 34,
    attackBonus: 5,
    damageDice: "1d10+3",
    ac: 14,
    xpReward: 110,
    goldReward: 50,
  },
  dragon_wyrmling: {
    name: "Молодой огненный дракон",
    hp: 55,
    maxHp: 55,
    attackBonus: 7,
    damageDice: "2d8+3",
    ac: 16,
    xpReward: 250,
    goldReward: 150,
  },
};

export function statMod(val: number): number {
  return Math.floor((val - 10) / 2);
}

export interface DiceRollResult {
  expr: string;
  rolls: number[];
  modifier: number;
  total: number;
  isCrit20: boolean;
  isFumble1: boolean;
}

export function rollDiceExpression(rawExpr: string): DiceRollResult {
  const cleaned = rawExpr.trim().toLowerCase().replace(/\s+/g, "");
  const match = /^(\d*)d(\d+)([+-]\d+)?$/.exec(cleaned);
  if (!match) {
    throw new Error(
      `Неверный формат кубика "${rawExpr}". Формат кубика: d20, 2d6+3, 1d8-1.`
    );
  }
  const count = match[1] ? Number.parseInt(match[1], 10) : 1;
  const sides = Number.parseInt(match[2], 10);
  const modifier = match[3] ? Number.parseInt(match[3], 10) : 0;

  if (count < 1 || count > 20 || sides < 2 || sides > 100) {
    throw new Error("Допустимо от 1 до 20 кубиков с гранями 2..100.");
  }

  const rolls: number[] = [];
  for (let i = 0; i < count; i++) {
    rolls.push(1 + Math.floor(Math.random() * sides));
  }
  const sum = rolls.reduce((a, b) => a + b, 0);

  return {
    expr: `${count}d${sides}${modifier ? (modifier > 0 ? `+${modifier}` : `${modifier}`) : ""}`,
    rolls,
    modifier,
    total: sum + modifier,
    isCrit20: count === 1 && sides === 20 && rolls[0] === 20,
    isFumble1: count === 1 && sides === 20 && rolls[0] === 1,
  };
}

export function createRpgCharacter(options: {
  name: string;
  heroClass: RpgClass;
  location?: string;
}): RpgState {
  const tpl = CLASS_TEMPLATES[options.heroClass];
  return {
    kind: "rpg",
    name: options.name.trim() || "Безымянный Герой",
    heroClass: options.heroClass,
    level: 1,
    xp: 0,
    xpToNext: 100,
    hp: tpl.hp,
    maxHp: tpl.hp,
    mp: tpl.mp,
    maxMp: tpl.mp,
    ac: tpl.ac,
    gold: 30,
    stats: { ...tpl.stats },
    inventory: [...tpl.inventory],
    location: options.location?.trim() || "Таверна «Сломанный Щит» (Стартовый город)",
    quests: ["Поговорить с трактирщиком и выбрать первое приключение"],
    combat: {
      active: false,
      turn: 0,
      defending: false,
      enemy: null,
      log: [],
    },
  };
}

export function rollSkillCheck(
  state: RpgState,
  options: {
    stat?: keyof RpgStats;
    dc?: number;
    expr?: string;
    reason?: string;
  }
): DiceRollResult & { passed?: boolean; statBonus: number; message: string } {
  const expr = options.expr ?? "d20";
  const roll = rollDiceExpression(expr);
  const statBonus = options.stat ? statMod(state.stats[options.stat]) : 0;
  const finalTotal = roll.total + statBonus;

  let passed: boolean | undefined;
  if (options.dc !== undefined) {
    if (roll.isCrit20) passed = true;
    else if (roll.isFumble1) passed = false;
    else passed = finalTotal >= options.dc;
  }

  const statTag = options.stat
    ? ` + ${options.stat.toUpperCase()} (${statBonus >= 0 ? `+${statBonus}` : statBonus})`
    : "";
  const dcTag =
    options.dc !== undefined
      ? ` против DC ${options.dc} → ${
          roll.isCrit20
            ? "🌟 КРИТ-УСПЕХ (20)!"
            : roll.isFumble1
              ? "💀 КРИТ-ПРОВАЛ (1)!"
              : passed
                ? "✅ Успех!"
                : "❌ Провал!"
        }`
      : "";

  const message = `🎲 Бросок ${roll.expr} [${roll.rolls.join(", ")}]${roll.modifier ? ` (${roll.modifier >= 0 ? `+${roll.modifier}` : roll.modifier})` : ""}${statTag} = **${finalTotal}**${dcTag}${options.reason ? ` — _${options.reason}_` : ""}`;

  return {
    ...roll,
    total: finalTotal,
    statBonus,
    passed,
    message,
  };
}

function awardXpAndCheckLevelUp(state: RpgState, xpGain: number): string[] {
  const notes: string[] = [];
  state.xp += xpGain;
  while (state.xp >= state.xpToNext) {
    state.xp -= state.xpToNext;
    state.level++;
    state.xpToNext = Math.floor(state.xpToNext * 1.5);
    const hpGain = 5 + Math.max(1, statMod(state.stats.con));
    const mpGain = state.heroClass === "mage" ? 6 : 3;
    state.maxHp += hpGain;
    state.maxMp += mpGain;
    state.hp = state.maxHp;
    state.mp = state.maxMp;
    notes.push(
      `🆙 **УРОВЕНЬ ${state.level}!** +${hpGain} MaxHP, +${mpGain} MaxMP, здоровье и мана полностью восстановлены!`
    );
  }
  return notes;
}

export function startRpgCombat(
  state: RpgState,
  options: {
    preset?: keyof typeof BESTIARY;
    customEnemy?: {
      name: string;
      hp: number;
      ac?: number;
      attackBonus?: number;
      damageDice?: string;
      xpReward?: number;
      goldReward?: number;
    };
  }
): { message: string } {
  if (state.combat.active && state.combat.enemy) {
    throw new Error(`Ты уже в бою с врагом: ${state.combat.enemy.name}!`);
  }

  let enemy: RpgEnemy;
  if (options.customEnemy) {
    const c = options.customEnemy;
    enemy = {
      name: c.name,
      hp: c.hp,
      maxHp: c.hp,
      ac: c.ac ?? 12,
      attackBonus: c.attackBonus ?? 3,
      damageDice: c.damageDice ?? "1d6+1",
      xpReward: c.xpReward ?? 50,
      goldReward: c.goldReward ?? 20,
    };
  } else {
    const key = options.preset && BESTIARY[options.preset] ? options.preset : "goblin";
    enemy = { ...BESTIARY[key] };
  }

  state.combat = {
    active: true,
    turn: 1,
    defending: false,
    enemy,
    log: [`⚔️ Начался бой! Противник: **${enemy.name}** (HP ${enemy.hp}/${enemy.maxHp}, AC ${enemy.ac}).`],
  };
  return { message: state.combat.log[0] };
}

export function actRpgCombat(
  state: RpgState,
  action: "attack" | "spell" | "potion" | "defend" | "flee"
): { message: string } {
  if (!state.combat.active || !state.combat.enemy) {
    throw new Error("Сейчас нет активного боя.");
  }

  const enemy = state.combat.enemy;
  const tpl = CLASS_TEMPLATES[state.heroClass];
  const logs: string[] = [];
  state.combat.defending = false;

  if (action === "flee") {
    const fleeRoll = rollSkillCheck(state, { stat: "dex", dc: 12, reason: "Побег" });
    logs.push(fleeRoll.message);
    if (fleeRoll.passed) {
      state.combat.active = false;
      state.combat.enemy = null;
      logs.push("🏃 Тебе удалось сбежать из боя!");
      state.combat.log = logs;
      return { message: logs.join("\n") };
    }
    logs.push("Путь отступления перекрыт!");
  } else if (action === "potion") {
    const idx = state.inventory.findIndex((i) =>
      i.toLowerCase().includes("зелье лечения")
    );
    if (idx === -1) {
      throw new Error("В инвентаре нет «Зелья лечения»!");
    }
    state.inventory.splice(idx, 1);
    const heal = rollDiceExpression("2d4+4").total;
    const before = state.hp;
    state.hp = Math.min(state.maxHp, state.hp + heal);
    logs.push(`🧪 Выпито Зелье лечения: +${state.hp - before} HP (HP ${state.hp}/${state.maxHp}).`);
  } else if (action === "defend") {
    state.combat.defending = true;
    state.mp = Math.min(state.maxMp, state.mp + 2);
    logs.push(`🛡️ Ты встал в глухую оборону (+3 AC до конца раунда, +2 MP).`);
  } else if (action === "spell") {
    if (state.mp < 5) {
      throw new Error(`Недостаточно MP (${state.mp}/5) для заклинания!`);
    }
    state.mp -= 5;
    const mod = Math.max(statMod(state.stats.int), statMod(state.stats.cha));
    const dmg = Math.max(2, rollDiceExpression("2d6").total + mod);
    enemy.hp = Math.max(0, enemy.hp - dmg);
    logs.push(`✨ Магический разряд (-5 MP) наносит **${dmg} урона**! У ${enemy.name}: ${enemy.hp}/${enemy.maxHp} HP.`);
  } else {
    // attack
    const mod = statMod(state.stats[tpl.primaryStat]);
    const hitRoll = rollDiceExpression("d20");
    const attackTotal = hitRoll.total + mod + Math.floor((state.level - 1) / 2);

    if (hitRoll.isFumble1) {
      logs.push(`💥 Крит-промах (1)! Атака прошла мимо ${enemy.name}.`);
    } else if (hitRoll.isCrit20 || attackTotal >= enemy.ac) {
      const baseDmg = rollDiceExpression(tpl.weaponDice).total;
      const dmg = Math.max(
        1,
        (hitRoll.isCrit20 ? baseDmg * 2 : baseDmg) + mod
      );
      enemy.hp = Math.max(0, enemy.hp - dmg);
      logs.push(
        `${hitRoll.isCrit20 ? "🌟 КРИТ!" : "🗡️ Попадание!"} (${attackTotal} vs AC ${enemy.ac}) → **${dmg} урона**. У ${enemy.name}: ${enemy.hp}/${enemy.maxHp} HP.`
      );
    } else {
      logs.push(`🛡️ Промах! Бросок ${attackTotal} не пробил броню AC ${enemy.ac}.`);
    }
  }

  // Check enemy defeat
  if (enemy.hp <= 0) {
    state.combat.active = false;
    state.combat.enemy = null;
    state.gold += enemy.goldReward;
    logs.push(
      `🏆 **${enemy.name} повержен!** Получено +${enemy.xpReward} XP и +${enemy.goldReward} 🪙.`
    );
    logs.push(...awardXpAndCheckLevelUp(state, enemy.xpReward));
    state.combat.log = logs;
    return { message: logs.join("\n") };
  }

  // Enemy counterattack
  const heroAc = state.ac + (state.combat.defending ? 3 : 0);
  const eHit = rollDiceExpression("d20");
  const eTotal = eHit.total + enemy.attackBonus;
  if (!eHit.isFumble1 && (eHit.isCrit20 || eTotal >= heroAc)) {
    const eDmg = Math.max(1, rollDiceExpression(enemy.damageDice).total);
    state.hp = Math.max(0, state.hp - eDmg);
    logs.push(
      `💢 ${enemy.name} бьёт (${eTotal} vs AC ${heroAc}) → **-${eDmg} HP** (HP ${state.hp}/${state.maxHp}).`
    );
  } else {
    logs.push(`💨 ${enemy.name} промахнулся (${eTotal} vs AC ${heroAc})!`);
  }

  if (state.hp <= 0) {
    state.combat.active = false;
    state.combat.enemy = null;
    const lostGold = Math.min(state.gold, 10);
    state.gold -= lostGold;
    state.hp = Math.max(1, Math.floor(state.maxHp / 2));
    logs.push(
      `💫 Ты потерял сознание! Странники оттащили тебя в безопасное место (HP восстановлено до ${state.hp}, потеряно ${lostGold} 🪙).`
    );
  } else {
    state.combat.turn++;
  }

  state.combat.log = logs;
  return { message: logs.join("\n") };
}

export function updateRpgCharacter(
  state: RpgState,
  patch: {
    hpDelta?: number;
    mpDelta?: number;
    goldDelta?: number;
    xpDelta?: number;
    addItem?: string;
    removeItem?: string;
    location?: string;
    addQuest?: string;
    completeQuest?: string;
    rest?: boolean;
  }
): { message: string } {
  const notes: string[] = [];

  if (patch.rest) {
    state.hp = state.maxHp;
    state.mp = state.maxMp;
    notes.push("🏕️ Привал: HP и MP полностью восстановлены.");
  }
  if (patch.hpDelta) {
    state.hp = Math.max(0, Math.min(state.maxHp, state.hp + patch.hpDelta));
    notes.push(`❤️ HP: ${state.hp}/${state.maxHp}`);
  }
  if (patch.mpDelta) {
    state.mp = Math.max(0, Math.min(state.maxMp, state.mp + patch.mpDelta));
    notes.push(`🔷 MP: ${state.mp}/${state.maxMp}`);
  }
  if (patch.goldDelta) {
    state.gold = Math.max(0, state.gold + patch.goldDelta);
    notes.push(`🪙 Золото: ${state.gold}`);
  }
  if (patch.addItem) {
    state.inventory.push(patch.addItem);
    notes.push(`🎒 Получено: ${patch.addItem}`);
  }
  if (patch.removeItem) {
    const idx = state.inventory.findIndex(
      (i) => i.toLowerCase() === patch.removeItem!.toLowerCase()
    );
    if (idx !== -1) {
      const removed = state.inventory.splice(idx, 1)[0];
      notes.push(`📤 Убрано из инвентаря: ${removed}`);
    }
  }
  if (patch.location) {
    state.location = patch.location;
    notes.push(`📍 Локация: ${state.location}`);
  }
  if (patch.addQuest) {
    state.quests.push(patch.addQuest);
    notes.push(`📜 Новый квест: ${patch.addQuest}`);
  }
  if (patch.completeQuest) {
    state.quests = state.quests.filter(
      (q) => !q.toLowerCase().includes(patch.completeQuest!.toLowerCase())
    );
    notes.push(`✅ Квест закрыт: ${patch.completeQuest}`);
  }
  if (patch.xpDelta && patch.xpDelta > 0) {
    notes.push(`✨ +${patch.xpDelta} XP`);
    notes.push(...awardXpAndCheckLevelUp(state, patch.xpDelta));
  }

  return { message: notes.length ? notes.join("\n") : "Лист героя без изменений." };
}

export function renderRpgSheet(state: RpgState): string {
  const clsLabel = CLASS_TEMPLATES[state.heroClass].label;
  const s = state.stats;
  const lines = [
    `**🧙 ${state.name}** (${clsLabel}, Ур. ${state.level}) | XP: ${state.xp}/${state.xpToNext}`,
    `❤️ HP: **${state.hp}/${state.maxHp}** | 🔷 MP: **${state.mp}/${state.maxMp}** | 🛡️ AC: **${state.ac}** | 🪙 Золото: **${state.gold}**`,
    `Статы: STR ${s.str} | DEX ${s.dex} | INT ${s.int} | CHA ${s.cha} | CON ${s.con}`,
    `📍 Локация: ${state.location}`,
    `🎒 Инвентарь: ${state.inventory.length ? state.inventory.join(", ") : "пусто"}`,
    state.quests.length ? `📜 Квесты: ${state.quests.join("; ")}` : "",
  ];

  if (state.combat.active && state.combat.enemy) {
    const e = state.combat.enemy;
    lines.push(
      "",
      `⚔️ **БОЙ (раунд ${state.combat.turn}):** ${e.name} — HP ${e.hp}/${e.maxHp}, AC ${e.ac}`
    );
  }
  return lines.filter(Boolean).join("\n");
}
