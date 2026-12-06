import type { BlackjackState, PlayingCard } from "../store/types.js";

const SUITS: Array<PlayingCard["suit"]> = ["♠", "♥", "♦", "♣"];
const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];

function createShuffledDeck(): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ rank, suit });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function handValue(hand: PlayingCard[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const card of hand) {
    if (card.rank === "A") {
      total += 11;
      aces++;
    } else if (["K", "Q", "J"].includes(card.rank)) {
      total += 10;
    } else {
      total += Number.parseInt(card.rank, 10);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}

function drawCard(state: BlackjackState): PlayingCard {
  if (state.deck.length < 10) {
    state.deck = createShuffledDeck();
  }
  return state.deck.pop()!;
}

export function createBlackjack(initialBank = 1000): BlackjackState {
  return {
    kind: "blackjack",
    bank: initialBank,
    bet: 0,
    deck: createShuffledDeck(),
    playerHand: [],
    dealerHand: [],
    phase: "betting",
    wins: 0,
    losses: 0,
    pushes: 0,
  };
}

function settleDealer(state: BlackjackState): string {
  while (handValue(state.dealerHand).total < 17) {
    state.dealerHand.push(drawCard(state));
  }
  const p = handValue(state.playerHand).total;
  const d = handValue(state.dealerHand).total;
  state.phase = "round_over";

  if (p > 21) {
    state.losses++;
    state.outcome = `Перебор (${p})! Ты проиграл ${state.bet} 🪙.`;
  } else if (d > 21 || p > d) {
    state.wins++;
    state.bank += state.bet * 2;
    state.outcome =
      d > 21
        ? `У дилера перебор (${d})! Выигрыш +${state.bet} 🪙.`
        : `Победа (${p} против ${d})! Выигрыш +${state.bet} 🪙.`;
  } else if (p === d) {
    state.pushes++;
    state.bank += state.bet;
    state.outcome = `Ничья (${p} = ${d}). Ставка возвращена.`;
  } else {
    state.losses++;
    state.outcome = `Дилер победил (${d} против ${p}). -${state.bet} 🪙.`;
  }

  if (state.bank <= 0) {
    state.bank = 500;
    state.outcome += " Банкрот! Казино выдало 500 🪙 ребай.";
  }
  return state.outcome;
}

export type BlackjackInput =
  | { action: "bet"; amount: number }
  | { action: "hit" | "stand" | "double" };

export function playBlackjackAction(
  state: BlackjackState,
  input: BlackjackInput
): { message: string } {
  if (input.action === "bet") {
    if (state.phase === "player_turn") {
      throw new Error("Сначала доиграй текущую раздачу (hit / stand / double).");
    }
    const amount = Math.floor(input.amount);
    if (amount < 10) {
      throw new Error("Минимальная ставка — 10 🪙.");
    }
    if (amount > state.bank) {
      throw new Error(`Недостаточно фишек! У тебя ${state.bank} 🪙.`);
    }

    state.bank -= amount;
    state.bet = amount;
    state.playerHand = [drawCard(state), drawCard(state)];
    state.dealerHand = [drawCard(state), drawCard(state)];
    state.outcome = undefined;

    const pVal = handValue(state.playerHand).total;
    const dVal = handValue(state.dealerHand).total;

    if (pVal === 21 || dVal === 21) {
      state.phase = "round_over";
      if (pVal === 21 && dVal === 21) {
        state.pushes++;
        state.bank += amount;
        state.outcome = "Оба получили Блэкджек! Ничья.";
      } else if (pVal === 21) {
        const payout = Math.floor(amount * 2.5);
        state.wins++;
        state.bank += payout;
        state.outcome = `🃏 BLACKJACK! Выплачено ${payout} 🪙 (3:2)!`;
      } else {
        state.losses++;
        state.outcome = "У дилера Блэкджек! Ставка сгорела.";
      }
      return { message: state.outcome };
    }

    state.phase = "player_turn";
    return { message: `Ставка ${amount} 🪙 принята. Выбирай: hit, stand или double.` };
  }

  if (state.phase !== "player_turn") {
    throw new Error("Раздача не активна. Сделай новую ставку (`bet`).");
  }

  if (input.action === "hit") {
    state.playerHand.push(drawCard(state));
    const p = handValue(state.playerHand).total;
    if (p > 21) {
      state.phase = "round_over";
      state.losses++;
      state.outcome = `Перебор (${p})! Проиграно ${state.bet} 🪙.`;
      if (state.bank <= 0) {
        state.bank = 500;
        state.outcome += " Выдан ребай 500 🪙.";
      }
      return { message: state.outcome };
    }
    if (p === 21) {
      return { message: settleDealer(state) };
    }
    return { message: `Взял карту. Сейчас ${p} очков.` };
  }

  if (input.action === "double") {
    if (state.playerHand.length !== 2) {
      throw new Error("Удваивать (double) можно только на первых двух картах.");
    }
    if (state.bank < state.bet) {
      throw new Error(`Не хватает фишек для удвоения (нужно ещё ${state.bet} 🪙).`);
    }
    state.bank -= state.bet;
    state.bet *= 2;
    state.playerHand.push(drawCard(state));
    return { message: settleDealer(state) };
  }

  // stand
  return { message: settleDealer(state) };
}

function fmtCards(cards: PlayingCard[], hideSecond = false): string {
  return cards
    .map((c, idx) => (hideSecond && idx === 1 ? "[??]" : `[${c.rank}${c.suit}]`))
    .join(" ");
}

export function renderBlackjack(state: BlackjackState): string {
  const hideDealer = state.phase === "player_turn";
  const pVal = state.playerHand.length ? handValue(state.playerHand).total : 0;
  const dDisplay = hideDealer
    ? `${handValue([state.dealerHand[0]]).total} + ?`
    : state.dealerHand.length
      ? String(handValue(state.dealerHand).total)
      : "0";

  return [
    `**Блэкджек (21)** | Банк: **${state.bank} 🪙** | Ставка: ${state.bet} 🪙 | W:${state.wins} L:${state.losses} D:${state.pushes}`,
    state.playerHand.length
      ? `Дилер (${dDisplay}): ${fmtCards(state.dealerHand, hideDealer)}`
      : "Сделай ставку (`bet`), чтобы начать раздачу!",
    state.playerHand.length
      ? `Игрок (${pVal}): ${fmtCards(state.playerHand, false)}`
      : "",
    state.outcome ? `> **${state.outcome}**` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function publicBlackjackSummary(
  state: BlackjackState
): Record<string, unknown> {
  const hideDealer = state.phase === "player_turn";
  return {
    kind: state.kind,
    bank: state.bank,
    bet: state.bet,
    phase: state.phase,
    playerHand: state.playerHand,
    dealerVisible: hideDealer ? [state.dealerHand[0]] : state.dealerHand,
    outcome: state.outcome,
  };
}
