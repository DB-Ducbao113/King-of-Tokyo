/**
 * Reviewed 2026 Godzilla Energy/Power card adapters.
 *
 * Sources: S2 power-a.json / power-b.json, BASE_RULES.md and
 * house-rules-v1.json (especially S2-CR-002/003/013/014/015).
 * Only keys below are wired; missing cards must be reported as
 * UNSUPPORTED_EFFECT by callers. Modifier-only and reaction-only entries
 * are delegated explicitly to the S5 core, not claimed as self-contained.
 *
 * API:
 *   POWER_RULES[cardId].hooks[window]?.(state, ownerId, event) -> job[]
 *   POWER_RULES[cardId].rollModifier?.(state, ownerId) -> job[]
 *   POWER_RULES[cardId].modifiers -> passive flags for the core
 *   POWER_RULES[cardId].activation -> {event, canActivate, jobs}
 *   powerHookJobs(state, window, ownerId, event) -> job[]
 *   powerRollModifierJobs(state, ownerId, cardId) -> job[]
 *
 * windows: purchase, play, finalRoll, startTurn, endTurn, enterTokyo,
 * afterDamage. "purchase" happens AFTER the bought Keep is added to the
 * buyer's keeps (the newly bought Keep hears its own purchase); bought
 * Discard Powers run their own purchase hook once. "play" is for a Discard
 * played without buying and NEVER notifies Keep purchase listeners.
 *
 * All rule functions are pure: they only return JSON-serializable jobs.
 * EffectRuntime and core handlers mutate the caller's draft. The caller
 * owns transaction boundaries:
 *
 *   const draft = structuredClone(current);
 *   runtime.run(draft, powerHookJobs(draft, "purchase", buyerId, event));
 *   current = draft; // only if run succeeds; choose() likewise uses a draft
 *
 * The core owns per-card/per-final-Roll once-only tracking, active timing,
 * payments, damage/victory checkpoints and all built-in job kinds. Its
 * extraTurn handler appends normally and prepends when immediate:true.
 * skipToEnd must retain ordinary end-turn effects. A terminal game handler
 * can clear state.queue.length=0; EffectRuntime then stops naturally.
 */
import {
  FACES, player, active, survivors, has, count, matching,
  job, gain, loss, damage, optional,
} from "./model.mjs";
import { getCard } from "./registry.mjs";

const POWER_WINDOWS = Object.freeze([
  "purchase", "play", "finalRoll", "startTurn", "endTurn", "enterTokyo", "afterDamage",
]);
const asObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isOwner = (s, ownerId, cardId) => has(player(s, ownerId), cardId);
const onOwnTurn = (s, ownerId, event) =>
  event?.actorId === ownerId && active(s)?.id === ownerId;
const onOwnPurchase = (s, ownerId, event) =>
  event?.actorId === ownerId && getCard(event?.cardId)?.deck === "energy";
const readyRoll = s => asObject(s.roll) && asObject(s.roll.counts) && Array.isArray(s.roll.faces);
const ownFinalRoll = (s, ownerId, event) =>
  readyRoll(s) && onOwnTurn(s, ownerId, event);
const rollModifierReady = (s, ownerId, cardId) =>
  readyRoll(s) && active(s)?.id === ownerId && isOwner(s, ownerId, cardId);
const nonnegative = n => Number.isSafeInteger(n) && n >= 0;
const noSmashes = s => count(s, "claw") === 0 && (s.roll?.virtualSmashes ?? 0) === 0;
const addSmashes = (ownerId, amount, source) =>
  amount > 0 ? [job("addSmashes", { playerId: ownerId, amount, source })] : [];

function totalSmashes(s) {
  const virtual = s.roll?.virtualSmashes ?? 0;
  if (!nonnegative(virtual)) throw new TypeError("roll.virtualSmashes must be nonnegative");
  return count(s, "claw") + virtual;
}
// A distinct earlier modifier's virtual Smash faces qualify later checks.
const fourOfKind = s => matching(s, 4) || totalSmashes(s) >= 4;

function selfPurchaseBonus(s, ownerId, event, cardId, resource, amount) {
  return onOwnPurchase(s, ownerId, event) && event.cardId === cardId
    ? [gain(ownerId, resource, amount, cardId)] : [];
}

function discardEffect(cardId, effect) {
  const apply = (s, ownerId, event) =>
    onOwnPurchase(s, ownerId, event) && event.cardId === cardId
      ? effect(s, ownerId) : [];
  return { hooks: { purchase: apply, play: apply } };
}

