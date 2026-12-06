export type GameKind =
  | "battleship"
  | "board"
  | "chess"
  | "blackjack"
  | "minesweeper"
  | "wordle"
  | "hangman"
  | "bulls_and_cows"
  | "quiz"
  | "rpg";

export interface Coord {
  row: number;
  col: number;
}

/**
 * Parse A1-style coordinates (e.g. "A1", "e5", "J10") into 0-based {row, col}.
 * Letter = column (A=0..), Number = row (1=0..).
 */
export function parseCoord(
  raw: string,
  maxRow: number,
  maxCol: number
): Coord | null {
  const cleaned = raw.trim().toUpperCase();
  const match = /^([A-Z])(\d{1,2})$/.exec(cleaned);
  if (!match) return null;
  const col = match[1].charCodeAt(0) - 65;
  const row = Number.parseInt(match[2], 10) - 1;
  if (col < 0 || col >= maxCol || row < 0 || row >= maxRow) {
    return null;
  }
  return { row, col };
}

/** Format 0-based row, col into A1-style coordinate. */
export function formatCoord(row: number, col: number): string {
  return `${String.fromCharCode(65 + col)}${row + 1}`;
}

export interface BattleshipShip {
  id: number;
  size: number;
  cells: Coord[];
  hits: boolean[];
}

export interface BattleshipState {
  kind: "battleship";
  size: 10;
  aiMode: "server" | "chatgpt";
  playerShips: BattleshipShip[];
  aiShips: BattleshipShip[];
  /** Shots player fired at AI board: "hit" | "miss" | "sunk" keyed by "r,c" */
  playerShots: Record<string, "hit" | "miss" | "sunk">;
  /** Shots AI fired at player board: "hit" | "miss" | "sunk" keyed by "r,c" */
  aiShots: Record<string, "hit" | "miss" | "sunk">;
  turn: "player" | "ai";
  status: "playing" | "player_won" | "ai_won";
  lastEvent: string;
}

export interface BoardGameState {
  kind: "board";
  variant: "tictactoe" | "gomoku";
  size: number;
  winLength: number;
  opponent: "bot" | "chatgpt";
  playerSymbol: "X" | "O";
  aiSymbol: "X" | "O";
  /** Row-major flat string of ".", "X", "O" for compact serialization */
  grid: string;
  turn: "player" | "ai";
  status: "playing" | "player_won" | "ai_won" | "draw";
  lastMove?: string;
}

export interface ChessGameState {
  kind: "chess";
  fen: string;
  playerColor: "w" | "b";
  opponent: "bot" | "chatgpt";
  difficulty: "casual" | "medium";
  moveHistory: string[];
  status: "playing" | "player_won" | "ai_won" | "draw";
  resultReason?: string;
}

export interface PlayingCard {
  rank: string;
  suit: "♠" | "♥" | "♦" | "♣";
}

export interface BlackjackState {
  kind: "blackjack";
  bank: number;
  bet: number;
  deck: PlayingCard[];
  playerHand: PlayingCard[];
  dealerHand: PlayingCard[];
  phase: "betting" | "player_turn" | "round_over";
  outcome?: string;
  wins: number;
  losses: number;
  pushes: number;
}

export interface MinesweeperState {
  kind: "minesweeper";
  difficulty: "easy" | "medium" | "hard";
  rows: number;
  cols: number;
  mineCount: number;
  initialized: boolean;
  /** Row-major char arrays serialized as strings */
  mines: string; // '1' | '0'
  revealed: string; // '1' | '0'
  flagged: string; // '1' | '0'
  status: "playing" | "won" | "lost";
  moves: number;
}

export interface WordleState {
  kind: "wordle";
  lang: "ru" | "en";
  secret: string;
  guesses: string[];
  maxAttempts: number;
  status: "playing" | "won" | "lost";
}

export interface HangmanState {
  kind: "hangman";
  category: string;
  secret: string;
  guessed: string[];
  wrongCount: number;
  maxWrong: number;
  status: "playing" | "won" | "lost";
}

export interface BullsAndCowsState {
  kind: "bulls_and_cows";
  digits: 4 | 5;
  secret: string;
  attempts: Array<{ guess: string; bulls: number; cows: number }>;
  maxAttempts: number;
  status: "playing" | "won" | "lost";
}

export interface QuizQuestionItem {
  id: string;
  category: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
}

export interface QuizState {
  kind: "quiz";
  category: string;
  questions: QuizQuestionItem[];
  currentIndex: number;
  score: number;
  streak: number;
  bestStreak: number;
  correctCount: number;
  status: "playing" | "finished";
}

export type RpgClass = "warrior" | "mage" | "rogue" | "ranger";

export interface RpgStats {
  str: number;
  dex: number;
  int: number;
  cha: number;
  con: number;
}

export interface RpgEnemy {
  name: string;
  hp: number;
  maxHp: number;
  attackBonus: number;
  damageDice: string;
  ac: number;
  xpReward: number;
  goldReward: number;
}

export interface RpgState {
  kind: "rpg";
  name: string;
  heroClass: RpgClass;
  level: number;
  xp: number;
  xpToNext: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  ac: number;
  gold: number;
  stats: RpgStats;
  inventory: string[];
  location: string;
  quests: string[];
  combat: {
    active: boolean;
    turn: number;
    defending: boolean;
    enemy: RpgEnemy | null;
    log: string[];
  };
}

export type GameState =
  | BattleshipState
  | BoardGameState
  | ChessGameState
  | BlackjackState
  | MinesweeperState
  | WordleState
  | HangmanState
  | BullsAndCowsState
  | QuizState
  | RpgState;

export interface GameSession {
  id: string;
  state: GameState;
  createdAt: number;
  updatedAt: number;
}

export interface McpToolTextResult {
  [x: string]: unknown;
  isError?: boolean;
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
}

export function okResult(
  text: string,
  structured?: Record<string, unknown>
): McpToolTextResult {
  return {
    content: [{ type: "text", text }],
    ...(structured ? { structuredContent: structured } : {}),
  };
}

export function errResult(message: string): McpToolTextResult {
  return {
    isError: true,
    content: [{ type: "text", text: `❌ ${message}` }],
  };
}
