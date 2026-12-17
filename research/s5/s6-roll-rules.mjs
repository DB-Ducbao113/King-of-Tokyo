/**
 * S6 dice/roll adapters grounded in 2026 S2 scanned card faces.
 *
 * Rules are deliberately finite. Missing IDs are not playable; a printed
 * condition without a verified timing/usage bound is not invented here.
 * Core must merge ROLL_RULES into RULES and ROLL_CARD_HANDLERS into handlers,
 * and validate two turnData fields: rerolledFaces and extraRerolls.
 *
 * Public actions (engine): roll, hold, resolveRoll, activateEvolution,
 * and choose({actorId,optionId,choiceVersion}). No direct job dispatch.
 *
 * S2 print: power-a.json (Omega Plant/Whip, Protective Barrier, Stasis),
 * evolution-a.json (From Another World, Mothra Energy Beams/Caterpillar),
 * official rules p5 (reroll vs locked Roll). Ambiguous effects such as
 * Pep Song, Drones, Cat Eyes, Filth Eater and Shobijin stay unsupported.
 */
import { FACES, active, player, has, job, gain, choice, option, log } from "./model.mjs";

const OMEGA_PLANT = "energy-omega-power-plant";
const OMEGA_WHIP = "energy-omega-whip";
const PROTECT = "energy-protective-barrier";
const STASIS = "energy-stasis-generator";
const EXTRA = "evo-ghidorah-from-another-world";
const BEAMS = "evo-mothra-energy-beams";
const CATERPILLAR = "evo-mothra-caterpillar-form";

const valid = n => Number.isSafeInteger(n) && n >= 0;
const ownTurn = (s, id) => active(s)?.id === id;
const owned = (s, id, cardId) => has(player(s, id), cardId);
const isLocked = (s, id) => ownTurn(s, id) && s.phase === "resolving"
  && s.window === "final_roll" && Array.isArray(s.roll?.results)
  && Array.isArray(s.roll?.usedModifiers) && s.roll.done.length === 0;
const pending = (s, face) => s.roll?.results?.filter(d =>
  d.status === "pending" && d.face === face) ?? [];

const convertChoice = (s, id, cardId, sourceFace, destinationFace, prompt) => {
  if (!isLocked(s, id) || !owned(s, id, cardId)) return [];
  const eligible = pending(s, sourceFace);
  if (!eligible.length) return [];
  return [choice(id, prompt, [
    ...eligible.map((d, index) => option(
      `${sourceFace}:${index + 1}`, `Convert ${index + 1} ${sourceFace} to ${destinationFace}`,
      [job("s6SetRollFaces", {
        playerId: id, cardId, from: sourceFace, to: destinationFace,
        dieIds: eligible.slice(0, index + 1).map(x => x.id),
      })],
    )),
    option("decline", "Keep original faces"),
  ])];
};

const rules = {
  [OMEGA_PLANT]: Object.freeze({
    // One Energy gained for every Energy face actually rerolled, including
    // repeated rerolls of the same die. This is NOT an Energy result grant.
    rerollReward: Object.freeze({ face: "energy", resource: "energy", perDie: 1 }),
  }),
  [OMEGA_WHIP]: Object.freeze({
    rollModifier: (s, id) => {
      if (!isLocked(s, id) || !owned(s, id, OMEGA_WHIP)) return [];
      const n = s.turnData?.rerolledFaces?.claw ?? 0;
      if (!valid(n)) throw new Error("Invalid cumulative Smash reroll count");
      return n ? [job("addSmashes", { playerId: id, amount: n, source: OMEGA_WHIP })] : [];
    },
  }),
  [PROTECT]: Object.freeze({
    rollModifier: (s, id) => {
      if (!isLocked(s, id) || !owned(s, id, PROTECT)) return [];
      const options = [];
      for (const [from, to] of [["heart", "claw"], ["claw", "heart"]]) {
        const dice = pending(s, from);
        for (let n = 1; n <= dice.length; n++) {
          options.push(option(`${from}:${n}`, `Use ${n} ${from} as ${to}`, [
            job("s6SetRollFaces", {
              playerId: id, cardId: PROTECT, from, to,
              dieIds: dice.slice(0, n).map(d => d.id),
            }),
          ]));
        }
      }
      return options.length ? [choice(id, "Protective Barrier: treat die faces as another result?", [
        ...options, option("decline", "Use printed die faces"),
      ])] : [];
    },
  }),
  [STASIS]: Object.freeze({ modifiers: Object.freeze({ stasisHearts: true }) }),
  [EXTRA]: Object.freeze({
    activation: Object.freeze({
      event: "manual",
      canActivate: (s, id) => ownTurn(s, id) && s.phase === "roll",
      jobs: (s, id) => ownTurn(s, id) && s.phase === "roll"
        ? [gain(id, "hp", 2, EXTRA), job("s6GrantRerolls", { playerId: id, amount: 2 })]
        : [],
    }),
  }),
  [BEAMS]: Object.freeze({
    rollModifier: (s, id) => {
      if (!isLocked(s, id) || !owned(s, id, BEAMS)) return [];
      const dice = s.roll.results.filter(d => d.status === "pending" && d.face !== "claw");
      return dice.length ? [choice(id, "Energy Beams: change one die to Smash?", [
        ...dice.map(d => option(d.id, `Change ${d.face} (${d.id})`, [
          job("s6SetRollFaces", {
            playerId: id, cardId: BEAMS, from: d.face, to: "claw", dieIds: [d.id],
          }),
        ])),
        option("decline", "Do not change a die"),
      ])] : [];
    },
  }),
  [CATERPILLAR]: Object.freeze({
    rollModifier: (s, id) => convertChoice(s, id, CATERPILLAR, "claw", "heart",
      "Caterpillar Form: count Smash as Heart?"),
  }),
};

