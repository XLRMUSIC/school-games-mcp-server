import { RU_WORDLE_POOL } from "../data/wordsRu.js";
import { EN_WORDLE_POOL } from "../data/wordsEn.js";
import type { WordleState } from "../store/types.js";

function normalizeWord(word: string, lang: "ru" | "en"): string {
  const upper = word.trim().toUpperCase();
  return lang === "ru" ? upper.replace(/Ё/g, "Е") : upper;
}

export function createWordle(options: {
  lang?: "ru" | "en";
  forcedSecret?: string;
  pickWord?: (pool: readonly string[]) => string;
} = {}): WordleState {
  const lang = options.lang ?? "ru";
  const pool = lang === "ru" ? RU_WORDLE_POOL : EN_WORDLE_POOL;

  let secret: string;
  if (options.forcedSecret) {
    secret = normalizeWord(options.forcedSecret, lang);
    const pattern = lang === "ru" ? /^[А-Я]{5}$/ : /^[A-Z]{5}$/;
    if (!pattern.test(secret)) {
      throw new Error(
        lang === "ru"
          ? `Секретное слово должно состоять ровно из 5 букв кириллицы (получено: "${options.forcedSecret}").`
          : `Secret word must be exactly 5 English letters (got: "${options.forcedSecret}").`
      );
    }
  } else {
    secret = options.pickWord
      ? options.pickWord(pool)
      : pool[Math.floor(Math.random() * pool.length)];
  }

  return {
    kind: "wordle",
    lang,
    secret,
    guesses: [],
    maxAttempts: 6,
    status: "playing",
  };
}

/**
 * Standard two-pass Wordle evaluation:
 * Pass 1 marks exact green matches and consumes those secret letters.
 * Pass 2 marks yellow only up to remaining frequency of each letter in secret.
 */
export function evaluateWordleGuess(
  secret: string,
  guess: string
): Array<"🟩" | "🟨" | "⬛"> {
  const result: Array<"🟩" | "🟨" | "⬛"> = Array(5).fill("⬛");
  const remaining: Record<string, number> = {};

  for (let i = 0; i < 5; i++) {
    if (guess[i] === secret[i]) {
      result[i] = "🟩";
    } else {
      remaining[secret[i]] = (remaining[secret[i]] ?? 0) + 1;
    }
  }

  for (let i = 0; i < 5; i++) {
    if (result[i] === "🟩") continue;
    const ch = guess[i];
    if ((remaining[ch] ?? 0) > 0) {
      result[i] = "🟨";
      remaining[ch]!--;
    }
  }
  return result;
}

export function guessWordle(
  state: WordleState,
  rawWord: string
): { message: string; marks: Array<"🟩" | "🟨" | "⬛"> } {
  if (state.status !== "playing") {
    throw new Error(`Игра уже завершена (слово было: ${state.secret}).`);
  }

  const word = normalizeWord(rawWord, state.lang);
  const pattern = state.lang === "ru" ? /^[А-Я]{5}$/ : /^[A-Z]{5}$/;
  if (!pattern.test(word)) {
    throw new Error(
      state.lang === "ru"
        ? `Нужно слово ровно из 5 букв кириллицы (получено: "${rawWord}").`
        : `Expected a 5-letter English word (got: "${rawWord}").`
    );
  }

  state.guesses.push(word);
  const marks = evaluateWordleGuess(state.secret, word);

  if (word === state.secret) {
    state.status = "won";
    return {
      message: `🎉 Отгадано! Слово **${state.secret}** за ${state.guesses.length}/${state.maxAttempts} попыток!`,
      marks,
    };
  }

  if (state.guesses.length >= state.maxAttempts) {
    state.status = "lost";
    return {
      message: `💀 Попытки закончились! Загаданное слово было: **${state.secret}**.`,
      marks,
    };
  }

  return {
    message: `Попытка ${state.guesses.length}/${state.maxAttempts}: ${word} → ${marks.join("")}`,
    marks,
  };
}

export function renderWordle(state: WordleState): string {
  const rows: string[] = [];
  const deadLetters = new Set<string>();
  const knownLetters = new Set<string>();

  for (const g of state.guesses) {
    const marks = evaluateWordleGuess(state.secret, g);
    const spaced = g.split("").join(" ");
    rows.push(`${marks.join("")}  \`${spaced}\``);
    for (let i = 0; i < 5; i++) {
      if (marks[i] === "🟩" || marks[i] === "🟨") knownLetters.add(g[i]);
      else if (!state.secret.includes(g[i])) deadLetters.add(g[i]);
    }
  }

  for (let i = state.guesses.length; i < state.maxAttempts; i++) {
    rows.push("⬜⬜⬜⬜⬜");
  }

  return [
    `**5 букв / Wordle (${state.lang.toUpperCase()})** | Попытки: ${state.guesses.length}/${state.maxAttempts}`,
    ...rows,
    knownLetters.size ? `Найденные буквы: ${Array.from(knownLetters).join(" ")}` : "",
    deadLetters.size ? `Исключённые: ${Array.from(deadLetters).join(" ")}` : "",
    state.status === "won"
      ? `🏆 Слово отгадано: **${state.secret}**!`
      : state.status === "lost"
        ? `💀 Слово было: **${state.secret}**`
        : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function publicWordleSummary(state: WordleState): Record<string, unknown> {
  return {
    kind: state.kind,
    lang: state.lang,
    attempts: state.guesses.length,
    maxAttempts: state.maxAttempts,
    status: state.status,
    history: state.guesses.map((g) => ({
      guess: g,
      marks: evaluateWordleGuess(state.secret, g).join(""),
    })),
    ...(state.status !== "playing" ? { secret: state.secret } : {}),
  };
}
