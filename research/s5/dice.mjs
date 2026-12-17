/**
 * S5 physical-dice state only; the caller owns phase and card-effect timing.
 * S2 reference: official 2026 rulebook p5 and reference_rules.planFirstRoll.
 * All helpers except countRoll/newDice mutate their passed state in place.
 */
import { FACES, planFirstRoll } from "../s2/reference_rules.mjs";

const validInteger = (number) => Number.isInteger(number) && number >= 0;

function rollLimit(state) {
  const limit = state.maxRolls ?? 3;
  if (!Number.isInteger(limit) || limit < 1) {
    throw new TypeError("maxRolls must be a positive integer");
  }
  return limit;
}

function requireDiceState(state) {
  if (!state || !Array.isArray(state.dice) || !Array.isArray(state.held)
      || state.dice.length !== state.held.length || state.dice.length > 8
      || !state.dice.every(face => face === null || FACES.includes(face))
      || !state.held.every(held => typeof held === "boolean")
      || !validInteger(state.rollCount)
      || !validInteger(state.tokensSpent) || state.tokensSpent > 2) {
    throw new TypeError("Invalid S5 dice state");
  }
  // A card may lower maxRolls after earlier rolls; the current faces remain
  // readable, while rollDice/toggleHeld stop at the newly effective limit.
  rollLimit(state);
  if (state.rollCount > 0 && state.dice.some(face => face === null)) {
    throw new TypeError("Rolled dice must have recognized faces");
  }
}

function nextFace(random) {
  const value = random();
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value >= 1) {
    throw new RangeError("Random source must return a number in [0, 1)");
  }
  return FACES[Math.floor(value * FACES.length)];
}

/** The same auditable previous-face ledger for ordinary and special rerolls. */
function recordRerolledFaces(state, before, indices) {
  if (!state.turnData || typeof state.turnData !== "object") {
    throw new Error("Reroll requires a turn ledger");
  }
  const rerolled = Object.fromEntries(FACES.map(face => [face, 0]));
  for (const i of indices) rerolled[before[i]]++;
  const cumulative = { ...(state.turnData.rerolledFaces ?? {}) };
  for (const face of FACES) {
    const prior = cumulative[face] ?? 0;
    if (!Number.isSafeInteger(prior) || prior < 0 ||
        !Number.isSafeInteger(prior + rerolled[face])) {
      throw new RangeError("Invalid cumulative die reroll count");
    }
    cumulative[face] = prior + rerolled[face];
  }
  state.turnData.rerolledFaces = cumulative;
  state.turnData.lastRerolledFaces = rerolled;
}

/** Pure: create a fresh turn; defaults to six physical dice and three rolls. */
export function newDice(baseDice = 6, maxRolls = 3) {
  if (!validInteger(baseDice) || baseDice > 8) {
    throw new RangeError("Initial physical dice must be between zero and eight");
  }
  if (!Number.isInteger(maxRolls) || maxRolls < 1) {
    throw new RangeError("maxRolls must be a positive integer");
  }
  return {
    dice: Array(baseDice).fill(null),
    held: Array(baseDice).fill(false),
    rollCount: 0,
    tokensSpent: 0,
    maxRolls,
  };
}

/**
 * Mutates state and player, returns state. Only legal before the first roll.
 * `count` is Dice Tokens spent now (not Energy); maximum two per turn across
 * repeated calls. `modifiers` are signed physical-die adjustments applied
 * once in this call, using S2 planFirstRoll's bounds (up to eight total).
 * No state or player changes occur on validation failure.
 */
export function spendDiceTokens(state, player, count, modifiers = []) {
  requireDiceState(state);
  if (state.rollCount !== 0) {
    throw new Error("Dice Tokens can only be spent before the first roll");
  }
  if (!player || !validInteger(player.diceTokens)) {
    throw new TypeError("Player needs a nonnegative Dice Token balance");
  }
  if (!validInteger(count)) {
    throw new RangeError("Dice Tokens spent must be a nonnegative integer");
  }
  if (state.tokensSpent + count > 2) {
    throw new RangeError("At most two Dice Tokens may be spent per turn");
  }
  const plan = planFirstRoll({
    diceTokens: player.diceTokens,
    tokensSpend: count,
    baseDice: state.dice.length,
    diceModifiers: modifiers,
  });
  state.dice = Array(plan.dice).fill(null);
  state.held = Array(plan.dice).fill(false);
  state.tokensSpent += plan.diceTokensSpent;
  player.diceTokens = plan.diceTokensRemaining;
  // Energy is deliberately untouched: the black/gold cube is a Dice Token.
  return state;
}