const rules = {
  // Passive modifiers are consumed by the core during the appropriate
  // window. The core must never infer timing from these flags alone.
  "energy-gravity-beams": { modifiers: { smashAll: true } },
  "energy-energy-pulse": { modifiers: { energyPulse: true } },
  "energy-giant-brain": { modifiers: { rerollDelta: 1 } },
  "energy-pep-song": { modifiers: { alwaysRerollFace: "claw" } },
  "energy-out-of-reach": { modifiers: { outOfReach: true } },
  "energy-smoke-cannister": { reactionOnly: true },
  "energy-stink-cannister": { reactionOnly: true },

  "energy-beak-and-talons": {
    hooks: {
      endTurn: (s, ownerId, event) => onOwnTurn(s, ownerId, event)
        ? [gain(ownerId, "diceTokens", 1, "energy-beak-and-talons")] : [],
    },
  },
  "energy-urban-remodeler": {
    hooks: {
      enterTokyo: (s, ownerId, event) => event?.actorId === ownerId
        && (event.enteredId === undefined || event.enteredId === ownerId)
        ? [gain(ownerId, "diceTokens", 1, "energy-urban-remodeler")] : [],
    },
  },
  "energy-film-crew": {
    hooks: {
      startTurn: (s, ownerId, event) => onOwnTurn(s, ownerId, event)
        ? [gain(ownerId, "vp", 1, "energy-film-crew")] : [],
    },
  },
  "energy-monstrous-nuance": {
    hooks: {
      finalRoll: (s, ownerId, event) => ownFinalRoll(s, ownerId, event)
        && count(s, "1") > 0
        ? [gain(ownerId, "vp", count(s, "1"), "energy-monstrous-nuance")] : [],
    },
  },
  "energy-wind-gust": {
    hooks: {
      finalRoll: (s, ownerId, event) => ownFinalRoll(s, ownerId, event)
        && fourOfKind(s)
        ? [gain(ownerId, "diceTokens", 1, "energy-wind-gust")] : [],
    },
  },
  "energy-mechanical-armageddon": {
    hooks: {
      finalRoll: (s, ownerId, event) => readyRoll(s)
        && event?.actorId !== ownerId
        && typeof event?.actorId === "string"
        && survivors(s).some(p => p.id === event.actorId)
        && noSmashes(s)
        ? [damage([event.actorId], 2, ownerId, "energy-mechanical-armageddon")] : [],
    },
  },
  "energy-magnetic-field": {
    hooks: {
      finalRoll: (s, ownerId, event) => {
        if (!ownFinalRoll(s, ownerId, event) || !fourOfKind(s)) return [];
        const alive = survivors(s);
        if (!alive.some(p => p.id === ownerId)) return [];
        const maxVP = Math.max(...alive.map(p => p.vp));
        const victims = alive.filter(p => p.id !== ownerId && p.vp === maxVP && p.vp > 0);
        // Resolve leaders from one snapshot, never sequentially recalculate
        // the maximum after the first victim loses one VP.
        return victims.flatMap(victim => [
          loss(victim.id, "vp", 1),
          gain(ownerId, "vp", 1, "energy-magnetic-field"),
        ]);
      },
    },
  },
  "energy-ambulance": {
    hooks: {
      purchase: (s, ownerId, event) => onOwnPurchase(s, ownerId, event)
        ? [gain(ownerId, "hp", 1, "energy-ambulance")] : [],
    },
  },
  "energy-static-collector": {
    hooks: {
      purchase: (s, ownerId, event) => {
        if (!onOwnPurchase(s, ownerId, event)) return [];
        const jobs = [gain(ownerId, "energy", 1, "energy-static-collector")];
        // S2-CR-013: self-purchase returns both its generic +1 and
        // its own printed +3, AFTER the four-Energy market cost.
        if (event.cardId === "energy-static-collector") {
          jobs.push(gain(ownerId, "energy", 3, "energy-static-collector-self"));
        }
        return jobs;
      },
    },
  },
  "energy-chronocure": {
    hooks: {
      finalRoll: (s, ownerId, event) => ownFinalRoll(s, ownerId, event)
        && count(s, "heart") >= 4
        ? [optional(ownerId, "Take an additional turn with Chronocure?", [
            job("extraTurn", { playerId: ownerId, source: "chronocure", immediate: false }),
          ])]
        : [],
    },
  },
  "energy-and-action": {
    activation: {
      event: "manual",
      canActivate: (s, ownerId) => {
        const window = s?.window ?? s?.phase;
        return window === "before_roll_resolve"
          && s?.phase !== "finished"
          && active(s)?.id === ownerId
          && readyRoll(s)
          && isOwner(s, ownerId, "energy-and-action");
      },
      jobs: (s, ownerId) => {
        if (!rules["energy-and-action"].activation.canActivate(s, ownerId)) {
          throw new RangeError("And... Action! is only playable by the active owner before resolving the Roll");
        }
        // Schedule the immediate next turn before the current turn is
        // shortened. End-turn triggers still execute (S2-CR-003).
        return [
          job("discardKeep", { playerId: ownerId, cardId: "energy-and-action" }),
          job("extraTurn", { playerId: ownerId, source: "and_action", immediate: true }),
          job("skipToEnd", { playerId: ownerId, runEndTurn: true }),
        ];
      },
    },
  },
  "energy-heat-ray": {
    rollModifier: (s, ownerId) => rollModifierReady(s, ownerId, "energy-heat-ray")
      && count(s, "2") >= 3
      ? addSmashes(ownerId, 2, "energy-heat-ray") : [],
  },
  "energy-space-beams": {
    rollModifier: (s, ownerId) => rollModifierReady(s, ownerId, "energy-space-beams")
      && ["1", "2", "3"].every(face => count(s, face) === 0)
      ? addSmashes(ownerId, 2, "energy-space-beams") : [],
  },
  "energy-cross-attack-beam": {
    rollModifier: (s, ownerId) => rollModifierReady(s, ownerId, "energy-cross-attack-beam")
      ? addSmashes(ownerId, Math.floor(totalSmashes(s) / 2), "energy-cross-attack-beam") : [],
  },
  "energy-predatory-nature": {
    rollModifier: (s, ownerId) => rollModifierReady(s, ownerId, "energy-predatory-nature")
      ? addSmashes(ownerId, count(s, "1"), "energy-predatory-nature") : [],
  },

  // Discard effects have separate purchase/play dispatch. A free play
  // resolves the printed effect but triggers NO Keep purchase listeners.
  "energy-neo-barrier": discardEffect("energy-neo-barrier", (_s, ownerId) => [
    gain(ownerId, "vp", 1, "energy-neo-barrier"),
    gain(ownerId, "hp", 2, "energy-neo-barrier"),
    gain(ownerId, "energy", 2, "energy-neo-barrier"),
  ]),
  "energy-easily-scared": discardEffect("energy-easily-scared", (_s, ownerId) => [
    job("easilyScared", { playerId: ownerId, cardId: "energy-easily-scared" }),
  ]),
};

