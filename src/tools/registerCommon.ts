import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  decodeSaveCode,
  encodeSaveCode,
  type GameStore,
} from "../store/gameStore.js";
import { errResult, okResult, type GameState } from "../store/types.js";
import { publicBattleshipSummary, renderBattleship } from "../games/battleship.js";
import { renderBoardGame } from "../games/board.js";
import { renderChessBoard } from "../games/chessGame.js";
import { publicBlackjackSummary, renderBlackjack } from "../games/blackjack.js";
import { publicMinesweeperSummary, renderMinesweeper } from "../games/minesweeper.js";
import { publicWordleSummary, renderWordle } from "../games/wordle.js";
import { publicHangmanSummary, renderHangman } from "../games/hangman.js";
import { publicBullsSummary, renderBullsAndCows } from "../games/bullsAndCows.js";
import { publicQuizSummary, renderQuiz } from "../games/quiz.js";
import { renderRpgSheet } from "../games/rpg.js";

export function renderAnyGame(state: GameState): string {
  switch (state.kind) {
    case "battleship":
      return renderBattleship(state);
    case "board":
      return renderBoardGame(state);
    case "chess":
      return renderChessBoard(state);
    case "blackjack":
      return renderBlackjack(state);
    case "minesweeper":
      return renderMinesweeper(state);
    case "wordle":
      return renderWordle(state);
    case "hangman":
      return renderHangman(state);
    case "bulls_and_cows":
      return renderBullsAndCows(state);
    case "quiz":
      return renderQuiz(state);
    case "rpg":
      return renderRpgSheet(state);
  }
}

export function publicAnySummary(state: GameState): Record<string, unknown> {
  switch (state.kind) {
    case "battleship":
      return publicBattleshipSummary(state);
    case "blackjack":
      return publicBlackjackSummary(state);
    case "minesweeper":
      return publicMinesweeperSummary(state);
    case "wordle":
      return publicWordleSummary(state);
    case "hangman":
      return publicHangmanSummary(state);
    case "bulls_and_cows":
      return publicBullsSummary(state);
    case "quiz":
      return publicQuizSummary(state);
    case "board":
      return {
        kind: state.kind,
        variant: state.variant,
        size: state.size,
        turn: state.turn,
        status: state.status,
        lastMove: state.lastMove,
      };
    case "chess":
      return {
        kind: state.kind,
        fen: state.fen,
        playerColor: state.playerColor,
        status: state.status,
        moveHistory: state.moveHistory,
      };
    case "rpg":
      return { ...state };
  }
}

export function formatGameOutput(
  id: string,
  state: GameState,
  extraBanner?: string
) {
  const saveCode = encodeSaveCode(state);
  const rendered = renderAnyGame(state);
  const lines = [
    extraBanner ? `${extraBanner}\n` : "",
    rendered,
    "",
    `🆔 \`game_id\`: \`${id}\` | 💾 \`save_code\`: \`${saveCode}\``,
  ].filter(Boolean);

  return okResult(lines.join("\n"), {
    game_id: id,
    save_code: saveCode,
    state: publicAnySummary(state),
  });
}

export function registerCommonTools(server: McpServer, store: GameStore): void {
  server.registerTool(
    "games_list",
    {
      title: "Список игр и активных сессий",
      description:
        "Показывает все 10 доступных игр (настолки, словесные, квиз, D&D RPG) и список текущих активных игровых сессий на сервере.",
      inputSchema: z.object({}).strict(),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () => {
      const sessions = store.listSessions().slice(0, 20);
      const catalog = [
        "### 🎮 Доступные игры (10 шт.):",
        "**Настолки и дуэли:**",
        "- `battleship_start` — Морской бой 10×10",
        "- `board_start` — Крестики-нолики (3×3) или Гомоку 5-в-ряд (10×10 / 15×15)",
        "- `chess_start` — Шахматы (против бота или ChatGPT)",
        "- `blackjack_start` — Блэкджек (21 очко) с банком фишек",
        "- `minesweeper_start` — Сапёр (easy / medium / hard)",
        "",
        "**Словесные и на смекалку:**",
        "- `wordle_start` — 5 букв / Wordle (RU или EN)",
        "- `hangman_start` — Виселица по категориям",
        "- `bulls_start` — Быки и коровы (4 или 5 цифр)",
        "- `quiz_start` — Викторина со стриками и очками",
        "",
        "**Карманная RPG:**",
        "- `rpg_new_character` — Текстовая D&D RPG с честными кубиками и боями (ChatGPT как Мастер)",
      ];

      if (sessions.length > 0) {
        catalog.push("", "### 🕹️ Активные сессии:");
        for (const s of sessions) {
          catalog.push(`- \`${s.id}\` (${s.state.kind})`);
        }
      } else {
        catalog.push("", "_Активных сессий пока нет — запускай любую игру!_");
      }

      return okResult(catalog.join("\n"), {
        availableGames: [
          "battleship",
          "board",
          "chess",
          "blackjack",
          "minesweeper",
          "wordle",
          "hangman",
          "bulls_and_cows",
          "quiz",
          "rpg",
        ],
        activeSessions: sessions.map((s) => ({
          game_id: s.id,
          kind: s.state.kind,
          updatedAt: s.updatedAt,
        })),
      });
    }
  );

  server.registerTool(
    "games_status",
    {
      title: "Текущее состояние игры",
      description:
        "Возвращает текущую доску, счёт или лист RPG-персонажа по game_id без совершения хода.",
      inputSchema: z
        .object({
          game_id: z.string().min(3).describe("ID игровой сессии (например, bs-a1b2)"),
        })
        .strict(),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ game_id }) => {
      const session = store.getSession(game_id);
      if (!session) {
        return errResult(
          `Сессия "${game_id}" не найдена. Если сервер перезапускался, восстанови игру через games_restore_save с save_code.`
        );
      }
      return formatGameOutput(session.id, session.state);
    }
  );

  server.registerTool(
    "games_restore_save",
    {
      title: "Восстановить игру по save_code",
      description:
        "Восстанавливает любую игру или RPG-персонажа из строки save_code (SG1_...) и выдаёт новый game_id.",
      inputSchema: z
        .object({
          save_code: z
            .string()
            .min(10)
            .describe("Код сохранения вида SG1_... из предыдущего ответа сервера"),
        })
        .strict(),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ save_code }) => {
      try {
        const state = decodeSaveCode(save_code);
        const id = store.createSession(state);
        return formatGameOutput(id, state, "💾 Игра успешно восстановлена из сохранения!");
      } catch (err) {
        return errResult((err as Error).message);
      }
    }
  );
}
