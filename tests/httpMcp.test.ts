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
});
