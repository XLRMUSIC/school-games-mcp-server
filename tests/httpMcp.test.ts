import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createApp } from "../src/index.js";
import { GameStore } from "../src/store/gameStore.js";

async function mcpRpc(
  baseUrl: string,
  method: string,
  params: Record<string, unknown> = {},
  id = 1
) {
  const res = await fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method,
      params,
    }),
  });
  assert.equal(res.status, 200);
  return (await res.json()) as {
    result?: Record<string, unknown>;
    error?: { code: number; message: string };
  };
}

describe("HTTP MCP server E2E", () => {
  const store = new GameStore();
  const app = createApp(store);
  let server: Server;
  let baseUrl = "";

  before(async () => {
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const port = (server.address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("responds 200 to GET /health, HEAD /health, GET /, and OPTIONS /mcp", async () => {
    const healthGet = await fetch(`${baseUrl}/health`);
    assert.equal(healthGet.status, 200);
    const body = (await healthGet.json()) as { status: string };
    assert.equal(body.status, "ok");

    const healthHead = await fetch(`${baseUrl}/health`, { method: "HEAD" });
    assert.equal(healthHead.status, 200);

    const rootGet = await fetch(`${baseUrl}/`);
    assert.equal(rootGet.status, 200);

    const preflight = await fetch(`${baseUrl}/mcp`, { method: "OPTIONS" });
    assert.ok(preflight.status === 200 || preflight.status === 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "*");

    const mcpGet = await fetch(`${baseUrl}/mcp`, {
      headers: { Accept: "text/event-stream" },
    });
    assert.equal(mcpGet.status, 405);
  });

  it("accepts POST /mcp with Accept: application/json only and valid OpenAI tool schemas", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 99,
        method: "tools/list",
        params: {},
      }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      result: { tools: Array<{ name: string; inputSchema: Record<string, unknown> }> };
    };
    for (const tool of data.result.tools) {
      assert.equal(tool.inputSchema.type, "object");
      const json = JSON.stringify(tool.inputSchema);
      assert.equal(json.includes('"items":['), false, `Tuple items found in ${tool.name}`);
    }
  });

  it("handles initialize, tools/list, and tools/call statelessly", async () => {
    const init = await mcpRpc(baseUrl, "initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "test-client", version: "1.0.0" },
    });
    assert.ok(init.result?.serverInfo);

    const listed = await mcpRpc(baseUrl, "tools/list", {}, 2);
    const tools = (listed.result as { tools: Array<{ name: string }> }).tools;
    assert.ok(tools.length >= 24);
    assert.ok(tools.some((t) => t.name === "battleship_start"));
    assert.ok(tools.some((t) => t.name === "rpg_new_character"));

    const startRpg = await mcpRpc(
      baseUrl,
      "tools/call",
      {
        name: "rpg_new_character",
        arguments: { name: "Школьный Герой", hero_class: "mage" },
      },
      3
    );
    const structured = (
      startRpg.result as { structuredContent: { game_id: string; save_code: string } }
    ).structuredContent;
    assert.ok(structured.game_id.startsWith("rpg-"));
    assert.ok(structured.save_code.startsWith("SG1_"));

    // Wipe store to simulate Render restart, then restore from save_code
    store.deleteSession(structured.game_id);
    const restored = await mcpRpc(
      baseUrl,
      "tools/call",
      {
        name: "games_restore_save",
        arguments: { save_code: structured.save_code },
      },
      4
    );
    const restoredData = (
      restored.result as { structuredContent: { game_id: string; state: { name: string } } }
    ).structuredContent;
    assert.equal(restoredData.state.name, "Школьный Герой");
  });

  it("plays a real turn in every one of the 10 games over POST /mcp", async () => {
    let rpcId = 10;
    const callTool = async (name: string, args: Record<string, unknown> = {}) => {
      const resp = await mcpRpc(baseUrl, "tools/call", { name, arguments: args }, rpcId++);
      const result = resp.result as {
        isError?: boolean;
        content: Array<{ type: string; text: string }>;
        structuredContent: Record<string, unknown>;
      };
      assert.notEqual(result.isError, true, `Tool ${name} returned error: ${result.content[0]?.text}`);
      return result;
    };

    const list = await callTool("games_list");
    assert.ok(list.content[0].text.includes("Морской бой"));

    const bs = await callTool("battleship_start", { ai_mode: "server" });
    await callTool("battleship_move", { game_id: bs.structuredContent.game_id, coord: "E5" });

    const bd = await callTool("board_start", { variant: "gomoku", size: 10, opponent: "bot" });
    await callTool("board_move", { game_id: bd.structuredContent.game_id, coord: "E5" });

    const ch = await callTool("chess_start", { player_color: "w", opponent: "bot" });
    await callTool("chess_legal_moves", { game_id: ch.structuredContent.game_id });
    await callTool("chess_move", { game_id: ch.structuredContent.game_id, move: "e4" });

    const bj = await callTool("blackjack_start", { initial_bet: 100 });
    const bjState = bj.structuredContent.state as { phase: string };
    if (bjState.phase === "player_turn") {
      await callTool("blackjack_action", { game_id: bj.structuredContent.game_id, action: "stand" });
    }

    const ms = await callTool("minesweeper_start", { difficulty: "easy" });
    await callTool("minesweeper_action", {
      game_id: ms.structuredContent.game_id,
      action: "reveal",
      coord: "D4",
    });

    const wd = await callTool("wordle_start", { lang: "ru" });
    await callTool("wordle_guess", { game_id: wd.structuredContent.game_id, word: "КОШКА" });

    const hg = await callTool("hangman_start", { category: "animals" });
    await callTool("hangman_guess", {
      game_id: hg.structuredContent.game_id,
      letter_or_word: "А",
    });

    const bc = await callTool("bulls_start", { digits: 4 });
    await callTool("bulls_guess", { game_id: bc.structuredContent.game_id, guess: "1234" });

    const qz = await callTool("quiz_start", { category: "games", count: 3 });
    await callTool("quiz_answer", { game_id: qz.structuredContent.game_id, answer: 2 });

    const rpg = await callTool("rpg_new_character", { name: "Герой", hero_class: "warrior" });
    const rpgId = rpg.structuredContent.game_id;
    await callTool("rpg_roll", { game_id: rpgId, stat: "str", dc: 12 });
    await callTool("rpg_combat_start", { game_id: rpgId, preset: "goblin" });
    await callTool("rpg_combat_action", { game_id: rpgId, action: "attack" });
    await callTool("rpg_update", { game_id: rpgId, gold_delta: 20, add_item: "Ключ" });

    // ChatGPT-authored custom word & quiz mode
    const customWd = await callTool("wordle_start", { lang: "ru", custom_secret: "БАНАН" });
    const customWdRes = await callTool("wordle_guess", {
      game_id: customWd.structuredContent.game_id,
      word: "БАНАН",
    });
    assert.ok(customWdRes.content[0].text.includes("Отгадано"));

    const customQz = await callTool("quiz_start", {
      custom_category: "Школа",
      custom_questions: [
        {
          question: "Сколько будет 7 × 8?",
          options: ["54", "56", "58", "64"],
          correct_index: 1,
        },
      ],
    });
    const customQzRes = await callTool("quiz_answer", {
      game_id: customQz.structuredContent.game_id,
      answer: 2,
    });
    assert.ok(customQzRes.content[0].text.includes("Верно"));
  });
});
