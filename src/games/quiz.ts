import { QUIZ_BANK } from "../data/quizBank.js";
import type { QuizQuestionItem, QuizState } from "../store/types.js";

export interface CustomQuizInputItem {
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation?: string;
}

export function createQuiz(options: {
  category?: "mix" | "games" | "it" | "movies" | "science";
  count?: number;
  customCategory?: string;
  customQuestions?: CustomQuizInputItem[];
  pickQuestion?: (pool: readonly QuizQuestionItem[]) => QuizQuestionItem;
} = {}): QuizState {
  if (options.customQuestions && options.customQuestions.length > 0) {
    const questions: QuizQuestionItem[] = options.customQuestions.map((q, i) => ({
      id: `custom-${i + 1}`,
      category: options.customCategory?.trim() || "От ChatGPT",
      question: q.question,
      options: q.options,
      correctIndex: Math.min(3, Math.max(0, Math.floor(q.correctIndex))),
      explanation: q.explanation?.trim() || "",
    }));
    return {
      kind: "quiz",
      category: options.customCategory?.trim() || "От ChatGPT",
      questions,
      currentIndex: 0,
      score: 0,
      streak: 0,
      bestStreak: 0,
      correctCount: 0,
      status: "playing",
    };
  }

  const category = options.category ?? "mix";
  const pool =
    category === "mix"
      ? [...QUIZ_BANK]
      : QUIZ_BANK.filter((q) => q.category === category);

  const count = Math.min(pool.length, Math.max(1, options.count ?? 5));
  let selected: QuizQuestionItem[];

  if (options.pickQuestion) {
    const chosen: QuizQuestionItem[] = [];
    const chosenIds = new Set<string>();
    for (let i = 0; i < count; i++) {
      const remaining = pool.filter((q) => !chosenIds.has(q.id));
      const item = options.pickQuestion(remaining);
      chosen.push(item);
      chosenIds.add(item.id);
    }
    selected = chosen;
  } else {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    selected = pool.slice(0, count);
  }

  return {
    kind: "quiz",
    category,
    questions: selected,
    currentIndex: 0,
    score: 0,
    streak: 0,
    bestStreak: 0,
    correctCount: 0,
    status: "playing",
  };
}

export function answerQuiz(
  state: QuizState,
  answerNumber: number
): { correct: boolean; message: string } {
  if (state.status !== "playing") {
    throw new Error("Викторина уже завершена! Запусти новую.");
  }
  const idx = Math.floor(answerNumber) - 1;
  if (idx < 0 || idx > 3) {
    throw new Error("Укажи номер варианта от 1 до 4.");
  }

  const q: QuizQuestionItem = state.questions[state.currentIndex];
  const isCorrect = idx === q.correctIndex;
  let feedback: string;

  if (isCorrect) {
    state.streak++;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    state.correctCount++;
    const bonus = (state.streak - 1) * 25;
    const gained = 100 + bonus;
    state.score += gained;
    feedback = `✅ Верно! +${gained} очков (стрик ×${state.streak}). ${q.explanation}`;
  } else {
    state.streak = 0;
    feedback = `❌ Неверно! Правильный ответ: **${q.correctIndex + 1}) ${q.options[q.correctIndex]}**. ${q.explanation}`;
  }

  state.currentIndex++;
  if (state.currentIndex >= state.questions.length) {
    state.status = "finished";
    feedback += `\n\n🏁 **Итог викторины:** ${state.correctCount}/${state.questions.length} верных, **${state.score} очков**, лучший стрик: ${state.bestStreak}!`;
  }

  return { correct: isCorrect, message: feedback };
}

export function renderQuiz(state: QuizState, lastFeedback?: string): string {
  const lines: string[] = [
    `**Викторина (${state.category})** | Счёт: **${state.score}** | Стрик: 🔥${state.streak}`,
  ];
  if (lastFeedback) lines.push(lastFeedback);

  if (state.status === "playing") {
    const q = state.questions[state.currentIndex];
    lines.push(
      "",
      `**Вопрос ${state.currentIndex + 1}/${state.questions.length}:** ${q.question}`,
      ...q.options.map((opt, idx) => `${idx + 1}. ${opt}`)
    );
  }
  return lines.join("\n");
}

export function publicQuizSummary(state: QuizState): Record<string, unknown> {
  const q =
    state.status === "playing" ? state.questions[state.currentIndex] : null;
  return {
    kind: state.kind,
    category: state.category,
    score: state.score,
    streak: state.streak,
    correctCount: state.correctCount,
    totalQuestions: state.questions.length,
    status: state.status,
    currentQuestion: q
      ? {
          index: state.currentIndex + 1,
          category: q.category,
          question: q.question,
          options: q.options,
        }
      : null,
  };
}
