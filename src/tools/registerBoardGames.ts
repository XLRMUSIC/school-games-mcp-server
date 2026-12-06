import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { GameStore } from "../store/gameStore.js";
import { errResult } from "../store/types.js";
import { createBattleship, shootBattleship } from "../games/battleship.js";
import { createBoardGame, playBoardMove } from "../games/board.js";
import {
  createChessGame,
  getChessLegalMoves,
  playChessMove,
} from "../games/chessGame.js";
import { createBlackjack, playBlackjackAction } from "../games/blackjack.js";
import { createMinesweeper, playMinesweeperAction } from "../games/minesweeper.js";
import { formatGameOutput } from "./registerCommon.js";

export function registerBoardGameTools(server: McpServer, store: GameStore): void {
  // 1. Battleship
  server.registerTool(
    "battleship_start",
    {
      title: "Начать Морской бой 10×10",
      description:
        "Создаёт новую партию в Морской бой 10×10. Автоматически расставляет 10 кораблей игроку и скрытый флот противнику.",
      inputSchema: z
        .object({
          ai_mode: z
            .enum(["server", "chatgpt"])
            .default("server")
            .describe("'server' — бот стреляет сам в ответ сразу; 'chatgpt' — ChatGPT сам выбирает координаты ответного выстрела."),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ ai_mode }) => {
      const state = createBattleship({ aiMode: ai_mode });
      const id = store.createSession(state);
      return formatGameOutput(id, state, "⚓ Новая партия в Морской бой началась!");
    }
  );

  server.registerTool(
    "battleship_move",
    {
      title: "Выстрел в Морском бое",
      description:
        "Делает выстрел по координате A1–J10 в Морском бое. В режиме server бот отвечает автоматически при промахе игрока.",
      inputSchema: z
        .object({
          game_id: z.string().min(3).describe("ID партии (bs-...)"),
          coord: z.string().min(2).max(3).describe("Координата выстрела от A1 до J10 (например, E5)"),
          actor: z
            .enum(["player", "ai"])
            .default("player")
            .describe("Кто стреляет: 'player' (игрок) или 'ai' (в режиме chatgpt)"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ game_id, coord, actor }) => {
      const session = store.getSession(game_id);
      if (!session || session.state.kind !== "battleship") {
        return errResult(`Партия Морского боя "${game_id}" не найдена.`);
      }
      try {
        const res = shootBattleship(session.state, coord, actor);
        store.saveSession(session.id, session.state);
        return formatGameOutput(session.id, session.state, res.message);
      } catch (err) {
        return errResult((err as Error).message);
      }
    }
  );

  // 2. Tic-Tac-Toe & Gomoku
  server.registerTool(
    "board_start",
    {
      title: "Начать Крестики-нолики или Гомоку",
      description:
        "Запускает Крестики-нолики (3×3, 3 в ряд) или Гомоку (10×10 или 15×15, 5 в ряд) против встроенного бота или ChatGPT.",
      inputSchema: z
        .object({
          variant: z.enum(["tictactoe", "gomoku"]).default("gomoku").describe("tictactoe (3×3) или gomoku (5 в ряд)"),
          size: z.number().int().min(3).max(15).default(10).describe("Размер поля для Гомоку (6..15, по умолчанию 10)"),
          opponent: z.enum(["bot", "chatgpt"]).default("bot").describe("'bot' — серверный бот ходит сразу; 'chatgpt' — ходит сам ChatGPT"),
          player_symbol: z.enum(["X", "O"]).default("X").describe("Символ игрока (X ходит первым)"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ variant, size, opponent, player_symbol }) => {
      const state = createBoardGame({ variant, size, opponent, playerSymbol: player_symbol });
      const id = store.createSession(state);
      return formatGameOutput(id, state, "⭕❌ Поле готово!");
    }
  );

  server.registerTool(
    "board_move",
    {
      title: "Ход в Крестики-нолики / Гомоку",
      description: "Ставит X или O на клетку вида A1, E5, J10.",
      inputSchema: z
        .object({
          game_id: z.string().min(3).describe("ID партии (bd-...)"),
          coord: z.string().min(2).max(3).describe("Координата клетки (например, E5)"),
          actor: z.enum(["player", "ai"]).default("player").describe("'player' или 'ai' (если opponent='chatgpt')"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ game_id, coord, actor }) => {
      const session = store.getSession(game_id);
      if (!session || session.state.kind !== "board") {
        return errResult(`Партия "${game_id}" не найдена.`);
      }
      try {
        const res = playBoardMove(session.state, coord, actor);
        store.saveSession(session.id, session.state);
        return formatGameOutput(session.id, session.state, res.message);
      } catch (err) {
        return errResult((err as Error).message);
      }
    }
  );

  // 3. Chess
  server.registerTool(
    "chess_start",
    {
      title: "Начать Шахматы",
      description:
        "Создаёт шахматную партию с полной проверкой правил. Можно играть против встроенного движка или против самого ChatGPT.",
      inputSchema: z
        .object({
          player_color: z.enum(["w", "b"]).default("w").describe("'w' (белые) или 'b' (чёрные)"),
          opponent: z.enum(["bot", "chatgpt"]).default("chatgpt").describe("'chatgpt' — ChatGPT сам делает ходы; 'bot' — встроенный движок"),
          difficulty: z.enum(["casual", "medium"]).default("medium").describe("Сложность встроенного бота"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ player_color, opponent, difficulty }) => {
      const state = createChessGame({ playerColor: player_color, opponent, difficulty });
      const id = store.createSession(state);
      return formatGameOutput(id, state, "♟️ Шахматная партия началась!");
    }
  );

  server.registerTool(
    "chess_move",
    {
      title: "Сделать шахматный ход",
      description:
        "Делает ход в нотации SAN (e4, Nf3, O-O) или UCI (e2e4, e7e8q). Сервер проверяет легальность хода.",
      inputSchema: z
        .object({
          game_id: z.string().min(3).describe("ID партии (ch-...)"),
          move: z.string().min(2).max(7).describe("Ход в SAN или UCI (например, e4, Nf3, e2e4)"),
          actor: z.enum(["player", "ai"]).default("player").describe("'player' или 'ai' (в режиме opponent='chatgpt')"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ game_id, move, actor }) => {
      const session = store.getSession(game_id);
      if (!session || session.state.kind !== "chess") {
        return errResult(`Шахматная партия "${game_id}" не найдена.`);
      }
      try {
        const res = playChessMove(session.state, move, actor);
        store.saveSession(session.id, session.state);
        const banner = res.aiMoveSan
          ? `Ход: **${res.playerMoveSan}** | Ответ бота: **${res.aiMoveSan}**`
          : `Сделан ход: **${res.playerMoveSan}**`;
        return formatGameOutput(session.id, session.state, banner);
      } catch (err) {
        return errResult((err as Error).message);
      }
    }
  );

  server.registerTool(
    "chess_legal_moves",
    {
      title: "Легальные ходы в шахматах",
      description: "Возвращает список всех разрешённых в текущей позиции шахматных ходов.",
      inputSchema: z
        .object({
          game_id: z.string().min(3).describe("ID шахматной партии (ch-...)"),
        })
        .strict(),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ game_id }) => {
      const session = store.getSession(game_id);
      if (!session || session.state.kind !== "chess") {
        return errResult(`Шахматная партия "${game_id}" не найдена.`);
      }
      const moves = getChessLegalMoves(session.state);
      return {
        content: [
          {
            type: "text" as const,
            text: `Доступные ходы (${moves.length}): \`${moves.join(", ")}\``,
          },
        ],
        structuredContent: { game_id: session.id, legalMoves: moves },
      };
    }
  );

  // 4. Blackjack
  server.registerTool(
    "blackjack_start",
    {
      title: "Начать Блэкджек (21 очко)",
      description: "Открывает стол Блэкджека со стартовым банком фишек (1000 🪙).",
      inputSchema: z
        .object({
          initial_bet: z
            .number()
            .int()
            .min(10)
            .max(1000)
            .optional()
            .describe("Опционально сразу поставить фишки на первую раздачу (10..1000)"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ initial_bet }) => {
      const state = createBlackjack(1000);
      let banner = "🃏 Стол Блэкджека открыт! Банк: 1000 🪙.";
      if (initial_bet !== undefined) {
        banner = playBlackjackAction(state, { action: "bet", amount: initial_bet }).message;
      }
      const id = store.createSession(state);
      return formatGameOutput(id, state, banner);
    }
  );

  server.registerTool(
    "blackjack_action",
    {
      title: "Действие в Блэкджеке",
      description: "Сделать ставку (bet), взять карту (hit), остановиться (stand) или удвоить ставку (double).",
      inputSchema: z
        .object({
          game_id: z.string().min(3).describe("ID стола (bj-...)"),
          action: z.enum(["bet", "hit", "stand", "double"]).describe("Действие"),
          amount: z.number().int().min(10).optional().describe("Размер ставки (только для action='bet')"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ game_id, action, amount }) => {
      const session = store.getSession(game_id);
      if (!session || session.state.kind !== "blackjack") {
        return errResult(`Стол Блэкджека "${game_id}" не найден.`);
      }
      try {
        const res =
          action === "bet"
            ? playBlackjackAction(session.state, { action: "bet", amount: amount ?? 50 })
            : playBlackjackAction(session.state, { action });
        store.saveSession(session.id, session.state);
        return formatGameOutput(session.id, session.state, res.message);
      } catch (err) {
        return errResult((err as Error).message);
      }
    }
  );

  // 5. Minesweeper
  server.registerTool(
    "minesweeper_start",
    {
      title: "Начать Сапёр",
      description: "Запускает Сапёр (easy 8×8, medium 10×10, hard 12×12). Первый клик всегда безопасный!",
      inputSchema: z
        .object({
          difficulty: z.enum(["easy", "medium", "hard"]).default("easy").describe("Сложность поля"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ difficulty }) => {
      const state = createMinesweeper(difficulty);
      const id = store.createSession(state);
      return formatGameOutput(id, state, "💣 Поле Сапёра создано! Открывай любую клетку (например, D4).");
    }
  );

  server.registerTool(
    "minesweeper_action",
    {
      title: "Ход в Сапёре",
      description: "Открыть клетку (reveal), поставить/снять флаг (flag) или открыть соседей вокруг цифры (chord).",
      inputSchema: z
        .object({
          game_id: z.string().min(3).describe("ID игры Сапёр (ms-...)"),
          action: z.enum(["reveal", "flag", "chord"]).default("reveal").describe("Действие"),
          coord: z.string().min(2).max(3).describe("Координата клетки (например, D4)"),
        })
        .strict(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ game_id, action, coord }) => {
      const session = store.getSession(game_id);
      if (!session || session.state.kind !== "minesweeper") {
        return errResult(`Игра Сапёр "${game_id}" не найдена.`);
      }
      try {
        const res = playMinesweeperAction(session.state, action, coord);
        store.saveSession(session.id, session.state);
        return formatGameOutput(session.id, session.state, res.message);
      } catch (err) {
        return errResult((err as Error).message);
      }
    }
  );
}
