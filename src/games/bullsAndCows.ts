import type { BullsAndCowsState } from "../store/types.js";

function generateUniqueDigits(len: 4 | 5): string {
  const pool = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, len).join("");
}

export function scoreBullsCows(
  secret: string,
  guess: string
): { bulls: number; cows: number } {
  let bulls = 0;
  let cows = 0;
  for (let i = 0; i < secret.length; i++) {
    if (guess[i] === secret[i]) {
      bulls++;
    } else if (secret.includes(guess[i])) {
      cows++;
    }
  }
  return { bulls, cows };
}

export function createBullsAndCows(options: {
  digits?: 4 | 5;
  forcedSecret?: string;
} = {}): BullsAndCowsState {
  const digits = options.digits ?? 4;
  let secret: string;
  if (options.forcedSecret !== undefined) {
    const cleaned = options.forcedSecret.trim();
    const regex = new RegExp(`^\\d{${digits}}$`);
    if (!regex.test(cleaned)) {
      throw new Error(`Секретное число должно состоять из ${digits} цифр.`);
    }
    if (new Set(cleaned.split("")).size !== digits) {
      throw new Error("Все цифры в секретном числе должны быть уникальными!");
    }
    secret = cleaned;
  } else {
    secret = generateUniqueDigits(digits);
  }

  return {
    kind: "bulls_and_cows",
    digits,
    secret,
    attempts: [],
    maxAttempts: digits === 4 ? 10 : 12,
    status: "playing",
  };
}

export function guessBullsAndCows(
  state: BullsAndCowsState,
  rawGuess: string
): { bulls: number; cows: number; message: string } {
  if (state.status !== "playing") {
    throw new Error(`Игра завершена! Загаданное число было: ${state.secret}.`);
  }

  const guess = rawGuess.trim();
  const regex = new RegExp(`^\\d{${state.digits}}$`);
  if (!regex.test(guess)) {
    throw new Error(`Нужно ввести ровно ${state.digits} цифр (например, 1234).`);
  }
  if (new Set(guess.split("")).size !== state.digits) {
    throw new Error("Все цифры должны быть уникальными (неповторяющимися)!");
  }

  const { bulls, cows } = scoreBullsCows(state.secret, guess);
  state.attempts.push({ guess, bulls, cows });

  if (bulls === state.digits) {
    state.status = "won";
    return {
      bulls,
      cows,
      message: `🏆 Точно в цель! Число **${state.secret}** отгадано за ${state.attempts.length} попыток!`,
    };
  }

  if (state.attempts.length >= state.maxAttempts) {
    state.status = "lost";
    return {
      bulls,
      cows,
      message: `💀 Попытки исчерпаны! Загаданное число: **${state.secret}**.`,
    };
  }

  return {
    bulls,
    cows,
    message: `Ход ${state.attempts.length}/${state.maxAttempts}: \`${guess}\` → 🐂 Быки: **${bulls}**, 🐄 Коровы: **${cows}**`,
  };
}

export function renderBullsAndCows(state: BullsAndCowsState): string {
  const history = state.attempts.map(
    (a, idx) => `${idx + 1}. \`${a.guess}\` — 🐂 ${a.bulls} | 🐄 ${a.cows}`
  );
  return [
    `**Быки и коровы (${state.digits} цифры)** | Попытки: ${state.attempts.length}/${state.maxAttempts}`,
    "Бык = цифра на своём месте, Корова = цифра есть, но на другом месте.",
    history.length ? history.join("\n") : "_Пока нет попыток._",
    state.status === "won"
      ? `🏆 Победа! Число: **${state.secret}**`
      : state.status === "lost"
        ? `💀 Поражение! Было загадано: **${state.secret}**`
        : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function publicBullsSummary(
  state: BullsAndCowsState
): Record<string, unknown> {
  return {
    kind: state.kind,
    digits: state.digits,
    attempts: state.attempts,
    maxAttempts: state.maxAttempts,
    status: state.status,
    ...(state.status !== "playing" ? { secret: state.secret } : {}),
  };
}
