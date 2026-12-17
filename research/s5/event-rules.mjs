/**
 * Printed 2026 Event adapters, scoped to an actual market Event identity.
 *
 * Hooks are pure and return serializable jobs. The core is responsible for
 * enqueuing each hook exactly once per event/window, applying active modifiers
 * once per distinct market card, and removing a purchased Event BEFORE calling
 * purchase. These functions do not debit an Event's printed purchase cost.
 *
 * Source: S2 card-mechanics.json, BASE_RULES.md pp 5-8,
 * house-rules-v1.json cases CR-007, CR-008 and CR-015.
 */
import {
  player, survivors, otherIds, matching, eventActive,
  job, gain, loss, damage, choice, option,
} from "./model.mjs";

const EVENT = Object.freeze({
  ALARMS: "event-city-alarms",
  DISH: "event-satellite-dish",
  RAIN: "event-freezing-rain",
  ELECTRICAL: "event-electrical-phenomenon",
  MASER: "event-type-66-maser-beam-tank",
  GUARD: "event-national-guard",
  CIRCE: "event-circe-s-mutation",
  SOLDIERS: "event-super-soldiers",
  NETS: "event-giant-nets",
  MIASMA: "event-dark-miasma",
  DRONES: "event-aggravating-drones",
  SPOTLIGHTS: "event-blinding-spotlights",
  FLAMES: "event-city-in-flames",
});

// Event actorId represents the purchaser/revealer/turn-ending/rolling Monster.
// ownerId supplies the same actor when a core call omits event.actorId.
const actor = (ownerId, event) => event.actorId ?? ownerId;
const livingIds = s => survivors(s).map(p => p.id);
const loseAll = (s, resource, amount) =>
  survivors(s).map(p => loss(p.id, resource, amount));
const noJobs = () => [];

/** All four hook keys exist for every Event, including empty windows. */
function rule(id, implemented = {}, modifiers) {
  const hooks = {};
  for (const window of ["reveal", "purchase", "finalRoll", "endTurn"]) {
    const implementation = implemented[window] ?? noJobs;
    hooks[window] = (state, ownerId, event) => {
      if (event?.cardId !== id) return [];
      // The purchase path deliberately operates after market removal.
      if (window !== "purchase" && !eventActive(state, id)) return [];
      return implementation(state, actor(ownerId, event), event);
    };
  }
  const result = { hooks: Object.freeze(hooks) };
  if (modifiers) result.modifiers = Object.freeze({ ...modifiers });
  return Object.freeze(result);
}

/** Card-specific jobs join the core's generic job handlers. */
export const EVENT_HANDLERS = Object.freeze({
  /**
   * Present one mandatory decision. Zero-Energy players automatically lose 2 HP
   * (S2 local CR-007). Generic 'choice' handler should call api.choice(job).
   */
  satelliteChoice(state, task, api) {
    if (!eventActive(state, EVENT.DISH)) return;
    const { playerId } = task;
    const monster = player(state, playerId);
    if (monster.energy < 1) {
      api.prepend([loss(playerId, "hp", 2)]);
      return;
    }
    api.prepend([choice(playerId, "Satellite Dish: lose 2 Health or deposit 1 Energy", [
      option("lose_hp", "Lose 2 Health", [loss(playerId, "hp", 2)]),
      option("deposit_energy", "Deposit 1 Energy", [
        job("satelliteDeposit", { playerId, cardId: EVENT.DISH }),
      ]),
    ])]);
  },

  /** A single atomic transfer keeps the stored Energy ledger conserved. */
  satelliteDeposit(state, task, _api) {
    if (task.cardId !== EVENT.DISH || !eventActive(state, EVENT.DISH)) {
      throw new Error("Satellite Dish must be active to accept Energy");
    }
    const monster = player(state, task.playerId);
    if (!Number.isSafeInteger(monster.energy) || monster.energy < 1) {
      throw new RangeError("Satellite Dish requires one affordable Energy");
    }
    const ledger = state.eventStoredEnergy ?? (state.eventStoredEnergy = {});
    const stored = ledger[EVENT.DISH] ?? 0;
    if (!Number.isSafeInteger(stored) || stored < 0 || !Number.isSafeInteger(stored + 1)) {
      throw new RangeError("Invalid Satellite Dish stored Energy");
    }
    monster.energy -= 1;
    ledger[EVENT.DISH] = stored + 1;
  },

  /** Purchase has already removed the Event; payout is claimable once. */
  satelliteCollect(state, task, api) {
    if (task.cardId !== EVENT.DISH || eventActive(state, EVENT.DISH)) {
      throw new Error("Satellite Dish must be purchased before collecting Energy");
    }
    player(state, task.playerId);
    const ledger = state.eventStoredEnergy ?? (state.eventStoredEnergy = {});
    const stored = ledger[EVENT.DISH] ?? 0;
    if (!Number.isSafeInteger(stored) || stored < 0) {
      throw new RangeError("Invalid Satellite Dish stored Energy");
    }
    ledger[EVENT.DISH] = 0;
    if (stored > 0) api.prepend([gain(task.playerId, "energy", stored, EVENT.DISH)]);
  },

  /**
   * LOCAL V2 DECISION (not an official publisher ruling):
   * compare the purchaser's Victory Points with all living Monsters
   * immediately BEFORE the unconditional +2 VP. Ties qualify. The queued
   * unconditional gain always resolves first; this job applies the snapshotted
   * result, never compares against post-reward VP.
   */
  superSoldiersBonus(state, task, api) {
    if (task.cardId !== EVENT.SOLDIERS) throw new Error("Unknown Super Soldiers reward");
    if (typeof task.wasFewest !== "boolean") {
      throw new TypeError("Super Soldiers needs its pre-reward VP comparison");
    }
    player(state, task.playerId);
    if (task.wasFewest) {
      api.prepend([gain(task.playerId, "vp", 4, EVENT.SOLDIERS)]);
    }
  },
});