export const ROLL_RULES = Object.freeze(Object.assign(Object.create(null), rules));

/** Invoked by the engine AFTER each normal public 'roll' action. */
export const ROLL_CARD_HANDLERS = Object.freeze({
  s6RerollRewards(s, j, api) {
    if (!ownTurn(s, j.playerId)) throw new Error("Reroll rewards belong to active player");
    const t = s.turnData ?? {};
    const faces = t.lastRerolledFaces ?? {};
    delete t.lastRerolledFaces; // exactly once per actual physical reroll
    const n = faces.energy ?? 0;
    if (!valid(n)) throw new TypeError("Invalid rerolled Energy count");
    if (n && owned(s, j.playerId, OMEGA_PLANT)) {
      api.prepend([gain(j.playerId, "energy", n, OMEGA_PLANT)]);
    }
  },

  /** A temporary Evolution grants two opportunities for the current turn. */
  s6GrantRerolls(s, j) {
    if (!ownTurn(s, j.playerId) || s.phase !== "roll" || j.amount !== 2) {
      throw new Error("From Another World requires an active Roll Dice phase");
    }
    if (!s.turnData) throw new Error("Missing turn ledger");
    const before = s.turnData.extraRerolls ?? 0;
    if (!valid(before) || !Number.isSafeInteger(before + 2)) {
      throw new RangeError("Invalid temporary reroll allowance");
    }
    s.turnData.extraRerolls = before + 2;
    s.maxRolls += 2;
    log(s, "extra_rerolls", { playerId: j.playerId, amount: 2, source: EXTRA });
  },

  /** Called only by a pending roll-modifier choice, never a direct UI action. */
  s6SetRollFaces(s, j) {
    if (!isLocked(s, j.playerId) || !owned(s, j.playerId, j.cardId)) {
      throw new Error("Dice conversion outside permitted Roll window");
    }
    if (![PROTECT, BEAMS, CATERPILLAR].includes(j.cardId) ||
        !FACES.includes(j.from) || !FACES.includes(j.to) ||
        !Array.isArray(j.dieIds) || j.dieIds.length === 0 ||
        new Set(j.dieIds).size !== j.dieIds.length) {
      throw new TypeError("Invalid dice conversion");
    }
    const pairs = {
      [PROTECT]: [["heart", "claw"], ["claw", "heart"]],
      [BEAMS]: FACES.filter(f => f !== "claw").map(f => [f, "claw"]),
      [CATERPILLAR]: [["claw", "heart"]],
    };
    if (!pairs[j.cardId].some(([from, to]) => from === j.from && to === j.to) ||
        (j.cardId === BEAMS && j.dieIds.length !== 1)) {
      throw new Error("Conversion not authorized by printed card");
    }
    const updated = j.dieIds.map(id => {
      const die = s.roll.results.find(d => d.id === id);
      if (!die || die.status !== "pending" || die.face !== j.from) {
        throw new Error("Only current unresolved die results can be converted");
      }
      return die;
    });
    for (const die of updated) {
      die.face = j.to;
      // Keep the physical locked Roll for print-face qualification and
      // replay evidence. Later modifiers see effective results/counts.
    }
    s.roll.counts = Object.fromEntries(FACES.map(face => [
      face, s.roll.results.filter(d => d.status !== "cancelled" && d.face === face).length,
    ]));
    log(s, "roll_face_changed", { playerId: j.playerId, cardId: j.cardId,
      from: j.from, to: j.to, count: updated.length });
  },
});
