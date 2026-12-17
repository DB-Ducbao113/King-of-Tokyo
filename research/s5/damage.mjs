/**
 * S5 atomic damage batch / reaction handlers. Supply the generic S5 runtime's
 * api.prepend and api.choice, and the engine's modifier/finish/discard hooks.
 * No card-specific damage reductions are inferred here.
 *
 * The runtime contract owns transaction rollback: run/choose on a cloned
 * draft, publishing only successful states. Choice options are serializable
 * jobs; HP losses accumulate before any elimination checkpoint.
 */
import { player, living, survivors, nonnegative, job, emit, log } from "./model.mjs";
import {COMBAT_IDS,combatHas,combatState} from "./s6-combat-rules.mjs";

const REBIRTH = "evo-mothra-rebirth";
const MOTH_WINGS = "evo-mothra-moth-wings";
const RODAN_SHRIEK = "evo-rodan-rodan-shriek";
const hasId = id => typeof id === "string" && id.trim().length > 0;

function validatePacket(s, packet, requireActiveBatch = true) {
  if (!hasId(packet.actorId)) throw new TypeError("Damage requires actorId");
  player(s, packet.actorId);
  if (!hasId(packet.targetId)) throw new TypeError("Damage requires targetId");
  player(s, packet.targetId);
  nonnegative(packet.amount, "Damage amount");
  if (packet.source !== "card" && packet.source !== "smash") {
    throw new TypeError("Damage source must be card or smash");
  }
  if (requireActiveBatch && (
    !s.damageBatch || s.damageBatch.actorId !== packet.actorId
    || s.damageBatch.source !== packet.source || !Array.isArray(s.damageBatch.losses)
  )) throw new Error("Damage packet does not match the active batch");
}

function validateEnvironment(s) {
  if (!s || !Array.isArray(s.players) || !Array.isArray(s.pendingYields)) {
    throw new TypeError("Damage state requires players and pendingYields arrays");
  }
  if (s.damageBatch !== null && s.damageBatch !== undefined
      && (typeof s.damageBatch !== "object" || Array.isArray(s.damageBatch))) {
    throw new TypeError("damageBatch must be null or an object");
  }
}

/**
 * Returns handlers keyed by the five runtime job kinds.
 * modifiers(s,id,key) returns the current card-dependent modifier value.
 * finish(s,{winnerId,reason}) closes a last-survivor win or all-dead draw.
 * discardEvolution(s,ownerId,cardId) must allow a temporary card in hand.
 */
