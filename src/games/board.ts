import { formatCoord, parseCoord, type BoardGameState } from "../store/types.js";

export function createBoardGame(options: {
  variant?: "tictactoe" | "gomoku";
  size?: number;
  opponent?: "bot" | "chatgpt";
  playerSymbol?: "X" | "O";
} = {}): BoardGameState {
  const variant = options.variant ?? "gomoku";
  const size =
    variant === "tictactoe"
      ? 3
      : Math.min(15, Math.max(6, options.size ?? 10));
  const winLength = variant === "tictactoe" ? 3 : 5;
  const playerSymbol = options.playerSymbol ?? "X";
  const aiSymbol = playerSymbol === "X" ? "O" : "X";

  const state: BoardGameState = {
    kind: "board",
    variant,
    size,
    winLength,
    opponent: options.opponent ?? "bot",
    playerSymbol,
    aiSymbol,
    grid: ".".repeat(size * size),
    turn: playerSymbol === "X" ? "player" : "ai",
    status: "playing",
  };

  if (state.turn === "ai" && state.opponent === "bot") {
    const botIdx = chooseBestMove(state);
    state.grid = setCell(state.grid, botIdx, state.aiSymbol);
    state.turn = "player";
    const r = Math.floor(botIdx / state.size);
    const c = botIdx % state.size;
    state.lastMove = `Бот: ${formatCoord(r, c)}`;
  }

  return state;
}

function setCell(grid: string, idx: number, ch: string): string {
  return grid.slice(0, idx) + ch + grid.slice(idx + 1);
}

function checkWinner(
  grid: string,
  size: number,
  winLength: number,
  symbol: "X" | "O"
): boolean {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r * size + c] !== symbol) continue;
      for (const [dr, dc] of dirs) {
        let count = 1;
        for (let k = 1; k < winLength; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (
            nr < 0 ||
            nr >= size ||
            nc < 0 ||
            nc >= size ||
            grid[nr * size + nc] !== symbol
          ) {
            break;
          }
          count++;
        }
        if (count >= winLength) return true;
      }
    }
  }
  return false;
}

function minimax3x3(
  grid: string,
  isMax: boolean,
  aiSym: "X" | "O",
  plSym: "X" | "O",
  depth: number
): number {
  if (checkWinner(grid, 3, 3, aiSym)) return 10 - depth;
  if (checkWinner(grid, 3, 3, plSym)) return depth - 10;
  if (!grid.includes(".")) return 0;

  let best = isMax ? -Infinity : Infinity;
  for (let i = 0; i < 9; i++) {
    if (grid[i] !== ".") continue;
    const next = setCell(grid, i, isMax ? aiSym : plSym);
    const score = minimax3x3(next, !isMax, aiSym, plSym, depth + 1);
    best = isMax ? Math.max(best, score) : Math.min(best, score);
  }
  return best;
}

function scoreGomokuCell(
  grid: string,
  size: number,
  winLength: number,
  r: number,
  c: number,
  symbol: "X" | "O"
): number {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  let total = 0;
  for (const [dr, dc] of dirs) {
    let run = 1;
    let openEnds = 0;
    for (const sign of [1, -1]) {
      let step = 1;
      while (step < winLength) {
        const nr = r + dr * step * sign;
        const nc = c + dc * step * sign;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) break;
        const cell = grid[nr * size + nc];
        if (cell === symbol) {
          run++;
          step++;
        } else {
          if (cell === ".") openEnds++;
          break;
        }
      }
    }
    if (run >= winLength) total += 100000;
    else if (run === 4) total += openEnds === 2 ? 15000 : 2500;
    else if (run === 3) total += openEnds === 2 ? 1200 : 200;
    else if (run === 2) total += openEnds === 2 ? 90 : 20;
    else total += openEnds * 3;
  }
  return total;
}

function chooseBestMove(state: BoardGameState): number {
  const { size, winLength, grid, aiSymbol, playerSymbol } = state;

  if (size === 3) {
    let bestScore = -Infinity;
    let bestIdx = grid.indexOf(".");
    for (let i = 0; i < 9; i++) {
      if (grid[i] !== ".") continue;
      const score = minimax3x3(
        setCell(grid, i, aiSymbol),
        false,
        aiSymbol,
        playerSymbol,
        0
      );
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  // Gomoku heuristic: consider cells within 2 steps of existing stones (or center)
  const center = Math.floor(size / 2);
  if (!grid.includes("X") && !grid.includes("O")) {
    return center * size + center;
  }

  let bestScore = -1;
  let bestIdx = grid.indexOf(".");
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const idx = r * size + c;
      if (grid[idx] !== ".") continue;
      const atk = scoreGomokuCell(grid, size, winLength, r, c, aiSymbol);
      const def = scoreGomokuCell(grid, size, winLength, r, c, playerSymbol);
      const centerBonus = Math.max(0, size - (Math.abs(r - center) + Math.abs(c - center)));
      const score = Math.max(atk * 1.1, def) + centerBonus * 0.5;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    }
  }
  return bestIdx;
}

