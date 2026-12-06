import {
  formatCoord,
  parseCoord,
  type BattleshipShip,
  type BattleshipState,
  type Coord,
} from "../store/types.js";

const FLEET_SIZES = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1];
const SIZE = 10;

function keyOf(r: number, c: number): string {
  return `${r},${c}`;
}

function generateFleet(): BattleshipShip[] {
  for (let attempt = 0; attempt < 200; attempt++) {
    const occupied = new Set<string>();
    const ships: BattleshipShip[] = [];
    let ok = true;

    for (let id = 0; id < FLEET_SIZES.length; id++) {
      const len = FLEET_SIZES[id];
      let placed = false;

      for (let tries = 0; tries < 150; tries++) {
        const horiz = Math.random() < 0.5;
        const r0 = Math.floor(Math.random() * (horiz ? SIZE : SIZE - len + 1));
        const c0 = Math.floor(Math.random() * (horiz ? SIZE - len + 1 : SIZE));

        const cells: Coord[] = [];
        let valid = true;
        for (let i = 0; i < len; i++) {
          const r = r0 + (horiz ? 0 : i);
          const c = c0 + (horiz ? i : 0);
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              if (occupied.has(keyOf(r + dr, c + dc))) {
                valid = false;
              }
            }
          }
          cells.push({ row: r, col: c });
        }

        if (valid) {
          for (const cell of cells) {
            occupied.add(keyOf(cell.row, cell.col));
          }
          ships.push({
            id,
            size: len,
            cells,
            hits: Array(len).fill(false),
          });
          placed = true;
          break;
        }
      }

      if (!placed) {
        ok = false;
        break;
      }
    }

    if (ok) return ships;
  }
  throw new Error("Failed to generate battleship fleet");
}

export function createBattleship(options: {
  aiMode?: "server" | "chatgpt";
} = {}): BattleshipState {
  return {
    kind: "battleship",
    size: 10,
    aiMode: options.aiMode ?? "server",
    playerShips: generateFleet(),
    aiShips: generateFleet(),
    playerShots: {},
    aiShots: {},
    turn: "player",
    status: "playing",
    lastEvent: "Флот расставлен! Твой первый выстрел (например, E5).",
  };
}

function applyShot(
  ships: BattleshipShip[],
  shots: Record<string, "hit" | "miss" | "sunk">,
  coord: Coord
): { result: "miss" | "hit" | "sunk"; sunkSize?: number; allSunk: boolean } {
  const k = keyOf(coord.row, coord.col);
  if (shots[k]) {
    throw new Error(`По координате ${formatCoord(coord.row, coord.col)} уже стреляли.`);
  }

  for (const ship of ships) {
    const idx = ship.cells.findIndex(
      (c) => c.row === coord.row && c.col === coord.col
    );
    if (idx !== -1) {
      ship.hits[idx] = true;
      const isSunk = ship.hits.every(Boolean);
      if (isSunk) {
        for (const cell of ship.cells) {
          shots[keyOf(cell.row, cell.col)] = "sunk";
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              const nr = cell.row + dr;
              const nc = cell.col + dc;
              if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
                const nk = keyOf(nr, nc);
                if (!shots[nk]) shots[nk] = "miss";
              }
            }
          }
        }
      } else {
        shots[k] = "hit";
      }
      const allSunk = ships.every((s) => s.hits.every(Boolean));
      return {
        result: isSunk ? "sunk" : "hit",
        sunkSize: isSunk ? ship.size : undefined,
        allSunk,
      };
    }
  }

  shots[k] = "miss";
  return { result: "miss", allSunk: false };
}

