import { formatCoord, parseCoord, type MinesweeperState } from "../store/types.js";

const CONFIGS = {
  easy: { rows: 8, cols: 8, mines: 10 },
  medium: { rows: 10, cols: 10, mines: 18 },
  hard: { rows: 12, cols: 12, mines: 28 },
} as const;

const NUM_EMOJI = ["⬜", "1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣"];

export function createMinesweeper(
  difficulty: "easy" | "medium" | "hard" = "easy"
): MinesweeperState {
  const cfg = CONFIGS[difficulty];
  const empty = "0".repeat(cfg.rows * cfg.cols);
  return {
    kind: "minesweeper",
    difficulty,
    rows: cfg.rows,
    cols: cfg.cols,
    mineCount: cfg.mines,
    initialized: false,
    mines: empty,
    revealed: empty,
    flagged: empty,
    status: "playing",
    moves: 0,
  };
}

function setBit(str: string, idx: number, bit: "0" | "1"): string {
  return str.slice(0, idx) + bit + str.slice(idx + 1);
}

function neighbors(rows: number, cols: number, r: number, c: number): number[] {
  const res: number[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        res.push(nr * cols + nc);
      }
    }
  }
  return res;
}

function countAdjacentMines(state: MinesweeperState, idx: number): number {
  const r = Math.floor(idx / state.cols);
  const c = idx % state.cols;
  let count = 0;
  for (const n of neighbors(state.rows, state.cols, r, c)) {
    if (state.mines[n] === "1") count++;
  }
  return count;
}

function placeMinesSafely(state: MinesweeperState, safeIdx: number): void {
  const safeR = Math.floor(safeIdx / state.cols);
  const safeC = safeIdx % state.cols;
  const protectedCells = new Set<number>([
    safeIdx,
    ...neighbors(state.rows, state.cols, safeR, safeC),
  ]);

  const total = state.rows * state.cols;
  const candidates: number[] = [];
  for (let i = 0; i < total; i++) {
    if (!protectedCells.has(i)) candidates.push(i);
  }
  // Fallback if board is super small
  if (candidates.length < state.mineCount) {
    for (let i = 0; i < total; i++) {
      if (i !== safeIdx && !candidates.includes(i)) candidates.push(i);
    }
  }

  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  const mineArr = Array(total).fill("0");
  for (let i = 0; i < state.mineCount; i++) {
    mineArr[candidates[i]] = "1";
  }
  state.mines = mineArr.join("");
  state.initialized = true;
}

function floodReveal(state: MinesweeperState, startIdx: number): void {
  const queue = [startIdx];
  const visited = new Set<number>();

  while (queue.length > 0) {
    const idx = queue.shift()!;
    if (visited.has(idx)) continue;
    visited.add(idx);
    if (state.flagged[idx] === "1") continue;
    state.revealed = setBit(state.revealed, idx, "1");
    if (countAdjacentMines(state, idx) === 0) {
      const r = Math.floor(idx / state.cols);
      const c = idx % state.cols;
      for (const n of neighbors(state.rows, state.cols, r, c)) {
        if (state.revealed[n] === "0" && state.mines[n] === "0") {
          queue.push(n);
        }
      }
    }
  }
}

function checkWin(state: MinesweeperState): boolean {
  for (let i = 0; i < state.rows * state.cols; i++) {
    if (state.mines[i] === "0" && state.revealed[i] === "0") {
      return false;
    }
  }
  return true;
}