/** Mutates state, returns state; respects kept dice and the current roll limit. */
export function rollDice(state, random = Math.random) {
  requireDiceState(state);
  if (state.rollCount >= rollLimit(state)) throw new Error("Roll limit reached");
  if (typeof random !== "function") throw new TypeError("Random source must be a function");
  // Commit only after every random value validates; invalid RNG is atomic.
  const previous = state.rollCount;
  const before = [...state.dice];
  const dice = state.dice.map((face, i) =>
    state.rollCount === 0 || !state.held[i] ? nextFace(random) : face);
  // Count the PREVIOUS face of every die actually rerolled, not its newly
  // rolled face. The first physical roll is never an Omega reroll.
  // Keep counts in the saved turn ledger; the engine's
  // s6RerollRewards runtime job handles any Energy gain atomically.
  if (previous > 0 && state.turnData && typeof state.turnData === "object") {
    recordRerolledFaces(state, before,
      before.map((_, i) => i).filter(i => !state.held[i]));
  }
  state.dice = dice;
  state.rollCount++;
  return state;
}

/**
 * Reroll an explicitly selected subset of existing physical dice, without
 * spending a normal reroll opportunity. This is the common physical primitive
 * for the S6 optional abilities and Cat Eyes' compulsory selected die.
 *
 * Source roll must exist. Selecting an empty, duplicate, nonmatching or
 * out-of-range index is rejected before RNG is called. RNG failures are atomic.
 */
export function rerollSelectedDice(state, random, indices, {requiredFace = null, allMatching = false} = {}) {
  requireDiceState(state);
  const unlockedWindow = state.phase === "roll" ||
    (state.phase === "resolving" && state.window === "cat_eyes");
  if (!unlockedWindow || state.rollCount < 1 || state.roll !== null) {
    throw new Error("Special reroll requires an unresolved physical Roll");
  }
  if (!Array.isArray(indices) || !indices.length ||
      new Set(indices).size !== indices.length ||
      indices.some(i => !Number.isInteger(i) || i < 0 || i >= state.dice.length)) {
    throw new RangeError("Select a nonempty unique set of physical die indices");
  }
  if (typeof random !== "function") throw new TypeError("Random source must be a function");
  if (requiredFace !== null && !FACES.includes(requiredFace)) {
    throw new RangeError("Unsupported required die face");
  }
  if (requiredFace !== null && indices.some(i => state.dice[i] !== requiredFace)) {
    throw new RangeError("Every selected die must currently match the required face");
  }
  if (allMatching && (requiredFace === null ||
      indices.length !== state.dice.filter(face => face === requiredFace).length)) {
    throw new RangeError("This ability must reroll all matching dice");
  }
  // Draw every RNG result before touching either dice or audit ledger.
  const before = [...state.dice];
  const next = indices.map(() => nextFace(random));
  recordRerolledFaces(state, before, indices);
  indices.forEach((i, n) => { state.dice[i] = next[n]; });
  return state;
}

/**
 * Local-v2 action guard for three optional repeatable/once-only abilities.
 * The engine calls this with its actual RNG from dispatch('specialReroll').
 */
export function specialReroll(state, random, cardId, actorId, indices) {
  if (!state?.players || !Number.isInteger(state.activeIndex) ||
      state.players[state.activeIndex]?.id !== actorId) {
    throw new Error("Only the active Monster may request a special reroll");
  }
  const monster = state.players[state.activeIndex];
  if (!monster.alive || monster.hp <= 0) throw new Error("Eliminated Monster cannot reroll");
  const PEP = "energy-pep-song", DRONES = "event-aggravating-drones";
  const SHO = "evo-mothra-shobijin";
  if (cardId === PEP) {
    if (!monster.keeps.includes(PEP)) throw new Error("Pep Song Keep is not owned");
    return rerollSelectedDice(state, random, indices, {requiredFace: "claw"});
  }
  if (cardId === DRONES) {
    if (!state.market.includes(DRONES)) throw new Error("Aggravating Drones is not in play");
    return rerollSelectedDice(state, random, indices, {requiredFace: "energy"});
  }
  if (cardId === SHO) {
    if (actorId !== "mothra" || !monster.evolution?.active.includes(SHO)) {
      throw new Error("Shobijin must be active for Mothra");
    }
    if (state.turnData?.shobijinUsed) throw new Error("Shobijin already used this turn");
    rerollSelectedDice(state, random, indices, {requiredFace: "claw", allMatching: true});
    state.turnData.shobijinUsed = true;
    return state;
  }
  throw new RangeError("Unknown special reroll card: " + cardId);
}

/** Mutates state, returns state; held faces may change between allowed rolls. */
export function toggleHeld(state, index) {
  requireDiceState(state);
  if (state.rollCount === 0 || state.rollCount >= rollLimit(state)) {
    throw new Error("Dice can only be held between rolls");
  }
  if (!Number.isInteger(index) || index < 0 || index >= state.dice.length) {
    throw new RangeError("Invalid die index");
  }
  state.held[index] = !state.held[index];
  return state;
}

/**
 * Pure count of current physical faces; unrolled/null dice count as nothing.
 * Does not decide whether a Roll is final or trigger a card or healing effect.
 */
export function countRoll(state) {
  requireDiceState(state);
  const counts = Object.fromEntries(FACES.map(face => [face, 0]));
  for (const face of state.dice) {
    if (face !== null) counts[face]++;
  }
  return counts;
}
