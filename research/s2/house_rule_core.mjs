/**
 * Godzilla 2026 — S2 local house-rule decision engine, version 1.
 *
 * Pure reference functions. Every disputed rule is labeled as a
 * LOCAL INTERPRETATION in house-rules-v1.json. These models are
 * intentionally separate from game.mjs and do not claim IELLO approval.
 */

const nonnegative = (value, key) => {
  if (!Number.isInteger(value) || value < 0) throw new RangeError(key+" must be a nonnegative integer");
  return value;
};
const copy = value => structuredClone(value);
const alive = p => p.hp > 0 && p.alive !== false;
const validFaces = new Set(["1", "2", "3", "heart", "energy", "claw"]);

export function checkpointVictory({players,activeId,checkpoint}) {
  if (!Array.isArray(players) || players.length < 2 || players.length > 6)
    throw new TypeError("Expected 2–6 Monsters");
  const live = players.filter(alive);
  if (checkpoint !== "after_atomic_elimination" && checkpoint !== "end_of_turn")
    throw new RangeError("Unknown victory checkpoint");
  if (live.length === 0) return {status:"draw",winnerId:null,reason:"all_eliminated"};
  if (live.length === 1) return {status:"win",winnerId:live[0].id,reason:"last_survivor"};
  if (checkpoint === "after_atomic_elimination") return {status:"continue",winnerId:null};
  const current = live.find(p=>p.id===activeId);
  if (!current) return {status:"continue",winnerId:null};
  for (const p of live) nonnegative(p.vp,"VP");
  nonnegative(current.energy,"Energy");
  // Official 2026 rulebook p7: any living Monster with 20 VP wins at the
  // end of the turn, even when a card granted VP during another turn.
  // If several qualify, prioritize the active Monster, then seating order.
  // This simultaneous-qualifier priority is a local deterministic ruling.
  const vpWinner = current.vp>=20?current:live.find(p=>p.vp>=20);
  if (vpWinner) return {status:"win",winnerId:vpWinner.id,reason:"victory_points"};
  // Energy Pulse is a separate local 24-Energy check on its owner's turn.
  const energyWin = (current.keeps||[]).includes("energy-energy-pulse") && current.energy >= 24;
  if (energyWin) return {status:"win",winnerId:current.id,reason:"energy_pulse"};
  return {status:"continue",winnerId:null};
}

export function queueExtraTurn({activeId,roll=[],source,phase,pending=[]}) {
  if (!Array.isArray(pending) || !Array.isArray(roll))
    throw new TypeError("Pending turn queue and Roll must be arrays");
  if (source==="chronocure") {
    // "When you HAVE four Hearts IN YOUR ROLL" is satisfied once the
    // final Roll is fixed, before the Resolve Dice phase. This also
    // gives a coherent ordering with And... Action! (before resolving).
    if (phase!=="after_final_roll_before_resolve")
      throw new RangeError("Chronocure requires a finalized Roll");
    if (roll.filter(x=>x==="heart").length < 4)
      return {pending:copy(pending),skipRemainingPhases:false,runEndOfTurn:true};
    return {
      pending:[...copy(pending),{playerId:activeId,source:"chronocure"}],
      skipRemainingPhases:false,runEndOfTurn:true,
    };
  }
  if (source==="and_action") {
    if (phase!=="before_roll_resolve") throw new RangeError("And... Action! is only usable before resolving the Roll");
    return {
      pending:[{playerId:activeId,source:"and_action"},...copy(pending)],
      // Printed "END your turn" rather than "SKIP your turn".
      // In the local ruling, go straight to the ordinary END window.
      // Only the unfinished Roll / Enter / Buy steps are skipped.
      skipRemainingPhases:true,runEndOfTurn:true,
      discardCard:"energy-and-action",
    };
  }
  throw new RangeError("Unrecognized extra turn card");
}

function ensureRoll(roll) {
  if (!Array.isArray(roll) || !roll.every(x=>validFaces.has(x)))
    throw new TypeError("Expected recognized finalized dice faces");
  if (roll.length>8) throw new RangeError("Physical Roll is capped at eight dice");
}

