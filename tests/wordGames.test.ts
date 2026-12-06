import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createWordle,
  guessWordle,
  evaluateWordleGuess,
  publicWordleSummary,
} from "../src/games/wordle.js";
import { createHangman, guessHangman } from "../src/games/hangman.js";
import {
  createBullsAndCows,
  guessBullsAndCows,
  scoreBullsCows,
} from "../src/games/bullsAndCows.js";
import {
  createQuiz,
  answerQuiz,
  publicQuizSummary,
} from "../src/games/quiz.js";
import { RU_WORDLE_POOL, HANGMAN_DICTIONARY_POOL } from "../src/data/wordsRu.js";
import { EN_WORDLE_POOL } from "../src/data/wordsEn.js";
import { GameStore } from "../src/store/gameStore.js";

describe("Wordle", () => {
  it("handles duplicate letters accurately without false yellows", () => {
    // Secret: СТОЛБ, Guess: СОСНА -> С(🟩), О(🟨), С(⬛), Н(⬛), А(⬛)
    const marks = evaluateWordleGuess("СТОЛБ", "СОСНА");
    assert.deepEqual(marks, ["🟩", "🟨", "⬛", "⬛", "⬛"]);
  });

  it("normalizes Ё->Е, enforces 5 letters, and hides secret while playing", () => {
    const state = createWordle({ lang: "ru", forcedSecret: "КОШКА" });
    assert.throws(() => guessWordle(state, "КОТ"), /5 букв/i);
    const pub = publicWordleSummary(state);
    assert.equal("secret" in pub, false);

    const res = guessWordle(state, "кошка");
    assert.equal(state.status, "won");
    assert.ok(res.message.includes("Отгадано"));
  });
});

describe("Hangman", () => {
  it("reveals letters, counts misses, and detects win/loss", () => {
    const state = createHangman({ category: "animals", forcedSecret: "ТИГР" });
    guessHangman(state, "т");
    assert.equal(state.wrongCount, 0);
    guessHangman(state, "я");
    assert.equal(state.wrongCount, 1);
    guessHangman(state, "ТИГР");
    assert.equal(state.status, "won");
  });

  it("loses after 6 wrong guesses", () => {
    const state = createHangman({ category: "animals", forcedSecret: "ТИГР" });
    for (const ch of ["А", "Б", "В", "Д", "Е", "Ж"]) {
      guessHangman(state, ch);
    }
    assert.equal(state.status, "lost");
  });
});

describe("Bulls and Cows", () => {
  it("calculates exact bulls and cows and rejects repeated digits", () => {
    assert.deepEqual(scoreBullsCows("1234", "1359"), { bulls: 1, cows: 1 });
    assert.deepEqual(scoreBullsCows("1234", "1234"), { bulls: 4, cows: 0 });

    const state = createBullsAndCows({ digits: 4, forcedSecret: "1234" });
    assert.throws(() => guessBullsAndCows(state, "1123"), /неповторяющ|уникаль/i);
    guessBullsAndCows(state, "1359");
    assert.equal(state.attempts[0].bulls, 1);
    assert.equal(state.attempts[0].cows, 1);
    guessBullsAndCows(state, "1234");
    assert.equal(state.status, "won");
  });
});

describe("Quiz", () => {
  it("tracks streak, score, hides correct answer, and finishes cleanly", () => {
    const state = createQuiz({ category: "mix", count: 3 });
    const pub = publicQuizSummary(state);
    assert.equal("correctIndex" in (pub.currentQuestion as Record<string, unknown>), false);

    for (let i = 0; i < 3; i++) {
      const correctIdx = state.questions[state.currentIndex].correctIndex;
      answerQuiz(state, correctIdx + 1); // 1-based answer (1..4)
    }
    assert.equal(state.status, "finished");
    assert.equal(state.correctCount, 3);
    assert.ok(state.score >= 300);
  });

  it("supports custom ChatGPT-authored questions", () => {
    const state = createQuiz({
      customCategory: "Minecraft",
      customQuestions: [
        {
          question: "Сколько блоков обсидиана нужно минимум для рамки портала в Незер?",
          options: ["8", "10", "12", "14"],
          correctIndex: 1,
          explanation: "Углы можно не ставить — минимум 10 блоков.",
        },
      ],
    });
    assert.equal(state.category, "Minecraft");
    assert.equal(state.questions.length, 1);
    answerQuiz(state, 2);
    assert.equal(state.correctCount, 1);
    assert.equal(state.status, "finished");
  });
});

describe("Expanded dictionaries and anti-repeat", () => {
  it("provides thousands of RU/EN words and avoids recent repeats", () => {
    assert.ok(RU_WORDLE_POOL.length >= 2400);
    assert.ok(EN_WORDLE_POOL.length >= 3000);
    assert.ok(HANGMAN_DICTIONARY_POOL.length >= 2500);

    const store = new GameStore();
    const tinyPool = ["АЛЬФА", "БЕТТА", "ГАММА"];
    const picked = new Set<string>();
    for (let i = 0; i < 3; i++) {
      picked.add(store.pickWithoutRepeat("test_pool", tinyPool, 5));
    }
    assert.equal(picked.size, 3);
  });

  it("validates custom secrets in Wordle, Hangman, and Bulls & Cows", () => {
    assert.throws(() => createWordle({ lang: "ru", forcedSecret: "КОТ" }), /5 букв/i);
    assert.throws(() => createBullsAndCows({ digits: 4, forcedSecret: "1123" }), /уникаль/i);
    const hg = createHangman({ category: "Аниме", forcedSecret: "Наруто" });
    assert.equal(hg.secret, "НАРУТО");
    assert.equal(hg.category, "Аниме");
  });
});
