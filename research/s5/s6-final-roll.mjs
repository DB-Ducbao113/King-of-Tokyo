/**
 * Local-v2 adjudications for five previously blocked 2026 card identities.
 *
 * Pep Song / Aggravating Drones / Shobijin use the public specialReroll
 * action with explicit die indices. They never insert an automatic reroll
 * loop and never consume one of the normal rollCount opportunities.
 *
 * Cat Eyes interrupts another Monster's request to lock its Roll; Hedorah
 * chooses exactly one die to force-reroll or declines. The RNG-dependent
 * handler lives in makeRollHandlers(random), so the engine supplies its own
 * RNG and the existing Omega reroll ledger is shared.
 *
 * Cunning Plan uses the normal temporary-Evolution lifecycle reaction
 * window after all roll modifiers and before the first resolved dice group.
 *
 * These are explicit local-v2 decisions, not independently verified IELLO
 * rulings. Source IDs: S2 power-a, events, evolution-a/b, rulebook p5.
 */
import { EVENT_RULES } from "./event-rules.mjs";
import { POWER_RULES } from "./power-rules.mjs";
import { active, player, living, count, job, gain, choice, option } from "./model.mjs";

export const FINAL_ROLL_IDS = Object.freeze({
  pep: "energy-pep-song",
  drones: "event-aggravating-drones",
  shobijin: "evo-mothra-shobijin",
  eyes: "evo-hedorah-cat-eyes",
  cunning: "evo-ghidorah-cunning-plan",
});

const finalRule = value => Object.freeze(value);
export const FINAL_ROLL_RULES = Object.freeze({
  [FINAL_ROLL_IDS.pep]: finalRule({
    ...POWER_RULES[FINAL_ROLL_IDS.pep],
    specialRerollFace: "claw",
    rerollPolicy: "repeatable_subset",
  }),
  [FINAL_ROLL_IDS.drones]: finalRule({
    // Preserve the Event's own purchase reward and all printed listeners.
    ...EVENT_RULES[FINAL_ROLL_IDS.drones],
    specialRerollFace: "energy",
    rerollPolicy: "repeatable_subset",
  }),
  [FINAL_ROLL_IDS.shobijin]: finalRule({
    specialRerollFace: "claw",
    rerollPolicy: "once_per_turn_all",
  }),
  [FINAL_ROLL_IDS.eyes]: finalRule({ reactionOnly: true }),
  [FINAL_ROLL_IDS.cunning]: finalRule({
    activation: Object.freeze({event: "reaction", window: "s6FinalRoll"}),
    reactions: Object.freeze({
      s6FinalRoll: (s, ownerId, event) => {
        if (event?.actorId !== ownerId || active(s)?.id !== ownerId ||
            s.phase !== "resolving" || !living(player(s, ownerId))) return [];
        // Counts are the EFFECTIVE faces after all roll modifiers, not the
        // immutable initial physical faces or subsequent group consumption.
        const energy = count(s, "energy");
        return energy > 0 ? [gain(ownerId, "vp", energy, FINAL_ROLL_IDS.cunning)] : [];
      },
    }),
  }),
});

/** Stateless Cat Eyes offer, followed by the RNG-bound chosen-die handler. */
export const FINAL_ROLL_HANDLERS = Object.freeze({
  s6CatEyesWindow(s, _j, api) {
    if (!s.rollCount || s.phase !== "resolving" || s.window !== "cat_eyes" ||
        s.roll !== null ||
        s.dice.some(face => face === null)) {
      throw new Error("Cat Eyes window requires an actual unlocked Roll");
    }
    const roller = active(s);
    const hedorah = s.players.find(p => p.id === "hedorah" && living(p) &&
      p.id !== roller.id && p.tokyo !== null &&
      p.evolution.active.includes(FINAL_ROLL_IDS.eyes));
    if (!hedorah) return;

    api.prepend([choice(hedorah.id,
      "Cat Eyes: force one opponent die to reroll before the Roll locks?", [
        ...s.dice.map((face, i) => option("die-" + i, `Reroll ${face} (die ${i})`, [
          job("s6CatEyesReroll", {
            ownerId: hedorah.id, actorId: roller.id, index: i,
          }),
        ])),
        option("decline", "Do not force a reroll"),
      ])]);
  },
});
