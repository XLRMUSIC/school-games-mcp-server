import { Chess, type Move } from "chess.js";
import type { ChessGameState } from "../store/types.js";

const PIECE_VALUE: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

const UNICODE_PIECE: Record<string, string> = {
  wp: "♙",
  wn: "♘",
  wb: "♗",
  wr: "♖",
  wq: "♕",
  wk: "♔",
  bp: "♟",
  bn: "♞",
  bb: "♝",
  br: "♜",
  bq: "♛",
  bk: "♚",
};

function evaluateBoard(chess: Chess, perspective: "w" | "b"): number {
  if (chess.isCheckmate()) {
    return chess.turn() === perspective ? -99999 : 99999;
  }
  if (chess.isDraw()) return 0;

  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      const isInnerCenter = r >= 3 && r <= 4 && c >= 3 && c <= 4;
      const isOuterCenter = r >= 2 && r <= 5 && c >= 2 && c <= 5;
      const centerBonus =
        sq.type === "p" || sq.type === "n"
          ? isInnerCenter
            ? 25
            : isOuterCenter
              ? 8
              : 0
          : 0;
      const val = (PIECE_VALUE[sq.type] ?? 0) + centerBonus;
      score += sq.color === perspective ? val : -val;
    }
  }
  return score;
}

function alphaBeta(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  botColor: "w" | "b"
): number {
  if (depth === 0 || chess.isGameOver()) {
    return evaluateBoard(chess, botColor);
  }
  const moves = chess.moves({ verbose: true });
  // Order captures first for better pruning
  moves.sort((a, b) => (b.captured ? 1 : 0) - (a.captured ? 1 : 0));

  if (maximizing) {
    let best = -Infinity;
    for (const m of moves) {
      chess.move(m);
      best = Math.max(best, alphaBeta(chess, depth - 1, alpha, beta, false, botColor));
      chess.undo();
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of moves) {
      chess.move(m);
      best = Math.min(best, alphaBeta(chess, depth - 1, alpha, beta, true, botColor));
      chess.undo();
      beta = Math.min(beta, best);
      if (beta <= alpha) break;
    }
    return best;
  }
}

