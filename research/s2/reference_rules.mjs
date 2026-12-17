// Independent rulebook model for S2 acceptance (2026 IELLO printed p5–8).
// It is deliberately separate from the illustrative game.mjs prototype.
// This file handles only unambiguous base mechanics; unresolved 2026 card
// interaction order and optional variants are NOT guessed here.

export const FACES = Object.freeze(["1", "2", "3", "energy", "claw", "heart"]);

function integer(value, name) {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(name + " must be a nonnegative integer");
  }
}

// Official p5: spend up to 2 black-and-gold Dice Tokens before the
// first roll, roll no more than 8 physical dice. Cards may alter the count.
export function planFirstRoll({
  diceTokens = 0,
  tokensSpend = 0,
  baseDice = 6,
  diceModifiers = [],
} = {}) {
  integer(diceTokens, "diceTokens");
  integer(tokensSpend, "tokensSpend");
  integer(baseDice, "baseDice");
  if (tokensSpend > 2 || tokensSpend > diceTokens) {
    throw new RangeError("Only two owned Dice Tokens can be spent before rolling");
  }
  if (!Array.isArray(diceModifiers) || !diceModifiers.every(Number.isInteger)) {
    throw new TypeError("diceModifiers must be a list of integer changes");
  }
  const rolled = baseDice + tokensSpend + diceModifiers.reduce((s, x) => s + x, 0);
  if (rolled < 0 || rolled > 8) {
    throw new RangeError("First roll must contain between zero and eight dice");
  }
  return {
    dice: rolled,
    diceTokensRemaining: diceTokens - tokensSpend,
    diceTokensSpent: tokensSpend,
    energySpent: 0,
  };
}

export function summarizeRoll(dice, {
  inTokyo = false,
  healthDiceDisabled = false,
} = {}) {
  if (!Array.isArray(dice) || dice.length > 8 || !dice.every((f) => FACES.includes(f))) {
    throw new RangeError("Roll must contain up to eight recognized faces");
  }
  const count = Object.fromEntries(FACES.map((face) => [face, dice.filter((d) => d === face).length]));
  let vp = 0;
  for (const number of ["1", "2", "3"]) {
    if (count[number] >= 3) vp += Number(number) + count[number] - 3;
  }
  return {
    faces: count,
    scoreFromDice: vp,
    energyFromDice: count.energy,
    healthFromDice: inTokyo || healthDiceDisabled ? 0 : count.heart,
    smashesFromDice: count.claw,
    evolutionEligible: count.heart >= 3,
  };
}

// Official p6: Tokyo occupants cannot heal from a rolled heart, but card
// effects can heal them, never above the universal health cap 10.
export function healMonster(currentHP, amount, { inTokyo = false, source = "card" } = {}) {
  integer(currentHP, "currentHP");
  integer(amount, "amount");
  if (currentHP > 10) throw new RangeError("Current HP exceeds rulebook cap");
  if (source === "rolled_heart" && inTokyo) {
    return { hp: currentHP, healed: 0 };
  }
  if (!["rolled_heart", "power_card", "evolution_card", "event_card", "card"].includes(source)) {
    throw new TypeError("Unknown healing source");
  }
  const hp = Math.min(10, currentHP + amount);
  return { hp, healed: hp - currentHP };
}

// Official p6: actual HP loss from another monster's rolled Smash is the
// only source that can offer a Tokyo Yield, not card-generated damage.
export function canYieldTokyo({ isInTokyo, actualHealthLoss, cause } = {}) {
  integer(actualHealthLoss, "actualHealthLoss");
  return Boolean(
    isInTokyo
    && actualHealthLoss > 0
    && cause === "other_monsters_rolled_smash"
  );
}

// Official p7: sweeping costs two Energy and keeps every Event in the
// market while replacing the other face-up cards from the deck.
export function sweepMarket(market, deck, { energy = 0 } = {}) {
  integer(energy, "energy");
  if (energy < 2) throw new RangeError("Market sweep requires two Energy");
  if (!Array.isArray(market) || market.length !== 3 || !Array.isArray(deck)) {
    throw new TypeError("Expected exactly 3 market slots and a replacement deck");
  }
  const next = [...market];
  const remaining = [...deck];
  const displaced = [];
  let drawn = 0;
  for (let i = 0; i < 3; i++) {
    if (next[i]?.type === "event") continue;
    if (next[i]) displaced.push(next[i]);
    next[i] = remaining.shift() || null;
    if (next[i]) drawn++;
  }
  return {
    energy: energy - 2,
    market: next,
    deck: remaining,
    discarded: displaced,
    drawn,
    eventsPreserved: next.filter(c => c?.type === "event").length,
  };
}

// Return only the official ordering of operations; each individual Event's
// reward mechanism must be implemented/tested separately in S4–S5.
export function buyEvent(market, cardID, energy) {
  integer(energy, "energy");
  if (!Array.isArray(market) || market.length !== 3) {
    throw new TypeError("Expected exactly 3 market slots");
  }
  const index = market.findIndex(card => card?.id === cardID);
  if (index === -1 || market[index]?.type !== "event") {
    throw new RangeError("Requested Event is not available");
  }
  const event = market[index];
  if (!Number.isInteger(event.cost) || event.cost < 0) {
    throw new TypeError("Invalid printed Event cost");
  }
  if (energy < event.cost) throw new RangeError("Insufficient Energy");
  const next = [...market];
  next[index] = null;
  return {
    energy: energy - event.cost,
    market: next,
    eventRemovedBeforeDiscardReward: true,
    resolveOnDiscardOf: event.id,
    refillMarketAfterResolution: true,
  };
}

export function endGameAtTurnEnd({
  atEndOfTurn,
  activeMonsterHP,
  activeMonsterVP,
  survivingMonsters,
} = {}) {
  integer(activeMonsterHP, "activeMonsterHP");
  integer(activeMonsterVP, "activeMonsterVP");
  integer(survivingMonsters, "survivingMonsters");
  if (!atEndOfTurn) return false;
  // Last-survivor victory may belong to a different Monster when the
  // active Monster was eliminated on its own turn (e.g. reflected damage).
  return survivingMonsters === 1 || (activeMonsterHP > 0 && activeMonsterVP >= 20);
}
