import { deflateSync, inflateSync } from "node:zlib";
import { randomBytes } from "node:crypto";
import type { GameKind, GameSession, GameState } from "./types.js";

const KIND_PREFIX: Record<GameKind, string> = {
  battleship: "bs",
  board: "bd",
  chess: "ch",
  blackjack: "bj",
  minesweeper: "ms",
  wordle: "wd",
  hangman: "hg",
  bulls_and_cows: "bc",
  quiz: "qz",
  rpg: "rpg",
};

const VALID_KINDS = new Set<string>(Object.keys(KIND_PREFIX));

/** Compute unsigned 32-bit CRC32 checksum as 8-char hex. */
function crc32Hex(buf: Buffer): string {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
}

/** Encode any GameState into a compact URL-safe save_code with checksum. */
export function encodeSaveCode(state: GameState): string {
  const json = JSON.stringify(state);
  const compressed = deflateSync(Buffer.from(json, "utf8"));
  const payload = compressed.toString("base64url");
  const checksum = crc32Hex(compressed);
  return `SG1_${payload}.${checksum}`;
}

/** Decode and verify a save_code string back into GameState. */
export function decodeSaveCode(code: string): GameState {
  const trimmed = code.trim();
  if (!trimmed.startsWith("SG1_")) {
    throw new Error("Invalid or corrupted save_code: missing SG1_ prefix.");
  }
  const body = trimmed.slice(4);
  const dotIdx = body.lastIndexOf(".");
  if (dotIdx <= 0) {
    throw new Error("Invalid or corrupted save_code: missing checksum.");
  }
  const payload = body.slice(0, dotIdx);
  const checksum = body.slice(dotIdx + 1);
  if (!/^[0-9a-f]{8}$/.test(checksum)) {
    throw new Error("Invalid or corrupted save_code: malformed checksum.");
  }

  let compressed: Buffer;
  let parsed: unknown;
  try {
    compressed = Buffer.from(payload, "base64url");
    if (crc32Hex(compressed) !== checksum) {
      throw new Error("Checksum mismatch");
    }
    const json = inflateSync(compressed).toString("utf8");
    parsed = JSON.parse(json);
  } catch {
    throw new Error("Invalid or corrupted save_code: verification failed.");
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    !("kind" in parsed) ||
    typeof (parsed as { kind: unknown }).kind !== "string" ||
    !VALID_KINDS.has((parsed as { kind: string }).kind)
  ) {
    throw new Error("Invalid or corrupted save_code: unknown game kind.");
  }
  return parsed as GameState;
}

export interface GameStoreOptions {
  maxSessions?: number;
  ttlMs?: number;
}

/**
 * Bounded in-memory game session store with LRU-like eviction on capacity.
 */
export class GameStore {
  private readonly sessions = new Map<string, GameSession>();
  private readonly recentPicks = new Map<string, string[]>();
  private readonly maxSessions: number;
  private readonly ttlMs: number;

  constructor(options: GameStoreOptions = {}) {
    this.maxSessions = options.maxSessions ?? 1500;
    this.ttlMs = options.ttlMs ?? 12 * 60 * 60 * 1000; // 12 hours
  }

  createSession(state: GameState): string {
    this.pruneExpired();
    if (this.sessions.size >= this.maxSessions) {
      this.evictOldest();
    }
    const prefix = KIND_PREFIX[state.kind];
    let id = "";
    do {
      id = `${prefix}-${randomBytes(2).toString("hex")}`;
    } while (this.sessions.has(id));

    const now = Date.now();
    this.sessions.set(id, {
      id,
      state,
      createdAt: now,
      updatedAt: now,
    });
    return id;
  }

  getSession(id: string): GameSession | undefined {
    const entry = this.sessions.get(id.trim());
    if (!entry) return undefined;
    if (Date.now() - entry.updatedAt > this.ttlMs) {
      this.sessions.delete(entry.id);
      return undefined;
    }
    // Touch order in Map for LRU behavior
    this.sessions.delete(entry.id);
    this.sessions.set(entry.id, entry);
    return entry;
  }

  saveSession(id: string, state: GameState): GameSession {
    const existing = this.sessions.get(id);
    const now = Date.now();
    const session: GameSession = {
      id,
      state,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.sessions.delete(id);
    this.sessions.set(id, session);
    return session;
  }

  deleteSession(id: string): boolean {
    return this.sessions.delete(id);
  }

  listSessions(kind?: GameKind): GameSession[] {
    this.pruneExpired();
    const all = Array.from(this.sessions.values()).reverse();
    return kind ? all.filter((s) => s.state.kind === kind) : all;
  }

  /**
   * Pick a random item from pool while avoiding recently picked keys in memory.
   */
  pickWithoutRepeat<T>(
    bucket: string,
    pool: readonly T[],
    memoryLimit = 250,
    keyFn: (item: T) => string = (item) => String(item)
  ): T {
    if (pool.length === 0) {
      throw new Error(`Empty pool for bucket "${bucket}"`);
    }
    const recent = this.recentPicks.get(bucket) ?? [];
    const recentSet = new Set(recent);
    let candidates = pool.filter((item) => !recentSet.has(keyFn(item)));
    if (candidates.length === 0) {
      // Pool exhausted — reset ring buffer and pick freely
      this.recentPicks.set(bucket, []);
      candidates = [...pool];
    }
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    const updated = [...(this.recentPicks.get(bucket) ?? []), keyFn(chosen)];
    if (updated.length > Math.min(memoryLimit, Math.max(1, pool.length - 1))) {
      updated.shift();
    }
    this.recentPicks.set(bucket, updated);
    return chosen;
  }

  private pruneExpired(): void {
    const cutoff = Date.now() - this.ttlMs;
    for (const [id, session] of this.sessions.entries()) {
      if (session.updatedAt < cutoff) {
        this.sessions.delete(id);
      }
    }
  }

  private evictOldest(): void {
    const oldestKey = this.sessions.keys().next().value;
    if (oldestKey !== undefined) {
      this.sessions.delete(oldestKey);
    }
  }
}
