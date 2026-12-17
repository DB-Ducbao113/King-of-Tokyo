/**
 * S6 local-v2 checkpoint effects.
 *
 * Decisions live in the user's approved local v2 adjudication; the printed
 * 2026 cards in research/s2/evolution-b.json are not claimed to settle their
 * timing on their own. All jobs are serializable.
 */
import {active, player, living, survivors, has, job, gain, damage, log} from "./model.mjs";

export const FINAL_COMBAT_IDS=Object.freeze({
  altitude:"evo-rodan-high-altitude",
  swoop:"evo-rodan-swoop",
  opportunist:"evo-rodan-opportunist",
  filth:"evo-hedorah-filth-eater",
});

const owned=(s,id,card)=>has(player(s,id),card);
const actualLoss=s=>Object.values(s.turnData?.lostBy??{}).reduce((n,v)=>n+v,0);
const pendingPhysical=s=>Array.isArray(s.roll?.results)&&
  s.roll.results.some(d=>d.status==="pending");

export const FINAL_COMBAT_RULES=Object.freeze({
  [FINAL_COMBAT_IDS.altitude]:{
    hooks:{endTurn:(s,id,e)=>e.actorId===id?[job("finalCombatHighAltitude",{playerId:id})]:[]},
  },
  [FINAL_COMBAT_IDS.swoop]:{
    activation:{event:"reaction",window:"swoopEndTurn"},
    reactions:{swoopEndTurn:(s,id,e)=>s.phase==="ending"&&
      e.actorId===active(s).id&&id!==e.actorId&&living(player(s,id))&&
      living(active(s))&&actualLoss(s)===0
      ?[damage([e.actorId],3,id,FINAL_COMBAT_IDS.swoop)]:[]},
  },
  [FINAL_COMBAT_IDS.opportunist]:{
    activation:{event:"reaction",window:"skullReached"},
    reactions:{skullReached:(s,id,e)=>e.targetId!==id&&living(player(s,id))&&
      s.damageBatch&&player(s,e.targetId).hp===0&&player(s,e.targetId).alive
      ?[job("finalCombatClaimOpportunist",{playerId:id,targetId:e.targetId})]:[]},
  },
  [FINAL_COMBAT_IDS.filth]:{
    hooks:{finalRoll:(s,id,e)=>e.actorId!==id&&living(player(s,id))&&
      pendingPhysical(s)?[job("finalCombatFilthEater",{playerId:id,actorId:e.actorId})]:[]},
  },
});

export const FINAL_COMBAT_HANDLERS=Object.freeze({
  finalCombatHighAltitude(s,j,api){
    const p=player(s,j.playerId);
    if(!living(p)||active(s).id!==p.id||s.phase!=="ending"||
      !owned(s,p.id,FINAL_COMBAT_IDS.altitude)||s.turnData.s6HighAltitudePaid)return;
    const unresolved=(s.roll?.results?.some(d=>d.status!=="resolved")??false)||
      s.turnData.s6SkippedRollUnresolved===true;
    if(!unresolved)return;
    s.turnData.s6HighAltitudePaid=true;
    log(s,"final_combat_high_altitude",{playerId:p.id});
    api.prepend([gain(p.id,"diceTokens",1,FINAL_COMBAT_IDS.altitude)]);
  },
  finalCombatSwoopWindow(s,j,api){
    if(s.phase!=="ending"||!living(active(s))||actualLoss(s)!==0)return;
    const event={name:"swoopEndTurn",actorId:active(s).id};
    api.prepend([job("reactionWindow",{event})]);
  },
  finalCombatClaimOpportunist(s,j){
    const p=player(s,j.playerId),target=player(s,j.targetId);
    if(p.id!=="rodan"||!living(p)||p.id===target.id||
      !target.alive||target.hp!==0||!s.damageBatch||
      !p.evolution.discard.includes(FINAL_COMBAT_IDS.opportunist))
      throw new Error("Opportunist requires an actual other-Monster skull crossing");
    // The Temporary was already physically consumed by activateReaction.
    // Record the claim before Rebirth; award after atomic settlement so a
    // Maser VP->HP consequence cannot nest another damage batch.
    const rewards=s.damageBatch.finalCombatRewards??=[];
    if(rewards.some(r=>r.cardId===FINAL_COMBAT_IDS.opportunist))
      throw new Error("Opportunist card already claimed in this packet");
    rewards.push({playerId:p.id,cardId:FINAL_COMBAT_IDS.opportunist,targetId:target.id});
    s.damageBatch.finalCombatRewards=rewards;
    log(s,"final_combat_opportunist_claim",{playerId:p.id,targetId:target.id});
  },
  finalCombatAwardOpportunist(s,j,api){
    if(j.cardId!==FINAL_COMBAT_IDS.opportunist)throw new Error("Unknown final combat award");
    if(!living(player(s,j.playerId)))return;
    log(s,"final_combat_opportunist_award",{playerId:j.playerId,targetId:j.targetId});
    api.prepend([gain(j.playerId,"vp",4,FINAL_COMBAT_IDS.opportunist)]);
  },
  finalCombatFilthEater(s,j,api){
    const p=player(s,j.playerId);
    if(!living(p)||!owned(s,p.id,FINAL_COMBAT_IDS.filth)||
      active(s).id!==j.actorId||p.id===j.actorId||!pendingPhysical(s))return;
    const paid=s.turnData.s6FilthPaid??=[];
    if(paid.includes(p.id))return;
    s.turnData.s6FilthPaid=[...paid,p.id];
    log(s,"final_combat_filth_eater",{playerId:p.id,actorId:j.actorId});
    api.prepend([gain(p.id,"energy",1,FINAL_COMBAT_IDS.filth)]);
  },
});
