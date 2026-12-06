import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  GameStore,
  encodeSaveCode,
  decodeSaveCode,
} from "../src/store/gameStore.js";
import { parseCoord, formatCoord } from "../src/store/types.js";
import type { GameState } from "../src/store/types.js";

describe("Coordinate helpers", () => {
  it("parses valid coordinates like A1, j10, e5", () => {
    assert.deepEqual(parseCoord("A1", 10, 10), { row: 0, col: 0 });
    assert.deepEqual(parseCoord(" j10 ", 10, 10), { row: 9, col: 9 });
    assert.deepEqual(parseCoord("e5", 10, 10), { row: 4, col: 4 });
  });

  it("rejects out-of-bounds or malformed coordinates", () => {
    assert.equal(parseCoord("K1", 10, 10), null);
    assert.equal(parseCoord("A11", 10, 10), null);
    assert.equal(parseCoord("A0", 10, 10), null);
    assert.equal(parseCoord("55", 10, 10), null);
    assert.equal(parseCoord("", 10, 10), null);
  });

  it("formats row/col back to A1 notation", () => {
    assert.equal(formatCoord(0, 0), "A1");
    assert.equal(formatCoord(9, 9), "J10");
  });
});

describe("SaveCode codec", () => {
  const sampleState: GameState = {
    kind: "wordle",
    lang: "ru",
    secret: "КОШКА",
    guesses: ["МАСКА"],
    maxAttempts: 6,
    status: "playing",
  };

  it("roundtrips game state via SG1_ save_code", () => {
    const code = encodeSaveCode(sampleState);
    assert.ok(code.startsWith("SG1_"), `Expected SG1_ prefix, got ${code}`);
    const decoded = decodeSaveCode(code);
    assert.deepEqual(decoded, sampleState);
  });

  it("rejects corrupted, truncated, or tampered save_code", () => {
    const code = encodeSaveCode(sampleState);
    assert.throws(() => decodeSaveCode("INVALID_CODE"), /Invalid or corrupted save_code/i);
    assert.throws(() => decodeSaveCode(code.slice(0, -4)), /Invalid or corrupted save_code/i);
    // Flip a character inside payload
    const chars = code.split("");
    chars[6] = chars[6] === "A" ? "B" : "A";
    assert.throws(() => decodeSaveCode(chars.join("")), /Invalid or corrupted save_code/i);
  });
});

describe("GameStore", () => {
  it("creates, reads, updates, lists, and deletes sessions", () => {
    const store = new GameStore({ maxSessions: 3 });
    const id1 = store.createSession({
      kind: "hangman",
      category: "animals",
      secret: "ТИГР",
      guessed: ["Т"],
      wrongCount: 0,
      maxWrong: 6,
      status: "playing",
    });
    assert.ok(id1.startsWith("hg-"));
    const got = store.getSession(id1);
    assert.ok(got);
    assert.equal(got.state.kind, "hangman");

    const updated: GameState = { ...got.state, wrongCount: 1 };
    store.saveSession(id1, updated);
    assert.equal(store.getSession(id1)?.state.kind, "hangman");
    assert.equal((store.getSession(id1)?.state as { wrongCount: number }).wrongCount, 1);

    assert.equal(store.listSessions().length, 1);
    store.deleteSession(id1);
    assert.equal(store.getSession(id1), undefined);
  });

  it("evicts oldest sessions when maxSessions is exceeded", () => {
    const store = new GameStore({ maxSessions: 2 });
    const makeWordle = (word: string): GameState => ({
      kind: "wordle",
      lang: "en",
      secret: word,
      guesses: [],
      maxAttempts: 6,
      status: "playing",
    });
    const id1 = store.createSession(makeWordle("APPLE"));
    const id2 = store.createSession(makeWordle("GRAPE"));
    const id3 = store.createSession(makeWordle("MANGO"));

    assert.equal(store.getSession(id1), undefined);
    assert.ok(store.getSession(id2));
    assert.ok(store.getSession(id3));
  });
});