export function makeDamageHandlers({ modifiers, finish, discardEvolution, reactionJobs=()=>[] } = {}) {
  if (typeof modifiers !== "function" || typeof finish !== "function"
      || typeof discardEvolution !== "function") {
    throw new TypeError("Damage handlers require modifiers, finish, discardEvolution callbacks");
  }

  const modified = (s, targetId, key) => Boolean(modifiers(s, targetId, key));
  // Runtime jobs carry their own `kind`. Do not spread an incoming packet's
  // `kind` over the next job's kind (that would requeue damagePacket forever).
  const payload = ({ targetId, amount, actorId, source }) => ({ targetId, amount, actorId, source });
  const commitJob = packet => job("commitDamage", {
    ...payload(packet),...(packet.combat?{combat:packet.combat}:{}),
  });
  const defenseJob = (packet, stage, decision) => job("smashDefense", {
    ...payload(packet), stage, decision,
  });

  function requestShriek(s, packet, api) {
    const target = player(s, packet.targetId);
    // Rodan Shriek belongs to the attacking Monster; the TARGET may pay
    // Energy to avoid its doubled Smash damage.
    if (!modified(s, packet.actorId, "rodanShriek")) {
      api.prepend([commitJob(packet)]);
      return;
    }
    if (target.energy === 0) {
      api.prepend([commitJob({ ...packet, amount: packet.amount * 2 })]);
      return;
    }
    api.choice({
      actorId: packet.targetId,
      prompt: "Rodan Shriek: spend 1 Energy to prevent doubled Smash damage?",
      options: [
        { id: "pay", label: "Pay 1 Energy", jobs: [defenseJob(packet, "shriek", "pay")] },
        { id: "decline", label: "Take double damage", jobs: [defenseJob(packet, "shriek", "decline")] },
      ],
    });
  }

  return {
    /** Snapshot unique, currently living targets, then schedule every packet and settle. */
    damage(s, action, api) {
      validateEnvironment(s);
      if (s.damageBatch != null) throw new Error("Another damage batch is pending settlement");
      if (!Array.isArray(action.targets)) throw new TypeError("Damage targets must be an array");
      if (!hasId(action.actorId)) throw new TypeError("Damage requires actorId");
      player(s, action.actorId);
      nonnegative(action.amount, "Damage amount");
      if (action.source !== "card" && action.source !== "smash") {
        throw new TypeError("Damage source must be card or smash");
      }
      const ids = [...new Set(action.targets)];
      const targets = ids.map(id => {
        if (!hasId(id)) throw new TypeError("Damage target IDs must be nonempty strings");
        return player(s, id);
      }).filter(living).map(target => target.id);

      const batch = { actorId: action.actorId, source: action.source, losses: [] };
      const jobs = targets.map(targetId => job("damagePacket", {
        targetId, amount: action.amount, actorId: action.actorId, source: action.source,
      }));
      jobs.push(job("settleDamage"));
      s.damageBatch = batch;
      api.prepend(jobs);
    },

    /** Per-target defenses occur before committing any HP loss. */
    damagePacket(s, packet, api) {
      validatePacket(s, packet);
      const target = player(s, packet.targetId);
      const amount = packet.amount;
      // A shield already activated this turn prevents every Health loss.
      const combat=combatState(s);
      if(combat.shieldUntilTurn[target.id]===s.turn){
        api.prepend([commitJob({...packet,amount:0})]);return;
      }
      // Printed Ghidorah Wings concerns the other Monster's *physical* Roll,
      // not card damage nor an independently created virtual face.
      const exactlyThree=packet.source==="smash"&&
        s.roll?.faces&&["1","2","3","energy","claw","heart"].some(face=>
          s.roll.faces.filter(x=>x===face).length===3);
      if (!living(target) || amount === 0 || modified(s, packet.targetId, "immuneDamage")
          || (packet.source==="smash"&&packet.actorId!==target.id&&exactlyThree
            &&combatHas(s,target.id,COMBAT_IDS.ghidorahWings))
          || (packet.source === "smash"
            && (s.roll?.protectedTargets ?? []).includes(packet.targetId))) {
        api.prepend([commitJob({ ...packet, amount: 0 })]);
        return;
      }
      if (packet.source !== "smash") {
        api.prepend([commitJob(packet)]);
        return;
      }
      if (modified(s, packet.targetId, "mothWings")) {
        if (player(s, packet.actorId).energy === 0) {
          api.prepend([commitJob({ ...packet, amount: 0 })]);
          return;
        }
        api.choice({
          actorId: packet.actorId,
          prompt: "Moth Wings: pay 1 Energy to damage this Monster?",
          options: [
            { id: "pay", label: "Pay 1 Energy", jobs: [defenseJob(packet, "wings", "pay")] },
            { id: "decline", label: "Prevent this damage", jobs: [defenseJob(packet, "wings", "decline")] },
          ],
        });
        return;
      }
      requestShriek(s, packet, api);
    },

    /** Chosen options are separate queue jobs; unaffordable payments reject drafts. */
    smashDefense(s, packet, api) {
      validatePacket(s, packet);
      if (packet.source !== "smash" || !["wings", "shriek"].includes(packet.stage)
          || !["pay", "decline"].includes(packet.decision)) {
        throw new TypeError("Invalid Smash defense decision");
      }
      if (packet.stage === "wings") {
        if (packet.decision === "decline") {
          api.prepend([commitJob({ targetId: packet.targetId, actorId: packet.actorId,
            amount: 0, source: packet.source })]);
          return;
        }
        const attacker = player(s, packet.actorId);
        if (attacker.energy < 1) throw new RangeError("Moth Wings payment is unaffordable");
        attacker.energy--;
        // A real, committed choice must leave an auditable Energy payment.
        // Without it the authoritative HP/energy changes are correct but
        // player-facing history silently loses this card's actual cost.
        log(s,"payment",{playerId:attacker.id,resource:"energy",amount:1,
          cardId:MOTH_WINGS});
        requestShriek(s, packet, api);
        return;
      }
      if (packet.decision === "pay") {
        const defender = player(s, packet.targetId);
        if (defender.energy < 1) throw new RangeError("Rodan Shriek payment is unaffordable");
        defender.energy--;
        log(s,"payment",{playerId:defender.id,resource:"energy",amount:1,
          cardId:RODAN_SHRIEK});
      }
      api.prepend([commitJob({ targetId: packet.targetId, actorId: packet.actorId,
        amount: packet.decision === "decline" ? packet.amount * 2 : packet.amount,
        source: packet.source })]);
    },

    /** Apply bounded HP loss, but defer alive flags, yield, and victory until settle. */
    commitDamage(s, packet, api) {
      validatePacket(s, packet);
      const target = player(s, packet.targetId);
      if (!target.alive || target.hp === 0 || packet.amount === 0) return;
      nonnegative(target.hp, "Target HP");
      const combat=combatState(s),flags=packet.combat??{};
      // Mechagodzilla's temporary shield can be played while receiving damage
      // on another Monster's turn; a declined interrupt is scoped to this hit.
      if(target.id==="mechagodzilla"&&!flags.shieldChecked
        &&target.evolution.hand.includes(COMBAT_IDS.shield)&&target.energy>=2
        &&combat.shieldUntilTurn[target.id]!==s.turn){
        const next={...packet,combat:{...flags,shieldChecked:true}};
        api.choice({actorId:target.id,prompt:"Doesn't Need to Hide: spend 2 Energy to prevent damage?",
          options:[
            {id:"use",label:"Use shield",jobs:[
              job("combatEnableShield",{playerId:target.id,fromHand:true}),commitJob(next)]},
            {id:"decline",label:"Take damage",jobs:[commitJob(next)]},
          ]});
        return;
      }
      if(combat.shieldUntilTurn[target.id]===s.turn)return;
      let amount=packet.amount;
      if(packet.source==="smash"&&combatHas(s,packet.actorId,COMBAT_IDS.heatRay))
        amount++;
      const hasWings=packet.source==="smash"&&target.tokyo
        &&combatHas(s,target.id,COMBAT_IDS.wings);
      const ptero=packet.source==="smash"&&target.tokyo
        &&combatHas(s,target.id,COMBAT_IDS.pteranodon);
      // Local v2: for an early Wings/Pteranodon Yield compare the defender's
      // PRE-HIT Health with the attacker's Health. If Ghidorah blocks, the
      // defensive reduction is unavailable and no later Yield can be offered.
      const fluxHolder=(hasWings||ptero)&&s.players.find(p=>p.id==="ghidorah"&&
        p.id!==target.id&&living(p)&&combatHas(s,p.id,COMBAT_IDS.flux));
      const fluxEligible=fluxHolder&&target.hp>player(s,packet.actorId).hp;
      if(fluxEligible&&flags.fluxDecision===undefined){
        api.choice({actorId:fluxHolder.id,
          prompt:"Gravity Flux: prevent early Yield of "+target.name+"?",
          options:[
            {id:"block",label:"Prevent Yield",jobs:[job("recordGravityFluxDecision",{
              ownerId:fluxHolder.id,targetId:target.id,attackerId:packet.actorId,
              decision:"block",timing:"before_hit",defenderHP:target.hp,
              attackerHP:player(s,packet.actorId).hp,
            }),commitJob({...packet,combat:{
              ...flags,fluxDecision:"block",
            }})]},
            {id:"allow",label:"Allow Yield",jobs:[job("recordGravityFluxDecision",{
              ownerId:fluxHolder.id,targetId:target.id,attackerId:packet.actorId,
              decision:"allow",timing:"before_hit",defenderHP:target.hp,
              attackerHP:player(s,packet.actorId).hp,
            }),commitJob({...packet,combat:{
              ...flags,fluxDecision:"allow",
            }})]},
          ]});
        return;
      }
      const blockedEarlyYield=fluxEligible&&flags.fluxDecision==="block";
      if((hasWings||ptero)&&!blockedEarlyYield&&flags.yieldDecision===undefined){
        api.choice({actorId:target.id,prompt:(hasWings?"Wings":"Pteranodon Wings")+
            ": yield Tokyo to reduce incoming Smash damage?",
          options:["stay","leave"].map(id=>({
            id,label:id==="stay"?"Stay in Tokyo":"Yield Tokyo",
            jobs:[commitJob({...packet,combat:{...flags,yieldDecision:id}})],
          }))});
        return;
      }
      if((hasWings||ptero)&&!blockedEarlyYield&&flags.yieldDecision==="leave")
        amount=hasWings?0:Math.floor(amount/2);
      if(amount>0&&target.id==="godzilla"&&combatHas(s,target.id,COMBAT_IDS.armor)
        &&!combat.ruggedDown.includes(target.id)&&flags.armorDecision===undefined){
        api.choice({actorId:target.id,prompt:"Rugged Armor: turn face down to prevent 1 Health loss?",
          options:["use","decline"].map(id=>({
            id,label:id==="use"?"Prevent 1 Health":"Do not use",
            jobs:[commitJob({...packet,combat:{...flags,armorDecision:id}})],
          }))});
        return;
      }
      if(flags.armorDecision==="use")amount=Math.max(0,amount-1);
      const stored=combat.teleporterEnergy[target.id]??0;
      if(amount>0&&combatHas(s,target.id,COMBAT_IDS.teleporter)&&stored>0
        &&flags.teleportAmount===undefined){
        // 0..min(damage, stored, HP) permits any useful payment; at most
        // 11 choices because an S5 Monster has <=10 HP.
        const maximum=Math.min(target.hp,amount,stored);
        api.choice({actorId:target.id,prompt:"Quantum Teleporter: spend stored Energy to prevent Health loss",
          options:Array.from({length:maximum+1},(_,n)=>({
            id:String(n),label:"Spend "+n,
            jobs:[commitJob({...packet,combat:{...flags,teleportAmount:n}})],
          }))});
        return;
      }
      const spent=flags.teleportAmount??0;
      if(!Number.isSafeInteger(spent)||spent<0||spent>amount||spent>stored)
        throw new RangeError("Invalid Quantum Teleporter prevention payment");
      amount-=spent;
      if(combatHas(s,target.id,COMBAT_IDS.amorphous))
        amount=Math.min(amount,Math.max(0,4-(s.turnData.lostBy?.[target.id]??0)));
      // Commit the chosen optional defenses exactly once, including on a
      // fully prevented hit. A future packet cannot reuse the same Armor.
      if(flags.armorDecision==="use"){
        if(combat.ruggedDown.includes(target.id)||!combatHas(s,target.id,COMBAT_IDS.armor))
          throw new Error("Rugged Armor already used");
        combat.ruggedDown.push(target.id);
        log(s,"combat_rugged_armor",{playerId:target.id});
      }
      if(spent){
        combat.teleporterEnergy[target.id]-=spent;
        log(s,"combat_teleporter_prevent",{playerId:target.id,amount:spent});
      }
      if(flags.yieldDecision!==undefined||blockedEarlyYield){
        if((flags.yieldDecision!==undefined&&
          !["stay","leave"].includes(flags.yieldDecision))||!(hasWings||ptero))
          throw new Error("Invalid early Tokyo Yield decision");
        combat.yieldIntent[target.id]=blockedEarlyYield?"stay":flags.yieldDecision;
      }
      const lost=Math.min(target.hp,amount);
      if (s.turnData && lost > 0) {
        // Count actual HP loss, not printed/virtual Smash faces. The core
        // uses these ledgers for per-turn cards and target-based reactions.
        const affected = [
          ["damageBy", packet.actorId],
          ["lostBy", packet.targetId],
          ...(packet.source === "smash" ? [["smashesBy", packet.actorId]] : []),
        ];
        for (const [key, id] of affected) {
          const total = (s.turnData[key]?.[id] ?? 0) + lost;
          nonnegative(total, `turnData.${key}[${id}]`);
        }
        for (const [key, id] of affected) {
          s.turnData[key] ??= {};
          s.turnData[key][id] = (s.turnData[key][id] ?? 0) + lost;
        }
      }
      target.hp -= lost;
      if(lost>0&&packet.source==="smash"&&target.tokyo)
        (s.turnData.criticalSmashLoss??={})[target.id]=
          Math.max(s.turnData.criticalSmashLoss?.[target.id]??0,lost);
      if(lost>0&&target.id==="hedorah"&&combatHas(s,target.id,COMBAT_IDS.flooded))
        discardEvolution(s,target.id,COMBAT_IDS.flooded);
      // S2 CR-005 requires the skull-reached window BEFORE deciding Rebirth,
      // and before alive becomes false. Record its one-shot event here rather
      // than enqueueing an interrupt that could split this atomic group.
      if (target.hp === 0 && lost > 0) {
        log(s, "skull_reached", {
          actorId: packet.actorId, targetId: target.id, amount: lost, source: packet.source,
        });
        if(api)api.prepend(reactionJobs(s,{
          name:"skullReached",actorId:packet.actorId,targetId:target.id,amount:lost,
        }));
      }
      if (lost > 0) s.damageBatch.losses.push({
        targetId: packet.targetId, amount: lost, actorId: packet.actorId, source: packet.source,
      });
    },

    /** Finish every target in the group, then emit hooks and winner checkpoint. */
    settleDamage(s, action, api) {
      validateEnvironment(s);
      const batch = s.damageBatch;
      if (!batch || !Array.isArray(batch.losses)) throw new Error("No damage batch to settle");

      // Rebirth is an optional pre-elimination replacement. Pending decisions
      // remain serializable, so multiple lethal targets are handled one at a time.
      const decisions = action.rebirthDecisions ?? {};
      for (const [id, decision] of Object.entries(decisions)) {
        if (decision !== "use" && decision !== "decline") {
          throw new TypeError("Invalid Rebirth decision");
        }
        const target = player(s, id);
        if (decision === "use" && target.hp <= 0 && target.alive) {
          if (target.id !== "mothra" || !target.evolution?.hand?.includes(REBIRTH)
              || target.vp < 5) {
            throw new RangeError("Rebirth is not payable from this Monster's hand");
          }
          discardEvolution(s, target.id, REBIRTH);
          target.vp -= 5;
          target.hp = 8;
          // Keep the original Tokyo occupancy, as required by S2 CR-005.
        }
      }
      const unresolved = s.players.find(target => target.alive && target.hp <= 0
        && target.id === "mothra" && target.vp >= 5
        && target.evolution?.hand?.includes(REBIRTH)
        && !Object.hasOwn(decisions, target.id));
      if (unresolved) {
        api.choice({
          actorId: unresolved.id,
          prompt: "Rebirth: spend 5 VP to return to 8 HP and remain in Tokyo?",
          options: [
            { id: "use", label: "Use Rebirth", jobs: [job("settleDamage", {
              rebirthDecisions: { ...decisions, [unresolved.id]: "use" },
            })] },
            { id: "decline", label: "Accept elimination", jobs: [job("settleDamage", {
              rebirthDecisions: { ...decisions, [unresolved.id]: "decline" },
            })] },
          ],
        });
        return;
      }

      const eliminated = [];
      for (const target of s.players) {
        if (target.alive && target.hp <= 0) {
          target.hp = 0;
          target.alive = false;
          target.tokyo = null;
          // Official 2026 rulebook p5: eliminated Monsters discard all
          // remaining Energy flashes (no transfer to the attacker).
          if (target.energy > 0) {
            log(s, "discard_energy", { playerId: target.id, amount: target.energy });
            target.energy = 0;
          }
          // The engine discards defeated Keeps on its elimination event; its
          // stored Teleporter Energy must cease to exist at this same atomic
          // checkpoint, before validation or any subsequent damage packet.
          delete combatState(s).teleporterEnergy[target.id];
          eliminated.push(target.id);
        }
      }
      // In games falling to four living players, Bay must be vacated.
      const alive = survivors(s);
      if (alive.length <= 4) {
        for (const occupant of alive.filter(p => p.tokyo === "bay")) {
          occupant.tokyo = alive.some(p => p !== occupant && p.tokyo === "city") ? null : "city";
        }
      }
      // Wings and Pteranodon Wings require an irrevocable early decision.
      // Apply an elected Yield only once *after* all packet targets settle.
      const earlyYields=[];
      const yieldIntents=combatState(s).yieldIntent;
      for(const [id,decision] of Object.entries(yieldIntents)){
        const target=player(s,id);
        if(decision==="leave"&&living(target)&&target.tokyo){
          target.tokyo=null;
          earlyYields.push(id);
          log(s,"yield",{playerId:id});
        }
      }
      s.pendingYields = s.pendingYields.filter(id => {
        const target = player(s, id);
        return living(target) && target.tokyo != null &&
          !Object.hasOwn(yieldIntents,target.id);
      });
      for (const loss of batch.losses) {
        const target = player(s, loss.targetId);
        if (loss.source === "smash" && loss.actorId !== loss.targetId
            && living(target) && target.tokyo != null
            && !Object.hasOwn(yieldIntents,target.id)
            && !s.pendingYields.includes(target.id)) {
          s.pendingYields.push(target.id);
        }
      }
      combatState(s).yieldIntent={};
      s.damageBatch = null;
      const rewards=(batch.finalCombatRewards??[]).filter(r=>living(player(s,r.playerId)));
      const events=batch.losses.flatMap(loss=>[
        emit("afterDamage",loss.actorId,loss),
        ...reactionJobs(s,{name:"afterDamage",...loss}),
      ]);
      for(const targetId of earlyYields){
        const event={name:"yield",actorId:batch.actorId,targetId};
        events.push(emit("yield",batch.actorId,{targetId}),
          ...reactionJobs(s,event));
      }
      events.push(...eliminated.map(targetId => emit("elimination", batch.actorId, {
        targetId, source: batch.source,
      })));
      if (alive.length <= 1) {
        // S2 CR-002 last-survivor checkpoint is immediate and terminal. A
        // skull-triggered Opportunist already consumed its single physical
        // card; credit its VP now, but never run a secondary Maser damage
        // packet after the original fatal checkpoint has ended the game.
        for(const reward of rewards){
          const owner=player(s,reward.playerId);
          nonnegative(owner.vp+4,"Terminal Opportunist VP");
          owner.vp+=4;
          log(s,"final_combat_opportunist_award",{
            playerId:owner.id,targetId:reward.targetId,terminal:true,
          });
          log(s,"gain",{playerId:owner.id,resource:"vp",amount:4,
            source:"evo-rodan-opportunist"});
        }
        // Immediate terminal checkpoints cancel the queue. Preserve actual
        // damage/elimination observability without running card hooks after
        // the game has already ended; finishGame handles dead card cleanup.
        for (const loss of batch.losses) log(s, "afterDamage", loss);
        for (const targetId of eliminated) log(s, "elimination", {
          actorId: batch.actorId, targetId, source: batch.source,
        });
        finish(s, {
          winnerId: alive[0]?.id ?? null,
          reason: alive.length ? "last_survivor" : "all_eliminated_draw",
        });
      } else {
        // No nested batch: the old one is now null. An ordinary gain job
        // restores VP->Maser HP consequences as their own later batch.
        api.prepend([
          ...rewards.map(r=>job("finalCombatAwardOpportunist",r)),
          ...events,
        ]);
      }
    },
  };
}