export const EVENT_RULES = Object.freeze({
  [EVENT.ALARMS]: rule(EVENT.ALARMS, {
    purchase: (_, actorId) => [gain(actorId, "dice_token", 3, EVENT.ALARMS)],
  }, { diceDelta: -1 }),

  [EVENT.DISH]: rule(EVENT.DISH, {
    endTurn: (_, actorId) => [job("satelliteChoice", { playerId: actorId, cardId: EVENT.DISH })],
    purchase: (_, actorId) => [
      gain(actorId, "vp", 2, EVENT.DISH),
      job("satelliteCollect", { playerId: actorId, cardId: EVENT.DISH }),
    ],
  }),

  [EVENT.RAIN]: rule(EVENT.RAIN, {
    purchase: (_, actorId, event) => [
      job("freezingRainChoice", { playerId: actorId, slot: event.slot }),
    ],
  }, { buyExclusive: EVENT.RAIN }),

  [EVENT.ELECTRICAL]: rule(EVENT.ELECTRICAL, {
    reveal: s => survivors(s).map(p => loss(p.id, "energy", Math.ceil(p.energy / 2))),
    purchase: (_, actorId) => [gain(actorId, "energy", 10, EVENT.ELECTRICAL)],
  }),

  [EVENT.MASER]: rule(EVENT.MASER, {
    purchase: (_, actorId) => [gain(actorId, "vp", 3, EVENT.MASER)],
  }, { damageOnVPGain: 1 }),

  [EVENT.GUARD]: rule(EVENT.GUARD, {
    reveal: s => loseAll(s, "vp", 2),
    purchase: (_, actorId) => [gain(actorId, "vp", 4, EVENT.GUARD)],
  }),

  [EVENT.CIRCE]: rule(EVENT.CIRCE, {
    reveal: () => [job("lockCirce", { cardId: EVENT.CIRCE })],
    purchase: (_, actorId, event) => [
      job("circeChoice", { playerId: actorId, slot: event.slot }),
    ],
  }),

  [EVENT.SOLDIERS]: rule(EVENT.SOLDIERS, {
    reveal: s => survivors(s).flatMap(p => [
      loss(p.id, "vp", 2),
      loss(p.id, "energy", 2),
    ]),
    purchase: (s, actorId) => [
      gain(actorId, "vp", 2, EVENT.SOLDIERS),
      job("superSoldiersBonus", {
        playerId: actorId,
        cardId: EVENT.SOLDIERS,
        wasFewest: survivors(s).every(p => player(s, actorId).vp <= p.vp),
      }),
    ],
  }),

  [EVENT.NETS]: rule(EVENT.NETS, {
    purchase: (_, actorId) => [gain(actorId, "vp", 3, EVENT.NETS)],
  }, { entryVPBlocked: true }),

  [EVENT.MIASMA]: rule(EVENT.MIASMA, {
    purchase: (_, actorId) => [gain(actorId, "hp", 4, EVENT.MIASMA)],
  }, { healBlocked: true }),

  [EVENT.DRONES]: rule(EVENT.DRONES, {
    purchase: (s, actorId) => [
      gain(actorId, "vp", player(s, actorId).keeps.length, EVENT.DRONES),
    ],
  }, { alwaysRerollFace: "energy" }),

  [EVENT.SPOTLIGHTS]: rule(EVENT.SPOTLIGHTS, {
    purchase: (_, actorId) => [gain(actorId, "vp", 2, EVENT.SPOTLIGHTS)],
  }, { rerollDelta: -1 }),

  [EVENT.FLAMES]: rule(EVENT.FLAMES, {
    finalRoll: (s, actorId) =>
      matching(s, 4) ? [damage(livingIds(s), 1, actorId, EVENT.FLAMES)] : [],
    purchase: (s, actorId) => [
      damage(otherIds(s, actorId), 1, actorId, EVENT.FLAMES),
    ],
  }),
});