export function applyRollCardModifiers({roll,orderedEffectIds}) {
  ensureRoll(roll);
  if (!Array.isArray(orderedEffectIds)) throw new TypeError("Effects must be ordered by active player");
  const faces=[...roll];
  const resolved=[];
  for (const id of orderedEffectIds) {
    if (resolved.includes(id)) continue; // One trigger per card instance per Roll.
    const count = face => faces.filter(f=>f===face).length;
    let add = 0;
    if (id==="energy-heat-ray") {
      if (count("2")>=3) add=2;
    } else if (id==="energy-space-beams") {
      if (!faces.some(f=>f==="1"||f==="2"||f==="3")) add=2;
    } else if (id==="energy-cross-attack-beam") {
      add=Math.floor(count("claw")/2);
    } else if (id==="evo-ghidorah-gravity-beam") {
      if ([...validFaces].some(face=>count(face)===3)) add=1;
    } else {
      throw new RangeError("Unsupported modifier ID: "+id);
    }
    for(let n=0;n<add;n++) faces.push("claw");
    resolved.push(id);
  }
  return {faces,physicalDiceCount:roll.length,virtualSmashes:faces.length-roll.length,appliedEffects:resolved};
}

export function cancelPendingDieFaces({dice,alreadyResolvedIds=[],cancelFace}) {
  if (!Array.isArray(dice)||!Array.isArray(alreadyResolvedIds))
    throw new TypeError("Dice and already resolved identities must be arrays");
  if (!["heart","claw"].includes(cancelFace)) throw new RangeError("Only Stink/Smoke Cannister supported");
  const ids = new Set();
  const already = new Set(alreadyResolvedIds);
  for(const die of dice) {
    if(!die||!die.id||ids.has(die.id)||!validFaces.has(die.face))
      throw new TypeError("Each die needs a unique ID and valid face");
    ids.add(die.id);
  }
  if([...already].some(id=>!ids.has(id)))throw new RangeError("Resolved die ID is not in Roll");
  const cancelled=dice.filter(d=>d.face===cancelFace&&!already.has(d.id)).map(d=>d.id);
  return {
    cancelled,resolvedUnchanged:copy(alreadyResolvedIds),
    remainingDice:copy(dice.filter(d=>!cancelled.includes(d.id))),
  };
}

export function outOfReachDecision({dice,attackerChoice,discardDieId=null,defenderId}) {
  if(!Array.isArray(dice)||!defenderId)throw new TypeError("Need dice and defender ID");
  if(attackerChoice==="no_discard") {
    return {roll:copy(dice),smashToOwnerPrevented:true,otherTargetsUnaffected:true};
  }
  if(attackerChoice!=="discard_die") throw new RangeError("Attack must choose discard or immunity");
  const index=dice.findIndex(d=>d.id===discardDieId);
  if(index<0)throw new RangeError("Attacker must choose an existing unresolved die");
  return {
    roll:copy(dice.filter(d=>d.id!==discardDieId)),
    discardedDieId:discardDieId,smashToOwnerPrevented:false,otherTargetsUnaffected:true,
  };
}

/** One packet per target: added Smashes → immunity payment → double-payment
 * option → reduction → actual HP loss.  Never charge an unnecessary optional
 * defender payment for an attack that was already fully prevented. */
export function prepareSmashRoll({attacker,smashFaces,activateRailGuns=false}) {
  nonnegative(smashFaces,"Smash result count");
  const a=copy(attacker);
  nonnegative(a.energy,"Energy");
  if(!activateRailGuns)return {attacker:a,smashResults:smashFaces,railGunsUsed:false};
  if(smashFaces===0)throw new RangeError("Rail Guns requires a qualifying Smash");
  if(a.energy<2)throw new RangeError("Rail Guns requires two Energy");
  a.energy-=2;
  return {attacker:a,smashResults:smashFaces+2,railGunsUsed:true};
}

export function resolveSmashTarget({
  attacker,target,smashResults,
  rodansShriek=false,mothWings=false,
  attackerPaysWings=false,defenderPaysShriek=false,damageReduction=0,
}) {
  nonnegative(smashResults,"Smashes");
  nonnegative(damageReduction,"Damage reduction");
  const a=copy(attacker),d=copy(target);
  for(const who of [a,d]) {
    nonnegative(who.energy,"Energy");nonnegative(who.hp,"HP");
  }
  if(!alive(a)||!alive(d))return {attacker:a,target:d,damage:0,ignored:true};
  // The attack's Roll is prepared ONCE, before any individual target
  // resolves. Paying Rail Guns is therefore never repeated per target.
  const hits=smashResults;
  if(hits===0)return {attacker:a,target:d,damage:0};
  if(mothWings){
    if (!attackerPaysWings || a.energy<1) {
      return {attacker:a,target:d,damage:0,blockedBy:"moth_wings"};
    }
    a.energy--;
  }
  let damage=hits;
  if(rodansShriek){
    if(defenderPaysShriek && d.energy>=1) d.energy--;
    else damage*=2;
  }
  damage=Math.max(0,damage-damageReduction);
  const actual=Math.min(d.hp,damage);
  d.hp-=actual;
  return {attacker:a,target:d,damage:actual,rolledSmashDamage:true};
}
