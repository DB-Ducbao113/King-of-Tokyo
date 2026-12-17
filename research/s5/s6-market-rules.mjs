/**
 * S6 source-reviewed Power-card adapters (physical 2026 Godzilla print).
 *
 * Evidence: research/s2/card-mechanics.json and power-a/power-b.json.
 * Purchases dispatch through emit('purchase') including the newly owned Keep;
 * a free Discard dispatches only emit('play'), never purchase listeners.
 * The core handles atomic commit, damage, physical-card conservation, costs,
 * and choice versions. No additional physical cards or UI assumptions.
 */
import {
  FACES, active, player, living, survivors, job, gain, damage, choice,
  option, log,
} from "./model.mjs";
import { getCard } from "./registry.mjs";

export const S6_MARKET_IDS = Object.freeze({
  ALPHA: "energy-alpha-scavenger",
  TOSSING: "energy-tossing-cars",
  HEDRIUM: "energy-hedrium-attack",
  WITHIN: "energy-the-power-within",
  META: "energy-metamorphosis",
});

const { ALPHA, TOSSING, HEDRIUM, WITHIN, META } = S6_MARKET_IDS;

function ownPowerWindow(state, ownerId, event, cardId) {
  return event?.actorId === ownerId
    && event?.cardId === cardId
    && ["purchase", "play"].includes(event?.name)
    && active(state).id === ownerId;
}

/**
 * Count only the locked physical Roll: S2 BASE_RULES pp5-6 defines a Roll
 * as the dice kept after the Roll Dice phase. The later resolution can cancel
 * results, add virtual Smash, or convert 1 results, but does not mutate the
 * stored original physical faces. This adapter deliberately does NOT infer
 * that virtual faces qualify or that a converted face changes the Roll.
 *
 * S2 records these modified-face interactions as unadjudicated; this is a
 * bounded physical-Roll reading, not an independently verified IELLO ruling.
 * There is no Roll in a Buy-only restored scenario: no eligible dice faces.
 */
function physicalRoll(state, cardId) {
  const roll = state.roll;
  if (roll === null) return null;
  if (!roll || !Array.isArray(roll.faces) || !Array.isArray(roll.results)
      || roll.faces.length !== roll.results.length || state.phase !== "buy") {
    throw new Error("UNSUPPORTED_EFFECT: " + cardId + " requires a resolved locked Roll");
  }
  return roll.faces;
}

function hedriumJobs(state, ownerId, event) {
  if (!ownPowerWindow(state, ownerId, event, HEDRIUM)) return [];
  const faces = physicalRoll(state, HEDRIUM);
  if (!faces) return []; // The print explicitly requires a Roll THIS turn.
  const includesEveryPhysicalFace = FACES.every(face => faces.includes(face));
  if (!includesEveryPhysicalFace) return [];
  return [
    gain(ownerId, "vp", 4, HEDRIUM),
    gain(ownerId, "hp", 4, HEDRIUM),
    gain(ownerId, "energy", 4, HEDRIUM),
    damage(survivors(state).filter(p => p.id !== ownerId).map(p => p.id),
      4, ownerId, HEDRIUM),
  ];
}

function powerWithinJobs(state, ownerId, event) {
  if (!ownPowerWindow(state, ownerId, event, WITHIN)) return [];
  const faces = physicalRoll(state, WITHIN);
  if (!faces) return [];
  const ones = faces.filter(face => face === "1").length;
  return ones ? [gain(ownerId, "energy", 3 * ones, WITHIN)] : [];
}

function tossingCarsJobs(state, ownerId, event) {
  if (event?.name !== "purchase" || event?.actorId !== ownerId
      || active(state).id !== ownerId
      || getCard(event.cardId)?.deck !== "energy") return [];
  const owner = player(state, ownerId);
  if (!owner.keeps.includes(TOSSING)) return [];
  const targets = survivors(state).filter(p =>
    p.id !== ownerId && Boolean(p.tokyo) !== Boolean(owner.tokyo)).map(p => p.id);
  return targets.length ? [damage(targets, 1, ownerId, TOSSING)] : [];
}

/**
 * The S5 lifecycle emits 'yield' only after a genuine rolled-Smash Yield:
 * event.actorId = attacking active Monster; event.targetId = yielder.
 * Any swap is a physical Keep-for-Keep transfer, never an Evolution transfer.
 */
function metamorphosisYield(state, ownerId, event) {
  if (event?.name !== "yield" || event.targetId !== ownerId
      || event.actorId === ownerId || typeof event.actorId !== "string"
      || !player(state, ownerId).keeps.includes(META)) return [];
  const attacker = player(state, event.actorId);
  if (!living(attacker)) return [];
  const cards = attacker.keeps.filter(id => getCard(id)?.type === "keep");
  if (!cards.length) return [];
  return [choice(ownerId, "Metamorphosis: exchange this Keep for the attacker's Keep?", [
    option("decline", "Keep Metamorphosis"),
    ...cards.map(cardId => option(cardId, getCard(cardId).name, [
      job("metamorphosisSwap", { ownerId, attackerId: attacker.id, cardId }),
    ])),
  ])];
}

function discardEffect(cardId, fn) {
  return Object.freeze({ hooks: Object.freeze({
    purchase: (state, ownerId, event) => fn(state, ownerId, event),
    play: (state, ownerId, event) => fn(state, ownerId, event),
  }) });
}

export const MARKET_RULES = Object.freeze({
  [ALPHA]: Object.freeze({
    // The owned Keep enables a separate legal purchase source handled by
    // market.purchase with slot:{zone:'discard',cardId}. Bought Discard Powers
    // return to drawPile's bottom during market.settlePower.
  }),
  [TOSSING]: Object.freeze({ hooks: Object.freeze({ purchase: tossingCarsJobs }) }),
  [HEDRIUM]: discardEffect(HEDRIUM, hedriumJobs),
  [WITHIN]: discardEffect(WITHIN, powerWithinJobs),
  [META]: Object.freeze({ hooks: Object.freeze({ yield: metamorphosisYield }) }),
});

export const MARKET_HANDLERS = Object.freeze({
  metamorphosisSwap(state, task) {
    const { ownerId, attackerId, cardId } = task;
    if (ownerId === attackerId || getCard(cardId)?.type !== "keep") {
      throw new RangeError("Metamorphosis requires another Monster's Keep");
    }
    const owner = player(state, ownerId);
    const attacker = player(state, attackerId);
    const ownIndex = owner.keeps.indexOf(META);
    const theirIndex = attacker.keeps.indexOf(cardId);
    if (!living(owner) || !living(attacker) || ownIndex < 0 || theirIndex < 0) {
      throw new Error("Metamorphosis cards or owner no longer available");
    }
    owner.keeps.splice(ownIndex, 1, cardId);
    attacker.keeps.splice(theirIndex, 1, META);
    // Stored Energy belongs to the physical Teleporter Keep, not its old
    // holder. Transfer it along with the card, rather than duplicating it.
    if(cardId==="energy-quantum-teleporter"&&state.combat?.teleporterEnergy){
      const ledger=state.combat.teleporterEnergy;
      ledger[ownerId]=ledger[attackerId]??0;
      delete ledger[attackerId];
    }
    log(state, "metamorphosis_swap", { ownerId, attackerId, receivedId: cardId });
  },
});
