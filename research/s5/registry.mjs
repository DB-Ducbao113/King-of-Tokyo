/**
 * S5 metadata registry. The compiled S2 catalog describes printed cards;
 * it is not a list of implemented effects or legal playable cards.
 */
import source from "../s2/card-mechanics.json" with { type: "json" };

const ENERGY_TYPES = new Set(["keep", "discard", "event"]);
const EVOLUTION_TYPES = new Set(["permanent", "temporary"]);
const MONSTERS = new Set([
  "godzilla", "ghidorah", "mothra", "rodan", "hedorah", "mechagodzilla",
]);
const ART_ROOT = "assets/card-scans/atlas-cards";

function deepFreeze(value) {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

function invalid(id, field) {
  throw new TypeError(`Invalid card ${id}: ${field}`);
}

/** Create an independent ID-indexed Map of deeply frozen metadata records. */
export function createRegistry(records) {
  if (!Array.isArray(records)) throw new TypeError("Card records must be an array");
  const registry = new Map();
  for (const record of records) {
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      throw new TypeError("Card record must be an object");
    }
    const { id, deck, type, cost, monster } = record;
    if (typeof id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
      invalid(String(id), "id");
    }
    if (registry.has(id)) throw new Error(`Duplicate card ID: ${id}`);
    if (typeof record.name !== "string" || !record.name.trim()) invalid(id, "name");

    if (deck === "energy") {
      if (!ENERGY_TYPES.has(type)) invalid(id, "type for energy deck");
      if (!Number.isSafeInteger(cost) || cost < 0) invalid(id, "energy cost");
      if (monster != null) invalid(id, "energy cards cannot belong to a monster");
    } else if (deck === "evolution") {
      if (!EVOLUTION_TYPES.has(type)) invalid(id, "type for evolution deck");
      if (cost !== null) invalid(id, "evolution cost must be null");
      if (!MONSTERS.has(monster)) invalid(id, "evolution monster");
    } else {
      invalid(id, "deck");
    }

    const native = `${ART_ROOT}/native/${id}.png`;
    const derived4k = `${ART_ROOT}/4k/${id}.webp`;
    if (record.evidence?.image !== undefined && record.evidence.image !== native) {
      invalid(id, "native evidence image path");
    }
    for (const key of ["timing", "conditions", "actions"]) {
      if (record[key] !== undefined && !Array.isArray(record[key])) invalid(id, key);
    }

    registry.set(id, deepFreeze({
      ...structuredClone(record),
      monster: monster ?? null,
      native,
      derived4k,
      // S2 metadata cannot establish runtime effect support.
      gameplay_implementation_verified: false,
    }));
  }
  return registry;
}

/** Object.freeze alone does not prevent Map#set/delete/clear. */
function readonlyMap(map) {
  const reject = () => { throw new TypeError("CATALOG is read-only"); };
  const readMethods = new Set(["get", "has", "entries", "keys", "values", Symbol.iterator]);
  let view;
  view = new Proxy(map, {
    get(target, key) {
      if (key === "set" || key === "delete" || key === "clear") return reject;
      if (key === "forEach") {
        return (callback, thisArg) => {
          if (typeof callback !== "function") throw new TypeError("Expected callback");
          target.forEach((value, id) => callback.call(thisArg, value, id, view));
        };
      }
      if (readMethods.has(key)) return target[key].bind(target);
      return Reflect.get(target, key, key === "size" ? target : view);
    },
  });
  return Object.freeze(view);
}

const registry = createRegistry(source.cards);
if (registry.size !== 98) throw new Error(`Expected 98 S2 cards; got ${registry.size}`);

/** Complete immutable metadata catalog, independent of playable support. */
export const CATALOG = readonlyMap(registry);

/** Unknown IDs return undefined; callers must explicitly handle missing cards. */
export function getCard(id) {
  return CATALOG.get(id);
}
