import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { GameStore } from "../store/gameStore.js";
import { errResult } from "../store/types.js";
import {
  actRpgCombat,
  createRpgCharacter,
  rollDiceExpression,
  rollSkillCheck,
  startRpgCombat,
  updateRpgCharacter,
} from "../games/rpg.js";
import { formatGameOutput } from "./registerCommon.js";

export function registerRpgTools(server: McpServer, store: GameStore): void {
  server.registerTool(
    "rpg_new_character",
    {
      title: "Создать персонажа D&D RPG",
      description:
        "Создаёт лист героя для текстовой RPG (классы: warrior, mage, rogue, ranger). ChatGPT выступает в роли Мастера Подземелий (DM), а сервер хранит точные HP, статы, золото, квесты и инвентарь.",
      inputSchema: z
        .object({
          name: z.string().min(1).max(40).describe("Имя героя"),
          hero_class: z
            .enum(["warrior", "mage", "rogue", "ranger"])
            .default("warrior")
            .describe("Класс: warrior (Воин), mage (Маг), rogue (Плут), ranger (Следопыт)"),
          location: z.string().max(120).optional().describe("Стартовая локация (опционально)"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ name, hero_class, location }) => {
      const state = createRpgCharacter({ name, heroClass: hero_class, location });
      const id = store.createSession(state);
      return formatGameOutput(
        id,
        state,
        `⚔️ Создан новый герой **${state.name}**! Приключение начинается.`
      );
    }
  );

  server.registerTool(
    "rpg_roll",
    {
      title: "Бросок кубиков / проверка характеристики",
      description:
        "Честный серверный бросок кубика (d20, 2d6+3 и др.) или проверка характеристики (str/dex/int/cha/con) против сложности DC.",
      inputSchema: z
        .object({
          game_id: z
            .string()
            .min(3)
            .optional()
            .describe("ID персонажа (rpg-...), если нужна проверка с его статами"),
          expr: z.string().default("d20").describe("Формула кубиков: d20, 2d6+3, 1d12"),
          stat: z
            .enum(["str", "dex", "int", "cha", "con"])
            .optional()
            .describe("Характеристика для прибавления модификатора"),
          dc: z.number().int().min(1).max(40).optional().describe("Сложность проверки (DC)"),
          reason: z.string().max(100).optional().describe("Зачем бросок (например: Взлом замка)"),
        })
        .strict(),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ game_id, expr, stat, dc, reason }) => {
      try {
        if (!game_id) {
          const r = rollDiceExpression(expr);
          const msg = `🎲 Бросок ${r.expr} [${r.rolls.join(", ")}] = **${r.total}**${reason ? ` — _${reason}_` : ""}`;
          return {
            content: [{ type: "text" as const, text: msg }],
            structuredContent: { ...r },
          };
        }
        const session = store.getSession(game_id);
        if (!session || session.state.kind !== "rpg") {
          return errResult(`Персонаж RPG "${game_id}" не найден.`);
        }
        const chk = rollSkillCheck(session.state, { stat, dc, expr, reason });
        return {
          content: [{ type: "text" as const, text: chk.message }],
          structuredContent: { game_id: session.id, ...chk },
        };
      } catch (err) {
        return errResult((err as Error).message);
      }
    }
  );

  server.registerTool(
    "rpg_combat_start",
    {
      title: "Начать бой в RPG",
      description:
        "Спавнит врага из бестиария (goblin, skeleton, bandit, spider, orc, dragon_wyrmling) или кастомного врага, придуманного Мастером.",
      inputSchema: z
        .object({
          game_id: z.string().min(3).describe("ID персонажа (rpg-...)"),
          preset: z
            .enum(["goblin", "skeleton", "bandit", "spider", "orc", "dragon_wyrmling"])
            .optional()
            .describe("Готовый враг из бестиария"),
          custom_enemy: z
            .object({
              name: z.string().min(1).max(60),
              hp: z.number().int().min(1).max(500),
              ac: z.number().int().min(5).max(25).optional(),
              attack_bonus: z.number().int().min(0).max(15).optional(),
              damage_dice: z.string().optional(),
              xp_reward: z.number().int().min(1).max(2000).optional(),
              gold_reward: z.number().int().min(0).max(2000).optional(),
            })
            .optional()
            .describe("Кастомный враг (если Мастер придумал своего босса/монстра)"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ game_id, preset, custom_enemy }) => {
      const session = store.getSession(game_id);
      if (!session || session.state.kind !== "rpg") {
        return errResult(`Персонаж RPG "${game_id}" не найден.`);
      }
      try {
        const res = startRpgCombat(session.state, {
          preset,
          customEnemy: custom_enemy
            ? {
                name: custom_enemy.name,
                hp: custom_enemy.hp,
                ac: custom_enemy.ac,
                attackBonus: custom_enemy.attack_bonus,
                damageDice: custom_enemy.damage_dice,
                xpReward: custom_enemy.xp_reward,
                goldReward: custom_enemy.gold_reward,
              }
            : undefined,
        });
        store.saveSession(session.id, session.state);
        return formatGameOutput(session.id, session.state, res.message);
      } catch (err) {
        return errResult((err as Error).message);
      }
    }
  );

  server.registerTool(
    "rpg_combat_action",
    {
      title: "Ход в бою RPG",
      description:
        "Выполняет действие игрока в бою (attack, spell, potion, defend, flee) и сразу разыгрывает ответный ход врага.",
      inputSchema: z
        .object({
          game_id: z.string().min(3).describe("ID персонажа (rpg-...)"),
          action: z
            .enum(["attack", "spell", "potion", "defend", "flee"])
            .describe("attack — удар, spell — магия (-5 MP), potion — зелье лечения, defend — блок (+3 AC, +2 MP), flee — побег"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ game_id, action }) => {
      const session = store.getSession(game_id);
      if (!session || session.state.kind !== "rpg") {
        return errResult(`Персонаж RPG "${game_id}" не найден.`);
      }
      try {
        const res = actRpgCombat(session.state, action);
        store.saveSession(session.id, session.state);
        return formatGameOutput(session.id, session.state, res.message);
      } catch (err) {
        return errResult((err as Error).message);
      }
    }
  );

  server.registerTool(
    "rpg_update",
    {
      title: "Обновить лист героя (инструмент Мастера)",
      description:
        "Обновляет HP, MP, золото, XP, инвентарь, квесты, локацию или делает привал (rest) по ходу сюжета.",
      inputSchema: z
        .object({
          game_id: z.string().min(3).describe("ID персонажа (rpg-...)"),
          hp_delta: z.number().int().optional().describe("Изменение HP (например, -5 или +10)"),
          mp_delta: z.number().int().optional().describe("Изменение MP"),
          gold_delta: z.number().int().optional().describe("Изменение золота"),
          xp_delta: z.number().int().min(0).optional().describe("Начисление опыта"),
          add_item: z.string().max(80).optional().describe("Добавить предмет в инвентарь"),
          remove_item: z.string().max(80).optional().describe("Удалить предмет из инвентаря"),
          location: z.string().max(120).optional().describe("Новая локация"),
          add_quest: z.string().max(140).optional().describe("Добавить новый квест"),
          complete_quest: z.string().max(140).optional().describe("Отметить квест выполненным (по подстроке)"),
          rest: z.boolean().optional().describe("Привал: полностью восстановить HP и MP"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) => {
      const session = store.getSession(args.game_id);
      if (!session || session.state.kind !== "rpg") {
        return errResult(`Персонаж RPG "${args.game_id}" не найден.`);
      }
      try {
        const res = updateRpgCharacter(session.state, {
          hpDelta: args.hp_delta,
          mpDelta: args.mp_delta,
          goldDelta: args.gold_delta,
          xpDelta: args.xp_delta,
          addItem: args.add_item,
          removeItem: args.remove_item,
          location: args.location,
          addQuest: args.add_quest,
          completeQuest: args.complete_quest,
          rest: args.rest,
        });
        store.saveSession(session.id, session.state);
        return formatGameOutput(session.id, session.state, res.message);
      } catch (err) {
        return errResult((err as Error).message);
      }
    }
  );
}
