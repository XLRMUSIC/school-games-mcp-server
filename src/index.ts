import express, { type Express, type Request, type Response } from "express";
import cors from "cors";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { GameStore } from "./store/gameStore.js";
import { createMcpServer } from "./server.js";

export function createApp(store: GameStore = new GameStore()): Express {
  const app = express();
  const startedAt = Date.now();
  const authToken = process.env.MCP_AUTH_TOKEN?.trim();

  app.use(
    cors({
      origin: "*",
      methods: ["GET", "POST", "DELETE", "HEAD", "OPTIONS"],
      allowedHeaders: [
        "Content-Type",
        "Authorization",
        "Mcp-Session-Id",
        "Accept",
        "Last-Event-ID",
      ],
      exposedHeaders: ["Mcp-Session-Id"],
    })
  );

  app.use(express.json({ limit: "1mb" }));

  // Request logger for diagnosing connector handshakes on Render
  app.use((req: Request, res: Response, next) => {
    const start = Date.now();
    res.on("finish", () => {
      if (req.path !== "/health") {
        console.log(
          `[HTTP] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - start}ms) accept="${req.headers.accept ?? ""}"`
        );
      }
    });
    next();
  });

  // Lightweight health endpoint for Render & uptime bots (supports GET and HEAD)
  app.all("/health", (req: Request, res: Response) => {
    if (req.method === "HEAD") {
      res.status(200).end();
      return;
    }
    res.status(200).json({
      status: "ok",
      server: "school-games-mcp-server",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      activeSessions: store.listSessions().length,
    });
  });

  app.get("/", (_req: Request, res: Response) => {
    res.status(200).type("text/plain; charset=utf-8").send(
      [
        "🎮 School Games MCP Server is running!",
        "",
        "Connect ChatGPT to: /mcp (Streamable HTTP, No Auth)",
        "Health check for uptime bots: /health",
        "",
        "Games: Battleship, Tic-Tac-Toe / Gomoku, Chess, Blackjack, Minesweeper, Wordle, Hangman, Bulls & Cows, Quiz, Pocket D&D RPG.",
      ].join("\n")
    );
  });

  const handleMcpPost = async (req: Request, res: Response) => {
    if (authToken) {
      const header = req.headers.authorization;
      if (header !== `Bearer ${authToken}`) {
        res.status(401).json({
          jsonrpc: "2.0",
          error: { code: -32001, message: "Unauthorized" },
          id: null,
        });
        return;
      }
    }

    // Normalize Accept header for clients/proxies that send Accept: application/json or */*
    const accept = (req.headers.accept || "").toLowerCase();
    if (!accept.includes("application/json") || !accept.includes("text/event-stream")) {
      req.headers.accept = "application/json, text/event-stream";
    }

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    const mcpServer = createMcpServer(store);

    res.on("close", () => {
      void transport.close();
      void mcpServer.close();
    });

    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error("MCP request error:", err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: { code: -32603, message: "Internal MCP server error" },
          id: null,
        });
      }
    }
  };

  const handleMcpMethodNotAllowed = (_req: Request, res: Response) => {
    res
      .status(405)
      .set("Allow", "POST")
      .json({
        jsonrpc: "2.0",
        error: { code: -32000, message: "Method not allowed. Use POST /mcp." },
        id: null,
      });
  };

  app.post(["/mcp", "/mcp/"], handleMcpPost);
  app.get(["/mcp", "/mcp/"], handleMcpMethodNotAllowed);
  app.delete(["/mcp", "/mcp/"], handleMcpMethodNotAllowed);

  return app;
}

async function main(): Promise<void> {
  const store = new GameStore();

  if (process.argv.includes("--stdio")) {
    const server = createMcpServer(store);
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("school-games-mcp-server running on stdio");
    return;
  }

  const app = createApp(store);
  const port = Number.parseInt(process.env.PORT || "3000", 10);
  const host = "0.0.0.0";

  app.listen(port, host, () => {
    console.log(
      `🎮 school-games-mcp-server listening on http://${host}:${port}/mcp`
    );
  });
}

// Run only when executed directly as entrypoint (not when imported by tests)
const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith("index.js") || process.argv[1].endsWith("index.ts"));

if (isDirectRun) {
  main().catch((err) => {
    console.error("Fatal startup error:", err);
    process.exit(1);
  });
}
