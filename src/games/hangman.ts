import {
  HANGMAN_CATEGORIES_RU,
  HANGMAN_DICTIONARY_POOL,
} from "../data/wordsRu.js";
import type { HangmanState } from "../store/types.js";

const GALLOWS = [
  "  +---+\n  |   |\n      |\n      |\n      |\n      |\n=========",
  "  +---+\n  |   |\n  O   |\n      |\n      |\n      |\n=========",
  "  +---+\n  |   |\n  O   |\n  |   |\n      |\n      |\n=========",
  "  +---+\n  |   |\n  O   |\n /|   |\n      |\n      |\n=========",
  "  +---+\n  |   |\n  O   |\n /|\\  |\n      |\n      |\n=========",
  "  +---+\n  |   |\n  O   |\n /|\\  |\n /    |\n      |\n=========",
  "  +---+\n  |   |\n  O   |\n /|\\  |\n / \\  |\n      |\n=========",
];

const CATEGORY_LABELS: Record<string, string> = {
  animals: "Животные",
  games: "Игры",
  movies: "Кино",
  science: "Наука",
  countries: "Страны",
  food: "Еда",
  dictionary: "Большой словарь",
};

function norm(s: string): string {
  return s.trim().toUpperCase().replace(/Ё/g, "Е");
}

export function createHangman(options: {
  category?: string;
  forcedSecret?: string;
  pickWord?: (pool: readonly string[], bucket: string) => string;
} = {}): HangmanState {
  if (options.forcedSecret) {
    const secret = norm(options.forcedSecret);
    if (!/^[А-ЯA-Z]{2,30}$/.test(secret)) {
      throw new Error(
        `Секретное слово для Виселицы должно содержать от 2 до 30 букв без пробелов (получено: "${options.forcedSecret}").`
      );
    }
    return {
      kind: "hangman",
      category: options.category?.trim() || "От ChatGPT",
      secret,
      guessed: [],
      wrongCount: 0,
      maxWrong: 6,
      status: "playing",
    };
  }

  const keys = Object.keys(HANGMAN_CATEGORIES_RU);
  const category =
    options.category === "dictionary"
      ? "dictionary"
      : options.category && HANGMAN_CATEGORIES_RU[options.category]
        ? options.category
        : Math.random() < 0.5
          ? "dictionary"
          : keys[Math.floor(Math.random() * keys.length)];

  const pool =
    category === "dictionary"
      ? HANGMAN_DICTIONARY_POOL
      : HANGMAN_CATEGORIES_RU[category];

  const secret = options.pickWord
    ? options.pickWord(pool, `hangman_${category}`)
    : pool[Math.floor(Math.random() * pool.length)];

  return {
    kind: "hangman",
    category,
    secret,
    guessed: [],
    wrongCount: 0,
    maxWrong: 6,
    status: "playing",
  };
}

export function guessHangman(
  state: HangmanState,
  input: string
): { message: string } {
  if (state.status !== "playing") {
    throw new Error(`Игра в Виселицу завершена (слово: ${state.secret}).`);
  }

  const clean = norm(input);
  if (!/^[А-ЯA-Z]+$/.test(clean)) {
    throw new Error("Вводи букву или слово целиком (без цифр и пробелов).");
  }

  if (clean.length > 1) {
    if (clean === state.secret) {
      for (const ch of state.secret) {
        if (!state.guessed.includes(ch)) state.guessed.push(ch);
      }
      state.status = "won";
      return { message: `🎉 Верно! Слово отгадано целиком: **${state.secret}**!` };
    }
    state.wrongCount++;
    if (state.wrongCount >= state.maxWrong) {
      state.status = "lost";
      return {
        message: `💀 Не угадал слово "${clean}"! Попытки кончились. Было загадано: **${state.secret}**.`,
      };
    }
    return {
      message: `❌ Слово "${clean}" не подходит! Осталось жизней: ${state.maxWrong - state.wrongCount}.`,
    };
  }

  if (state.guessed.includes(clean)) {
    throw new Error(`Буква «${clean}» уже называлась.`);
  }
  state.guessed.push(clean);

  if (state.secret.includes(clean)) {
    const allOpen = state.secret
      .split("")
      .every((ch) => state.guessed.includes(ch));
    if (allOpen) {
      state.status = "won";
      return { message: `🏆 Буква «${clean}» открыта! Слово **${state.secret}** полностью отгадано!` };
    }
    return { message: `✅ Есть буква «${clean}»!` };
  }

  state.wrongCount++;
  if (state.wrongCount >= state.maxWrong) {
    state.status = "lost";
    return {
      message: `💀 Буквы «${clean}» нет! Ты проиграл. Загаданное слово: **${state.secret}**.`,
    };
  }
  return {
    message: `❌ Буквы «${clean}» нет. Ошибок: ${state.wrongCount}/${state.maxWrong}.`,
  };
}

export function renderHangman(state: HangmanState): string {
  const masked = state.secret
    .split("")
    .map((ch) =>
      state.status !== "playing" || state.guessed.includes(ch) ? ch : "_"
    )
    .join(" ");
  const misses = state.guessed.filter((ch) => !state.secret.includes(ch));
  const catLabel = CATEGORY_LABELS[state.category] ?? state.category;

  return [
    `**Виселица** | Тема: **${catLabel}** | Ошибки: ${state.wrongCount}/${state.maxWrong}`,
    "```",
    GALLOWS[Math.min(state.wrongCount, GALLOWS.length - 1)],
    "```",
    `Слово: \`${masked}\` (${state.secret.length} букв)`,
    misses.length ? `Промахи: ${misses.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function publicHangmanSummary(state: HangmanState): Record<string, unknown> {
  const masked = state.secret
    .split("")
    .map((ch) => (state.guessed.includes(ch) ? ch : "_"))
    .join("");
  return {
    kind: state.kind,
    category: state.category,
    length: state.secret.length,
    masked,
    guessed: state.guessed,
    wrongCount: state.wrongCount,
    maxWrong: state.maxWrong,
    status: state.status,
    ...(state.status !== "playing" ? { secret: state.secret } : {}),
  };
}