export function playBoardMove(
  state: BoardGameState,
  coordStr: string,
  actor: "player" | "ai" = "player"
): { message: string } {
  if (state.status !== "playing") {
    throw new Error("Партия уже завершена. Начни новую игру.");
  }

  const coord = parseCoord(coordStr, state.size, state.size);
  if (!coord) {
    const maxCol = String.fromCharCode(64 + state.size);
    throw new Error(
      `Неверная координата "${coordStr}". Диапазон: A1–${maxCol}${state.size}.`
    );
  }

  const idx = coord.row * state.size + coord.col;
  if (state.grid[idx] !== ".") {
    throw new Error(`Клетка ${formatCoord(coord.row, coord.col)} уже занята.`);
  }

  if (actor === "ai") {
    if (state.turn !== "ai") {
      throw new Error("Сейчас ход игрока, а не ИИ.");
    }
    state.grid = setCell(state.grid, idx, state.aiSymbol);
    const label = formatCoord(coord.row, coord.col);
    state.lastMove = `ИИ (${state.aiSymbol}): ${label}`;
    if (checkWinner(state.grid, state.size, state.winLength, state.aiSymbol)) {
      state.status = "ai_won";
      return { message: `${state.lastMove} — ИИ победил!` };
    }
    if (!state.grid.includes(".")) {
      state.status = "draw";
      return { message: `${state.lastMove} — Ничья!` };
    }
    state.turn = "player";
    return { message: `${state.lastMove}. Твой ход!` };
  }

  if (state.turn !== "player") {
    throw new Error("Сейчас ход ИИ! Передай actor='ai' для хода ChatGPT.");
  }

  state.grid = setCell(state.grid, idx, state.playerSymbol);
  const label = formatCoord(coord.row, coord.col);
  state.lastMove = `Ты (${state.playerSymbol}): ${label}`;

  if (checkWinner(state.grid, state.size, state.winLength, state.playerSymbol)) {
    state.status = "player_won";
    return { message: `${state.lastMove} — 🏆 Победа!` };
  }
  if (!state.grid.includes(".")) {
    state.status = "draw";
    return { message: `${state.lastMove} — 🤝 Ничья!` };
  }

  if (state.opponent === "chatgpt") {
    state.turn = "ai";
    return { message: `${state.lastMove}. Теперь ход ChatGPT.` };
  }

  // Bot immediate move
  const botIdx = chooseBestMove(state);
  state.grid = setCell(state.grid, botIdx, state.aiSymbol);
  const br = Math.floor(botIdx / state.size);
  const bc = botIdx % state.size;
  const botLabel = formatCoord(br, bc);
  state.lastMove = `Ты: ${label} | Бот: ${botLabel}`;

  if (checkWinner(state.grid, state.size, state.winLength, state.aiSymbol)) {
    state.status = "ai_won";
    return { message: `${state.lastMove} — Бот собрал линию и победил!` };
  }
  if (!state.grid.includes(".")) {
    state.status = "draw";
    return { message: `${state.lastMove} — 🤝 Ничья!` };
  }
  state.turn = "player";
  return { message: state.lastMove };
}

export function renderBoardGame(state: BoardGameState): string {
  const cols = Array.from({ length: state.size }, (_, i) =>
    String.fromCharCode(65 + i)
  );
  const lines: string[] = [`   ${cols.join(" ")}`];
  for (let r = 0; r < state.size; r++) {
    const rowNum = String(r + 1).padStart(2, " ");
    const rowCells: string[] = [];
    for (let c = 0; c < state.size; c++) {
      const ch = state.grid[r * state.size + c];
      rowCells.push(ch === "." ? "·" : ch);
    }
    lines.push(`${rowNum} ${rowCells.join(" ")}`);
  }

  const title =
    state.variant === "tictactoe"
      ? "Крестики-нолики 3×3"
      : `Гомоку ${state.size}×${state.size} (${state.winLength} в ряд)`;
  const statusText =
    state.status === "playing"
      ? state.turn === "player"
        ? `Твой ход (${state.playerSymbol})`
        : `Ход ИИ (${state.aiSymbol})`
      : state.status === "player_won"
        ? "🏆 Ты победил!"
        : state.status === "ai_won"
          ? "🤖 Победил ИИ!"
          : "🤝 Ничья!";

  return [
    `**${title}** | ${statusText}`,
    state.lastMove ? `> ${state.lastMove}` : "",
    "```",
    ...lines,
    "```",
  ]
    .filter(Boolean)
    .join("\n");
}