function chooseSmartAiTarget(
  shots: Record<string, "hit" | "miss" | "sunk">
): Coord {
  const activeHits: Coord[] = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (shots[keyOf(r, c)] === "hit") {
        activeHits.push({ row: r, col: c });
      }
    }
  }

  if (activeHits.length > 0) {
    const candidates: Coord[] = [];
    // If 2+ hits align, prioritize extending the line
    if (activeHits.length >= 2) {
      const sameRow = activeHits.every((h) => h.row === activeHits[0].row);
      const sameCol = activeHits.every((h) => h.col === activeHits[0].col);
      if (sameRow) {
        const cols = activeHits.map((h) => h.col);
        const r = activeHits[0].row;
        candidates.push(
          { row: r, col: Math.min(...cols) - 1 },
          { row: r, col: Math.max(...cols) + 1 }
        );
      } else if (sameCol) {
        const rows = activeHits.map((h) => h.row);
        const c = activeHits[0].col;
        candidates.push(
          { row: Math.min(...rows) - 1, col: c },
          { row: Math.max(...rows) + 1, col: c }
        );
      }
    }

    for (const h of activeHits) {
      candidates.push(
        { row: h.row - 1, col: h.col },
        { row: h.row + 1, col: h.col },
        { row: h.row, col: h.col - 1 },
        { row: h.row, col: h.col + 1 }
      );
    }

    for (const cand of candidates) {
      if (
        cand.row >= 0 &&
        cand.row < SIZE &&
        cand.col >= 0 &&
        cand.col < SIZE &&
        !shots[keyOf(cand.row, cand.col)]
      ) {
        return cand;
      }
    }
  }

  // Checkerboard parity hunt first, fallback to any open cell
  const parity: Coord[] = [];
  const rest: Coord[] = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (!shots[keyOf(r, c)]) {
        if ((r + c) % 2 === 0) parity.push({ row: r, col: c });
        else rest.push({ row: r, col: c });
      }
    }
  }
  const pool = parity.length > 0 ? parity : rest;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function shootBattleship(
  state: BattleshipState,
  coordStr: string,
  actor: "player" | "ai" = "player"
): { message: string } {
  if (state.status !== "playing") {
    throw new Error("Игра в Морской бой уже завершена. Начни новую партию.");
  }

  if (actor === "ai") {
    const coord = parseCoord(coordStr, SIZE, SIZE);
    if (!coord) {
      throw new Error(`Неверная координата "${coordStr}". Используй от A1 до J10.`);
    }
    const aiRes = applyShot(state.playerShips, state.aiShots, coord);
    const label = formatCoord(coord.row, coord.col);
    const msg =
      aiRes.result === "miss"
        ? `ИИ выстрелил в ${label} — мимо.`
        : aiRes.result === "hit"
          ? `ИИ выстрелил в ${label} — попадание!`
          : `ИИ выстрелил в ${label} — потопил твой ${aiRes.sunkSize}-палубный корабль!`;
    if (aiRes.allSunk) {
      state.status = "ai_won";
    } else if (aiRes.result === "miss") {
      state.turn = "player";
    }
    state.lastEvent = msg;
    return { message: msg };
  }

  if (state.aiMode === "chatgpt" && state.turn !== "player") {
    throw new Error("Сейчас ход ИИ! Пусть ChatGPT сделает выстрел.");
  }

  const coord = parseCoord(coordStr, SIZE, SIZE);
  if (!coord) {
    throw new Error(`Неверная координата "${coordStr}". Используй от A1 до J10.`);
  }

  const playerRes = applyShot(state.aiShips, state.playerShots, coord);
  const label = formatCoord(coord.row, coord.col);
  const parts: string[] = [];

  if (playerRes.result === "miss") {
    parts.push(`Твой выстрел ${label} — мимо.`);
  } else if (playerRes.result === "hit") {
    parts.push(`Твой выстрел ${label} — ПОПАДАНИЕ!`);
  } else {
    parts.push(`Твой выстрел ${label} — ПОТОПИЛ ${playerRes.sunkSize}-палубный корабль!`);
  }

  if (playerRes.allSunk) {
    state.status = "player_won";
    state.lastEvent = `${parts[0]} Победа! Весь флот противника уничтожен!`;
    return { message: state.lastEvent };
  }

  if (playerRes.result !== "miss") {
    // Classic rule: hit grants another shot!
    state.turn = "player";
    parts.push("Стреляй ещё раз!");
    state.lastEvent = parts.join(" ");
    return { message: state.lastEvent };
  }

  if (state.aiMode === "chatgpt") {
    state.turn = "ai";
    parts.push("Ход переходит к ИИ.");
    state.lastEvent = parts.join(" ");
    return { message: state.lastEvent };
  }

  // Server AI shoots until it misses or wins
  while (state.status === "playing") {
    const aiCoord = chooseSmartAiTarget(state.aiShots);
    const aiLabel = formatCoord(aiCoord.row, aiCoord.col);
    const aiRes = applyShot(state.playerShips, state.aiShots, aiCoord);
    if (aiRes.result === "miss") {
      parts.push(`ИИ ответил в ${aiLabel} — мимо.`);
      break;
    }
    if (aiRes.result === "hit") {
      parts.push(`ИИ попал в ${aiLabel}!`);
    } else {
      parts.push(`ИИ потопил твой ${aiRes.sunkSize}-палубный корабль (${aiLabel})!`);
    }
    if (aiRes.allSunk) {
      state.status = "ai_won";
      parts.push("ИИ потопил весь твой флот. Поражение!");
      break;
    }
  }

  state.turn = "player";
  state.lastEvent = parts.join(" ");
  return { message: state.lastEvent };
}

