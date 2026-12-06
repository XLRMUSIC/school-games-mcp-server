import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { GameStore } from "../store/gameStore.js";
import { errResult } from "../store/types.js";
import { createWordle, guessWordle } from "../games/wordle.js";
import { createHangman, guessHangman } from "../games/hangman.js";
import { createBullsAndCows, guessBullsAndCows } from "../games/bullsAndCows.js";
import { answerQuiz, createQuiz } from "../games/quiz.js";
import { formatGameOutput } from "./registerCommon.js";

export function registerWordGameTools(server: McpServer, store: GameStore): void {
  // Wordle
  server.registerTool(
    "wordle_start",
    {
      title: "Начать 5 букв (Wordle)",
      description:
        "Загадывает слово из 5 букв (на русском или английском). У тебя 6 попыток. Загаданное слово скрыто на сервере.",
      inputSchema: z
        .object({
          lang: z.enum(["ru", "en"]).default("ru").describe("Язык слова: 'ru' или 'en'"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ lang }) => {
      const state = createWordle({ lang });
      const id = store.createSession(state);
      return formatGameOutput(id, state, `🟩 Слово из 5 букв (${lang.toUpperCase()}) загадано!`);
    }
  );

  server.registerTool(
    "wordle_guess",
    {
      title: "Попытка в Wordle",
      description: "Проверить 5-буквенное слово в текущей игре Wordle.",
      inputSchema: z
        .object({
          game_id: z.string().min(3).describe("ID игры Wordle (wd-...)"),
          word: z.string().min(5).max(10).describe("Слово из 5 букв"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ game_id, word }) => {
      const session = store.getSession(game_id);
      if (!session || session.state.kind !== "wordle") {
        return errResult(`Игра Wordle "${game_id}" не найдена.`);
      }
      try {
        const res = guessWordle(session.state, word);
        store.saveSession(session.id, session.state);
        return formatGameOutput(session.id, session.state, res.message);
      } catch (err) {
        return errResult((err as Error).message);
      }
    }
  );

  // Hangman
  server.registerTool(
    "hangman_start",
    {
      title: "Начать Виселицу",
      description:
        "Загадывает слово по теме (animals, games, movies, science, countries, food или random).",
      inputSchema: z
        .object({
          category: z
            .enum(["random", "animals", "games", "movies", "science", "countries", "food"])
            .default("random")
            .describe("Тематика слова"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ category }) => {
      const state = createHangman({
        category: category === "random" ? undefined : category,
      });
      const id = store.createSession(state);
      return formatGameOutput(id, state, "🪢 Виселица началась! Называй букву или слово целиком.");
    }
  );

  server.registerTool(
    "hangman_guess",
    {
      title: "Угадать букву или слово в Виселице",
      description: "Проверить одну русскую букву или попытаться назвать всё слово целиком.",
      inputSchema: z
        .object({
          game_id: z.string().min(3).describe("ID игры Виселица (hg-...)"),
          letter_or_word: z.string().min(1).max(30).describe("Одна буква или слово целиком"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ game_id, letter_or_word }) => {
      const session = store.getSession(game_id);
      if (!session || session.state.kind !== "hangman") {
        return errResult(`Игра Виселица "${game_id}" не найдена.`);
      }
      try {
        const res = guessHangman(session.state, letter_or_word);
        store.saveSession(session.id, session.state);
        return formatGameOutput(session.id, session.state, res.message);
      } catch (err) {
        return errResult((err as Error).message);
      }
    }
  );

  // Bulls and Cows
  server.registerTool(
    "bulls_start",
    {
      title: "Начать Быки и коровы",
      description: "Загадывает число из 4 или 5 неповторяющихся цифр.",
      inputSchema: z
        .object({
          digits: z.union([z.literal(4), z.literal(5)]).default(4).describe("Количество цифр: 4 или 5"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ digits }) => {
      const state = createBullsAndCows({ digits });
      const id = store.createSession(state);
      return formatGameOutput(id, state, `🐂🐄 Число из ${digits} уникальных цифр загадано!`);
    }
  );

  server.registerTool(
    "bulls_guess",
    {
      title: "Попытка в Быки и коровы",
      description: "Проверить число из 4 или 5 неповторяющихся цифр.",
      inputSchema: z
        .object({
          game_id: z.string().min(3).describe("ID игры (bc-...)"),
          guess: z.string().min(4).max(5).describe("Число из неповторяющихся цифр (например, 4820)"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ game_id, guess }) => {
      const session = store.getSession(game_id);
      if (!session || session.state.kind !== "bulls_and_cows") {
        return errResult(`Игра Быки и коровы "${game_id}" не найдена.`);
      }
      try {
        const res = guessBullsAndCows(session.state, guess);
        store.saveSession(session.id, session.state);
        return formatGameOutput(session.id, session.state, res.message);
      } catch (err) {
        return errResult((err as Error).message);
      }
    }
  );

  // Quiz
  server.registerTool(
    "quiz_start",
    {
      title: "Начать Викторину",
      description:
        "Запускает серию вопросов с 4 вариантами ответа и комбо-очками по категориям: mix, games, it, movies, science.",
      inputSchema: z
        .object({
          category: z.enum(["mix", "games", "it", "movies", "science"]).default("mix").describe("Тема вопросов"),
          count: z.number().int().min(3).max(15).default(5).describe("Количество вопросов (3..15)"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ category, count }) => {
      const state = createQuiz({ category, count });
      const id = store.createSession(state);
      return formatGameOutput(id, state, "🧠 Викторина началась!");
    }
  );

  server.registerTool(
    "quiz_answer",
    {
      title: "Ответить на вопрос викторины",
      description: "Выбирает вариант ответа (1..4) в текущей викторине и показывает следующий вопрос.",
      inputSchema: z
        .object({
          game_id: z.string().min(3).describe("ID викторины (qz-...)"),
          answer: z.number().int().min(1).max(4).describe("Номер ответа от 1 до 4"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ game_id, answer }) => {
      const session = store.getSession(game_id);
      if (!session || session.state.kind !== "quiz") {
        return errResult(`Викторина "${game_id}" не найдена.`);
      }
      try {
        const res = answerQuiz(session.state, answer);
        store.saveSession(session.id, session.state);
        return formatGameOutput(session.id, session.state, res.message);
      } catch (err) {
        return errResult((err as Error).message);
      }
    }
  );
}
