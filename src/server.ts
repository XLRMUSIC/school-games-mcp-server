import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { GameStore } from "./store/gameStore.js";
import { registerCommonTools } from "./tools/registerCommon.js";
import { registerBoardGameTools } from "./tools/registerBoardGames.js";
import { registerWordGameTools } from "./tools/registerWordGames.js";
import { registerRpgTools } from "./tools/registerRpg.js";

/**
 * Create a fresh McpServer bound to the shared GameStore.
 * Creating a lightweight McpServer per stateless HTTP request prevents
 * transport collision errors on concurrent or cold-start requests.
 */
export function createMcpServer(store: GameStore): McpServer {
  const server = new McpServer({
    name: "school-games-mcp-server",
    version: "1.0.0",
  });

  registerCommonTools(server, store);
  registerBoardGameTools(server, store);
  registerWordGameTools(server, store);
  registerRpgTools(server, store);

  server.registerPrompt(
    "play_games_menu",
    {
      title: "Меню игр для ChatGPT",
      description: "Быстрый старт: предложить игроку выбрать любую из 10 игр.",
    },
    async () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: "Вызови games_list и покажи мне все доступные игры красиво с эмодзи, чтобы я выбрал во что поиграть!",
          },
        },
      ],
    })
  );

  return server;
}