const freezeRule = rule => {
  if (rule.hooks) Object.freeze(rule.hooks);
  if (rule.modifiers) Object.freeze(rule.modifiers);
  if (rule.activation) Object.freeze(rule.activation);
  return Object.freeze(rule);
};

/** A deliberately finite capability set; unlisted Power IDs are unsupported. */
export const POWER_RULES = Object.freeze(Object.assign(
  Object.create(null),
  Object.fromEntries(Object.entries(rules).map(([id, rule]) => [id, freezeRule(rule)])),
));

/** The generic core owns all job kinds used here, including easilyScared. */
export const POWER_HANDLERS = Object.freeze({});

export function getPowerRule(cardId) {
  if (!Object.hasOwn(POWER_RULES, cardId)) {
    throw new Error(`UNSUPPORTED_EFFECT: ${String(cardId)}`);
  }
  return POWER_RULES[cardId];
}

/**
 * Collect Keep listeners in the owner's physical kept-card order. Purchase
 * also invokes the bought Discard's own hook, once; free Discard plays invoke
 * only that card. The caller must dispatch per owner/window and deduplicate
 * each card instance per roll/turn window.
 */
export function powerHookJobs(s, window, ownerId, event = {}) {
  if (!POWER_WINDOWS.includes(window)) throw new RangeError(`Unsupported Power window: ${window}`);
  if (!asObject(event)) throw new TypeError("Power hook event must be an object");
  const owner = player(s, ownerId);
  if (!Array.isArray(owner.keeps)) throw new TypeError("Owner keeps must be an array");
  if (window === "purchase" || window === "play") {
    if (typeof event.actorId !== "string" || typeof event.cardId !== "string") {
      throw new TypeError("Purchase/play event requires actorId and cardId");
    }
    if (event.actorId !== ownerId) return [];
    if (window === "purchase" && (event.freePlay === true || event.isPurchase === false)) {
      throw new RangeError("A free play cannot enter the purchase window");
    }
    const bought = getCard(event.cardId);
    if (!bought || bought.deck !== "energy") {
      throw new Error(`UNSUPPORTED_EFFECT: unrecognized Power card ${event.cardId}`);
    }
    if (window === "play") {
      if (bought.type !== "discard") {
        throw new RangeError("Free-playing a Keep or Event requires its separate lifecycle adapter");
      }
      return getPowerRule(event.cardId).hooks?.play?.(s, ownerId, event) ?? [];
    }
  }

  const jobs = [];
  for (const cardId of owner.keeps) {
    const rule = getPowerRule(cardId);
    if (rule.hooks?.[window]) jobs.push(...rule.hooks[window](s, ownerId, event));
  }
  if (window === "purchase" && getCard(event.cardId).type === "discard") {
    const rule = getPowerRule(event.cardId);
    jobs.push(...(rule.hooks?.purchase?.(s, ownerId, event) ?? []));
  }
  return jobs;
}

/**
 * Evaluate ONE owned modifier against the current Roll. The core executes
 * its jobs before evaluating the next distinct card chosen by the player;
 * virtual Smashes enter roll.virtualSmashes, never the physical faces array.
 */
export function powerRollModifierJobs(s, ownerId, cardId) {
  const rule = getPowerRule(cardId);
  if (!isOwner(s, ownerId, cardId)) throw new RangeError("Roll modifier is not owned by the Monster");
  return rule.rollModifier?.(s, ownerId) ?? [];
}
