/**
 * S6 FINAL market adapters, based on expressly adopted LOCAL V2 decisions.
 *
 * Primal Roar physical source: research/s2/power-b.json
 *   energy-primal-roar (keep, cost 3), on_turn_end:
 *   other Monsters lose 1 Energy for every unused reroll opportunity.
 *
 * LOCAL V2 (NOT an IELLO/publisher adjudication): count only unused normal
 * rerolls, not the mandatory first roll or selective bonus rerolls:
 *
 *   max(0, maxRolls - max(1, rollCount))
 *
 * s.maxRolls includes any additional normal reroll opportunities. The active
 * Monster's rollCount counts actual normal rolls (first roll included); special
 * selective bonus rerolls have separate bookkeeping and do not increase it.
 *
 * Super Soldiers' local-v2 purchase resolution is in event-rules.mjs; it uses
 * a pre-reward fewest-VP snapshot. It is NOT duplicated in this registry.
 */
import {active,player,survivors,loss} from "./model.mjs";

export const PRIMAL_ROAR = "energy-primal-roar";

function primalRoarEndTurn(s, ownerId, event) {
  if(event?.name!=="endTurn" || event.actorId!==ownerId ||
     active(s).id!==ownerId || !player(s,ownerId).keeps.includes(PRIMAL_ROAR)) return [];
  const maxRolls=s.maxRolls,rollCount=s.rollCount;
  if(!Number.isSafeInteger(maxRolls)||maxRolls<1||
     !Number.isSafeInteger(rollCount)||rollCount<0||rollCount>maxRolls)
    throw new RangeError("Invalid normal reroll counters for Primal Roar");
  const remaining=Math.max(0,maxRolls-Math.max(1,rollCount));
  if(remaining===0)return [];
  return survivors(s).filter(p=>p.id!==ownerId)
    .map(p=>loss(p.id,"energy",remaining));
}

export const FINAL_MARKET_RULES=Object.freeze({
  [PRIMAL_ROAR]:Object.freeze({hooks:Object.freeze({
    endTurn:primalRoarEndTurn,
  })}),
});

/** No custom effect jobs needed: uses the core's standard nonnegative loss. */
export const FINAL_MARKET_HANDLERS=Object.freeze({});
