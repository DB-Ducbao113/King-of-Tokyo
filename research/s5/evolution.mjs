/**
 * S5 Evolution ownership/zones only (official 2026 rulebook p8).
 * Every owner keeps an independent {draw, hand, discard, active} record of IDs.
 * Only shuffle/createEvolutionZones are pure; remaining helpers mutate zones.
 * The caller decides when an Evolution can be offered or activated and applies
 * the printed card effect separately.
 */

function nextIndex(random, length) {
  const value = random();
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value >= 1) {
    throw new RangeError("Random source must return a number in [0, 1)");
  }
  return Math.floor(value * length);
}

function checkIDs(ids, name) {
  if (!Array.isArray(ids) || ids.some(id => typeof id !== "string" || !id.trim())
      || new Set(ids).size !== ids.length) {
    throw new TypeError(name + " must contain unique, nonempty card IDs");
  }
}

function checkZones(zones) {
  if (!zones || typeof zones !== "object") {
    throw new TypeError("Evolution zones must be an object");
  }
  const ids = [];
  for (const key of ["draw", "hand", "discard", "active"]) {
    if (!Array.isArray(zones[key])) throw new TypeError("Missing Evolution zone: " + key);
    ids.push(...zones[key]);
  }
  checkIDs(ids, "Evolution zones");
}

/** Pure Fisher-Yates shuffle; makes a new array without mutating its input. */
export function shuffle(items, random = Math.random) {
  if (!Array.isArray(items)) throw new TypeError("Expected an array of cards");
  if (typeof random !== "function") throw new TypeError("Random source must be a function");
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = nextIndex(random, i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Pure: initialize one owner's deck from its unique card IDs (8 in print). */
export function createEvolutionZones(ids, random = Math.random) {
  checkIDs(ids, "Evolution deck");
  return { draw: shuffle(ids, random), hand: [], discard: [], active: [] };
}

/**
 * Mutates zones.draw/discard and returns up to two offered IDs, off-zone until
 * chosen. Draws from the end of the deck. Only this owner's discard is recycled
 * if the draw pile runs out; in-hand/active/offered cards are never recycled.
 */
export function offerEvolution(zones, random = Math.random) {
  checkZones(zones);
  if (typeof random !== "function") throw new TypeError("Random source must be a function");
  // Stage changes until every possible reshuffle has succeeded.
  const draw = [...zones.draw];
  let discard = [...zones.discard];
  const offer = [];
  while (offer.length < 2) {
    if (!draw.length) {
      if (!discard.length) break;
      draw.push(...shuffle(discard, random));
      discard = [];
    }
    offer.push(draw.pop());
  }
  zones.draw = draw;
  zones.discard = discard;
  return offer;
}

/**
 * Mutates zones and consumes the offered array; returns the chosen card ID.
 * Setup returns the unwanted card to the shuffled draw pile. Later 3-Heart
 * rewards place the unwanted card in this owner's discard. Does not decide
 * whether the caller is in a legal setup/after-Resolve-Dice timing window.
 */
export function chooseEvolution(zones, offer, id, { setup = false, random = Math.random } = {}) {
  checkZones(zones);
  if (!Array.isArray(offer) || offer.length < 1 || offer.length > 2) {
    throw new RangeError("An offer must contain one or two cards");
  }
  checkIDs(offer, "Evolution offer");
  if (!offer.includes(id)) throw new RangeError("Chosen Evolution is not in the offer");
  if (typeof setup !== "boolean") throw new TypeError("Setup must be a boolean");
  if (offer.some(cardId => ["draw", "hand", "discard", "active"]
    .some(key => zones[key].includes(cardId)))) {
    throw new RangeError("Offered Evolution already belongs to a zone");
  }
  const unwanted = offer.filter(cardId => cardId !== id);
  const draw = setup ? shuffle([...zones.draw, ...unwanted], random) : zones.draw;
  zones.draw = draw;
  zones.hand.push(id);
  if (!setup) zones.discard.push(...unwanted);
  offer.length = 0; // Prevent choosing the same offer twice.
  return id;
}

/**
 * Mutates zones and returns the activated ID. A Temporary card is consumed
 * into discard after activation; a Permanent remains face-up in active.
 * Caller owns card-specific costs, printed effects and timing restrictions.
 */
export function activateEvolution(zones, id, type) {
  checkZones(zones);
  if (type !== "temporary" && type !== "permanent") {
    throw new TypeError("Evolution type must be temporary or permanent");
  }
  const index = zones.hand.indexOf(id);
  if (index < 0) throw new RangeError("Evolution is not in this owner's hand");
  zones.hand.splice(index, 1);
  zones[type === "temporary" ? "discard" : "active"].push(id);
  return id;
}
