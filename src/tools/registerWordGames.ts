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
        "Загадывает слово из 5 букв (RU — 2500+ слов, EN — 3500+ слов). По умолчанию слово выбирает сервер (скрыто от ChatGPT), но при желании ChatGPT может передать custom_secret, чтобы загадать своё слово.",
      inputSchema: z
        .object({
          lang: z.enum(["ru", "en"]).default("ru").describe("Язык слова: 'ru' или 'en'"),
          custom_secret: z
            .string()
            .min(5)
            .max(5)
            .optional()
            .describe("Опционально: своё 5-буквенное слово, которое загадает ChatGPT"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ lang, custom_secret }) => {
      try {
        const state = createWordle({
          lang,
          forcedSecret: custom_secret,
          pickWord: (pool) => store.pickWithoutRepeat(`wordle_${lang}`, pool, 500),
        });
        const id = store.createSession(state);
        return formatGameOutput(
          id,
          state,
          `🟩 Слово из 5 букв (${lang.toUpperCase()}) загадано!`
        );
      } catch (err) {
        return errResult((err as Error).message);
      }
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
        "Загадывает слово из тем (animals, games, movies, science, countries, food), из большого словаря (dictionary — 3000+ слов) или random. Также ChatGPT может сам загадать слово через custom_secret и custom_category.",
      inputSchema: z
        .object({
          category: z
            .enum(["random", "dictionary", "animals", "games", "movies", "science", "countries", "food"])
            .default("random")
            .describe("Тематика или 'dictionary' (большой словарь)"),
          custom_secret: z
            .string()
            .min(2)
            .max(30)
            .optional()
            .describe("Опционально: своё слово (без пробелов), которое загадывает ChatGPT"),
          custom_category: z
            .string()
            .min(1)
            .max(40)
            .optional()
            .describe("Название темы/подсказки для custom_secret (например, 'Аниме' или 'Физика')"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ category, custom_secret, custom_category }) => {
      try {
        const state = createHangman({
          category: custom_secret
            ? custom_category
            : category === "random"
              ? undefined
              : category,
          forcedSecret: custom_secret,
          pickWord: (pool, bucket) => store.pickWithoutRepeat(bucket, pool, 400),
        });
        const id = store.createSession(state);
        return formatGameOutput(
          id,
          state,
          "🪢 Виселица началась! Называй букву или слово целиком."
        );
      } catch (err) {
        return errResult((err as Error).message);
      }
    }
  );

  server.registerTool(
    "hangman_guess",
    {
      title: "Угадать букву или слово в Виселице",
      description: "Проверить одну букву или попытаться назвать всё слово целиком.",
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
      description:
        "Загадывает число из 4 или 5 неповторяющихся цифр. По умолчанию число генерирует сервер, либо ChatGPT может задать своё через custom_secret.",
      inputSchema: z
        .object({
          digits: z
            .number()
            .int()
            .min(4)
            .max(5)
            .default(4)
            .describe("Количество цифр: 4 или 5"),
          custom_secret: z
            .string()
            .min(4)
            .max(5)
            .optional()
            .describe("Опционально: своё число из уникальных цифр от ChatGPT"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ digits, custom_secret }) => {
      try {
        const d: 4 | 5 = digits === 5 ? 5 : 4;
        const state = createBullsAndCows({ digits: d, forcedSecret: custom_secret });
        const id = store.createSession(state);
        return formatGameOutput(
          id,
          state,
          `🐂🐄 Число из ${d} уникальных цифр загадано!`
        );
      } catch (err) {
        return errResult((err as Error).message);
      }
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
        "Запускает серию вопросов с 4 вариантами ответа и комбо-очками. Можно выбрать встроенную тему (mix, games, it, movies, science) или передать custom_questions от ChatGPT на любую тему!",
      inputSchema: z
        .object({
          category: z.enum(["mix", "games", "it", "movies", "science"]).default("mix").describe("Встроенная тема вопросов"),
          count: z.number().int().min(1).max(15).default(5).describe("Количество вопросов (1..15)"),
          custom_category: z
            .string()
            .min(1)
            .max(60)
            .optional()
            .describe("Название своей темы, если переданы custom_questions"),
          custom_questions: z
            .array(
              z.object({
                question: z.string().min(3).max(300),
                options: z
                .array(z.string())
                .length(4)
                .describe("Ровно 4 варианта ответа"),
                correct_index: z.number().int().min(0).max(3).describe("Индекс правильного ответа (0..3)"),
                explanation: z.string().max(300).optional(),
              })
            )
            .min(1)
            .max(15)
            .optional()
            .describe("Свой набор вопросов от ChatGPT на любую тему!"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ category, count, custom_category, custom_questions }) => {
      const state = createQuiz({
        category,
        count,
        customCategory: custom_category,
        customQuestions: custom_questions?.map((q) => ({
          question: q.question,
          options: q.options as [string, string, string, string],
          correctIndex: q.correct_index,
          explanation: q.explanation,
        })),
        pickQuestion: (pool) =>
          store.pickWithoutRepeat(`quiz_${category}`, pool, 30, (q) => q.id),
      });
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