function renderGrid(
  shots: Record<string, "hit" | "miss" | "sunk">,
  ships?: BattleshipShip[]
): string {
  const shipSet = new Set<string>();
  if (ships) {
    for (const s of ships) {
      for (const c of s.cells) shipSet.add(keyOf(c.row, c.col));
    }
  }

  const lines: string[] = ["   A B C D E F G H I J"];
  for (let r = 0; r < SIZE; r++) {
    const rowLabel = String(r + 1).padStart(2, " ");
    const cells: string[] = [];
    for (let c = 0; c < SIZE; c++) {
      const k = keyOf(r, c);
      const shot = shots[k];
      if (shot === "sunk") cells.push("☠");
      else if (shot === "hit") cells.push("💥");
      else if (shot === "miss") cells.push("•");
      else if (shipSet.has(k)) cells.push("■");
      else cells.push("~");
    }
    lines.push(`${rowLabel} ${cells.join(" ")}`);
  }
  return lines.join("\n");
}

export function renderBattleship(state: BattleshipState): string {
  const playerAlive = state.playerShips.filter((s) => !s.hits.every(Boolean)).length;
  const aiAlive = state.aiShips.filter((s) => !s.hits.every(Boolean)).length;

  return [
    `**Морской бой** | Статус: ${
      state.status === "playing"
        ? state.turn === "player"
          ? "Твой ход"
          : "Ход ИИ"
        : state.status === "player_won"
          ? "🏆 Победа!"
          : "💀 Поражение"
    }`,
    `Корабли: твоих ${playerAlive}/10 | у ИИ ${aiAlive}/10`,
    "",
    `> ${state.lastEvent}`,
    "",
    "**Поле противника (твои выстрелы):**",
    "```",
    renderGrid(state.playerShots, state.status === "playing" ? undefined : state.aiShips),
    "```",
    "**Твоё поле:**",
    "```",
    renderGrid(state.aiShots, state.playerShips),
    "```",
    "Легенда: `~` вода, `•` промах, `💥` ранен, `☠` потоплен, `■` твой корабль",
  ].join("\n");
}

/** Public summary that strictly omits hidden AI ship locations while active. */
export function publicBattleshipSummary(
  state: BattleshipState
): Record<string, unknown> {
  return {
    kind: state.kind,
    status: state.status,
    turn: state.turn,
    aiMode: state.aiMode,
    playerAliveShips: state.playerShips.filter((s) => !s.hits.every(Boolean)).length,
    aiAliveShips: state.aiShips.filter((s) => !s.hits.every(Boolean)).length,
    lastEvent: state.lastEvent,
  };
}