export function playMinesweeperAction(
  state: MinesweeperState,
  action: "reveal" | "flag" | "chord",
  coordStr: string
): { message: string } {
  if (state.status !== "playing") {
    throw new Error("Игра в Сапёр уже завершена. Начни новую!");
  }

  const coord = parseCoord(coordStr, state.rows, state.cols);
  if (!coord) {
    const maxCol = String.fromCharCode(64 + state.cols);
    throw new Error(
      `Неверная координата "${coordStr}". Диапазон: A1–${maxCol}${state.rows}.`
    );
  }
  const idx = coord.row * state.cols + coord.col;
  const label = formatCoord(coord.row, coord.col);

  if (action === "flag") {
    if (state.revealed[idx] === "1") {
      throw new Error(`Клетка ${label} уже открыта — флаг не нужен.`);
    }
    const next = state.flagged[idx] === "1" ? "0" : "1";
    state.flagged = setBit(state.flagged, idx, next);
    return {
      message: next === "1" ? `🚩 Флаг поставлен на ${label}.` : `Флаг снят с ${label}.`,
    };
  }

  if (action === "chord") {
    if (state.revealed[idx] !== "1") {
      throw new Error(`Клетка ${label} ещё не открыта для chord.`);
    }
    const adjMines = countAdjacentMines(state, idx);
    const nbs = neighbors(state.rows, state.cols, coord.row, coord.col);
    const adjFlags = nbs.filter((n) => state.flagged[n] === "1").length;
    if (adjFlags !== adjMines) {
      throw new Error(
        `Вокруг ${label} стоит ${adjFlags} флагов, а нужно ${adjMines}.`
      );
    }
    state.moves++;
    for (const n of nbs) {
      if (state.flagged[n] === "1" || state.revealed[n] === "1") continue;
      if (state.mines[n] === "1") {
        state.revealed = setBit(state.revealed, n, "1");
        state.status = "lost";
        return { message: `💥 БАБАХ! Вокруг ${label} была неверная расстановка флагов.` };
      }
      floodReveal(state, n);
    }
    if (checkWin(state)) {
      state.status = "won";
      return { message: "🏆 Все безопасные клетки открыты! Победа!" };
    }
    return { message: `Открыты безопасные соседи вокруг ${label}.` };
  }

  // reveal
  if (state.flagged[idx] === "1") {
    throw new Error(`На ${label} стоит флаг. Сначала сними его.`);
  }
  if (state.revealed[idx] === "1") {
    throw new Error(`Клетка ${label} уже открыта.`);
  }

  if (!state.initialized) {
    placeMinesSafely(state, idx);
  }
  state.moves++;

  if (state.mines[idx] === "1") {
    state.revealed = setBit(state.revealed, idx, "1");
    state.status = "lost";
    return { message: `💥 БАБАХ на ${label}! Ты подорвался на мине.` };
  }

  floodReveal(state, idx);
  if (checkWin(state)) {
    state.status = "won";
    return { message: `🏆 Победа! Поле ${state.rows}×${state.cols} разминировано за ${state.moves} ходов!` };
  }
  return { message: `Клетка ${label} открыта чисто.` };
}

export function renderMinesweeper(state: MinesweeperState): string {
  let flagCount = 0;
  for (const ch of state.flagged) if (ch === "1") flagCount++;

  const cols = Array.from({ length: state.cols }, (_, i) =>
    String.fromCharCode(65 + i)
  );
  const lines: string[] = [`   ${cols.join(" ")}`];

  for (let r = 0; r < state.rows; r++) {
    const rowLabel = String(r + 1).padStart(2, " ");
    const rowCells: string[] = [];
    for (let c = 0; c < state.cols; c++) {
      const idx = r * state.cols + c;
      if (state.status === "lost" && state.mines[idx] === "1") {
        rowCells.push("💣");
      } else if (state.revealed[idx] === "1") {
        const cnt = countAdjacentMines(state, idx);
        rowCells.push(NUM_EMOJI[cnt]);
      } else if (state.flagged[idx] === "1") {
        rowCells.push("🚩");
      } else {
        rowCells.push("🟦");
      }
    }
    lines.push(`${rowLabel} ${rowCells.join("")}`);
  }

  return [
    `**Сапёр (${state.difficulty})** | Мины: ${state.mineCount} | Флаги: ${flagCount} | Статус: ${
      state.status === "playing"
        ? "В процессе"
        : state.status === "won"
          ? "🏆 Победа!"
          : "💥 Взрыв!"
    }`,
    "```",
    ...lines,
    "```",
  ].join("\n");
}

export function publicMinesweeperSummary(
  state: MinesweeperState
): Record<string, unknown> {
  return {
    kind: state.kind,
    difficulty: state.difficulty,
    rows: state.rows,
    cols: state.cols,
    mineCount: state.mineCount,
    status: state.status,
    moves: state.moves,
  };
}
