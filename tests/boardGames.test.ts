import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createBattleship,
  shootBattleship,
  renderBattleship,
  publicBattleshipSummary,
} from "../src/games/battleship.js";
import {
  createBoardGame,
  playBoardMove,
  renderBoardGame,
} from "../src/games/board.js";
import {
  createChessGame,
  playChessMove,
  getChessLegalMoves,
  renderChessBoard,
} from "../src/games/chessGame.js";
import {
  createBlackjack,
  playBlackjackAction,
  renderBlackjack,
} from "../src/games/blackjack.js";
import {
  createMinesweeper,
  playMinesweeperAction,
  renderMinesweeper,
} from "../src/games/minesweeper.js";

describe("Battleship", () => {
  it("places valid non-touching 10-ship fleets and hides AI ships", () => {
    const state = createBattleship({ aiMode: "server" });
    assert.equal(state.playerShips.length, 10);
    assert.equal(state.aiShips.length, 10);
    const totalAiCells = state.aiShips.reduce((s, sh) => s + sh.size, 0);
    assert.equal(totalAiCells, 20);

    const rendered = renderBattleship(state);
    assert.ok(rendered.includes("Поле противника"));
    const pub = publicBattleshipSummary(state);
    assert.equal("aiShips" in pub, false);
  });

  it("handles valid shots and rejects duplicate or invalid coordinates", () => {
    const state = createBattleship({ aiMode: "server" });
    const res = shootBattleship(state, "A1");
    assert.ok(res.message.length > 0);
    assert.ok(state.playerShots["0,0"]);
    assert.throws(() => shootBattleship(state, "A1"), /уже стреляли|already/i);
    assert.throws(() => shootBattleship(state, "Z99"), /координат/i);
  });
});

describe("Board games (Tic-Tac-Toe & Gomoku)", () => {
  it("detects 3-in-a-row win in Tic-Tac-Toe", () => {
    const state = createBoardGame({
      variant: "tictactoe",
      opponent: "chatgpt",
      playerSymbol: "X",
    });
    playBoardMove(state, "A1"); // X
    playBoardMove(state, "A2", "ai"); // O
    playBoardMove(state, "B1"); // X
    playBoardMove(state, "B2", "ai"); // O
    playBoardMove(state, "C1"); // X wins!
    assert.equal(state.status, "player_won");
    assert.ok(renderBoardGame(state).includes("X"));
  });

  it("rejects occupied cells and plays bot move automatically", () => {
    const state = createBoardGame({
      variant: "gomoku",
      size: 10,
      opponent: "bot",
    });
    playBoardMove(state, "E5");
    assert.equal(state.turn, "player");
    assert.throws(() => playBoardMove(state, "E5"), /занят/i);
  });
});

describe("Chess", () => {
  it("accepts legal moves, replies with bot move, and rejects illegal moves", () => {
    const state = createChessGame({ playerColor: "w", opponent: "bot" });
    const fenBefore = state.fen;
    assert.throws(() => playChessMove(state, "e2e5"), /Нелегальный|illegal/i);
    assert.equal(state.fen, fenBefore);

    const res = playChessMove(state, "e4");
    assert.ok(res.playerMoveSan === "e4");
    assert.ok(res.aiMoveSan);
    assert.equal(state.moveHistory.length, 2);
    assert.ok(getChessLegalMoves(state).length > 0);
    assert.ok(renderChessBoard(state).includes("a b c d e f g h"));
  });
});

describe("Blackjack", () => {
  it("deals cards, hides dealer hole card, and settles stand", () => {
    const state = createBlackjack();
    playBlackjackAction(state, { action: "bet", amount: 100 });
    assert.equal(state.phase === "player_turn" || state.phase === "round_over", true);
    if (state.phase === "player_turn") {
      const rendered = renderBlackjack(state);
      assert.ok(rendered.includes("??"));
      playBlackjackAction(state, { action: "stand" });
      assert.equal(state.phase, "round_over");
    }
  });

  it("rejects bet exceeding bank", () => {
    const state = createBlackjack();
    assert.throws(
      () => playBlackjackAction(state, { action: "bet", amount: 5000 }),
      /недостаточно|фишек/i
    );
  });
});

describe("Minesweeper", () => {
  it("guarantees first-click safety and supports flagging", () => {
    for (let i = 0; i < 15; i++) {
      const state = createMinesweeper("easy");
      playMinesweeperAction(state, "reveal", "D4");
      assert.equal(state.initialized, true);
      assert.notEqual(state.status, "lost");
    }

    const state2 = createMinesweeper("easy");
    playMinesweeperAction(state2, "flag", "A1");
    assert.equal(state2.flagged[0], "1");
    assert.ok(renderMinesweeper(state2).includes("🚩"));
  });
});