function pickBotMove(chess: Chess, difficulty: "casual" | "medium"): Move {
  const moves = chess.moves({ verbose: true });
  if (difficulty === "casual") {
    // 50% greedy capture/check, 50% depth-1
    const sharp = moves.filter((m) => m.captured || m.san.includes("+"));
    if (sharp.length > 0 && Math.random() < 0.6) {
      return sharp[Math.floor(Math.random() * sharp.length)];
    }
    if (Math.random() < 0.35) {
      return moves[Math.floor(Math.random() * moves.length)];
    }
  }

  const botColor = chess.turn();
  const depth = difficulty === "medium" ? 2 : 1;
  let bestScore = -Infinity;
  let bestMoves: Move[] = [];

  for (const m of moves) {
    chess.move(m);
    const sc = alphaBeta(chess, depth - 1, -Infinity, Infinity, false, botColor);
    chess.undo();
    if (sc > bestScore) {
      bestScore = sc;
      bestMoves = [m];
    } else if (sc === bestScore) {
      bestMoves.push(m);
    }
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

function updateGameOverStatus(chess: Chess, state: ChessGameState): void {
  if (!chess.isGameOver()) return;
  if (chess.isCheckmate()) {
    const winner = chess.turn() === "w" ? "b" : "w";
    state.status = winner === state.playerColor ? "player_won" : "ai_won";
    state.resultReason = "Мат!";
  } else if (chess.isStalemate()) {
    state.status = "draw";
    state.resultReason = "Пат (ничья)";
  } else if (chess.isThreefoldRepetition()) {
    state.status = "draw";
    state.resultReason = "Ничья (троекратное повторение)";
  } else if (chess.isInsufficientMaterial()) {
    state.status = "draw";
    state.resultReason = "Ничья (недостаточно материала)";
  } else {
    state.status = "draw";
    state.resultReason = "Ничья";
  }
}

export function createChessGame(options: {
  playerColor?: "w" | "b";
  opponent?: "bot" | "chatgpt";
  difficulty?: "casual" | "medium";
} = {}): ChessGameState {
  const chess = new Chess();
  const state: ChessGameState = {
    kind: "chess",
    fen: chess.fen(),
    playerColor: options.playerColor ?? "w",
    opponent: options.opponent ?? "chatgpt",
    difficulty: options.difficulty ?? "medium",
    moveHistory: [],
    status: "playing",
  };

  if (state.playerColor === "b" && state.opponent === "bot") {
    const botMove = pickBotMove(chess, state.difficulty);
    chess.move(botMove);
    state.fen = chess.fen();
    state.moveHistory.push(botMove.san);
  }
  return state;
}

export function playChessMove(
  state: ChessGameState,
  moveStr: string,
  actor: "player" | "ai" = "player"
): { playerMoveSan: string; aiMoveSan?: string } {
  if (state.status !== "playing") {
    throw new Error(`Партия уже завершена (${state.resultReason ?? state.status}).`);
  }
  const chess = new Chess(state.fen);
  const expectedTurn =
    actor === "player" ? state.playerColor : state.playerColor === "w" ? "b" : "w";

  if (chess.turn() !== expectedTurn) {
    throw new Error(
      `Сейчас ход ${chess.turn() === "w" ? "белых" : "чёрных"}, а не ${actor}.`
    );
  }

  let applied: Move;
  try {
    const trimmed = moveStr.trim();
    // Support both SAN (Nf3, O-O) and UCI (e2e4, e7e8q)
    const uciMatch = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/i.exec(trimmed);
    if (uciMatch) {
      applied = chess.move({
        from: uciMatch[1].toLowerCase(),
        to: uciMatch[2].toLowerCase(),
        promotion: uciMatch[3]?.toLowerCase() as "q" | "r" | "b" | "n" | undefined,
      });
    } else {
      applied = chess.move(trimmed);
    }
  } catch {
    const sample = chess.moves().slice(0, 8).join(", ");
    throw new Error(
      `Нелегальный ход "${moveStr}". Примеры доступных ходов: ${sample}`
    );
  }

  state.fen = chess.fen();
  state.moveHistory.push(applied.san);
  updateGameOverStatus(chess, state);

  if (actor === "ai" || state.status !== "playing" || state.opponent === "chatgpt") {
    return { playerMoveSan: applied.san };
  }

  const botMove = pickBotMove(chess, state.difficulty);
  chess.move(botMove);
  state.fen = chess.fen();
  state.moveHistory.push(botMove.san);
  updateGameOverStatus(chess, state);

  return { playerMoveSan: applied.san, aiMoveSan: botMove.san };
}

export function getChessLegalMoves(state: ChessGameState): string[] {
  const chess = new Chess(state.fen);
  return chess.moves();
}

export function renderChessBoard(state: ChessGameState): string {
  const chess = new Chess(state.fen);
  const board = chess.board();
  const flip = state.playerColor === "b";
  const rows = flip ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flip ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const lines: string[] = [];
  for (const r of rows) {
    const rank = 8 - r;
    const rowStr = cols
      .map((c) => {
        const sq = board[r][c];
        if (!sq) return (r + c) % 2 === 0 ? "·" : "▪";
        return UNICODE_PIECE[`${sq.color}${sq.type}`];
      })
      .join(" ");
    lines.push(`${rank} ${rowStr}`);
  }
  lines.push(flip ? "  h g f e d c b a" : "  a b c d e f g h");

  const turnText =
    state.status !== "playing"
      ? `Финал: ${state.resultReason ?? state.status}`
      : `Ход: ${chess.turn() === "w" ? "Белые" : "Чёрные"}${chess.isCheck() ? " (ШАХ!)" : ""}`;

  const recentMoves = state.moveHistory.slice(-6).join(" ");
  return [
    `**Шахматы** (ты за ${state.playerColor === "w" ? "Белых" : "Чёрных"}) | ${turnText}`,
    recentMoves ? `Последние ходы: \`${recentMoves}\`` : "",
    "```",
    ...lines,
    "```",
  ]
    .filter(Boolean)
    .join("\n");
}
