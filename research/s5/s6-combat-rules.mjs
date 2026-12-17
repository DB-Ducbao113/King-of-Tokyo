/**
 * 2026 printed S6 combat adapters.
 *
 * Source: research/s2/{evolution-a,evolution-b,power-a,power-b}.json;
 * local priorities: research/s2/house-rules-v1.json (CR-005/009/011/012).
 *
 * A card's printed condition is not permission to infer an unrelated timing
 * window. Every branch below consumes a real physical card and uses jobs that
 * can survive an S5Game snapshot/choice round-trip.
 */
import {active, player, living, survivors, has, job, gain, damage, option, choice, optional, log}
  from "./model.mjs";

export const COMBAT_IDS = Object.freeze({
  heatRay:"evo-godzilla-heat-ray",
  armor:"evo-godzilla-rugged-armor",
  king:"evo-godzilla-king-of-monsters",
  hand:"evo-godzilla-hand-to-hand",
  wings:"energy-wings",
  teleporter:"energy-quantum-teleporter",
  shape:"energy-unstable-shape",
  ghidorahWings:"evo-ghidorah-ghidorah-wings",
  stomp:"evo-ghidorah-stomp-from-above",
  flux:"evo-ghidorah-gravity-flux",
  defender:"evo-mothra-defender",
  pteranodon:"evo-rodan-pteranodon-wings",
  swoop:"evo-rodan-swoop",
  opportunist:"evo-rodan-opportunist",
  unstoppable:"evo-rodan-unstoppable",
  amorphous:"evo-hedorah-amorphous",
  sludge:"evo-hedorah-sludge",
  flooded:"evo-hedorah-flooded-streets",
  shield:"evo-mechagodzilla-doesn-t-need-to-hide",
});

export function combatState(s) {
  s.combat ??= {teleporterEnergy:{}, ruggedDown:[], shieldUntilTurn:{}, yieldIntent:{}};
  s.combat.teleporterEnergy ??= {};
  s.combat.ruggedDown ??= [];
  s.combat.shieldUntilTurn ??= {};
  s.combat.yieldIntent ??= {};
  return s.combat;
}

export function combatHas(s,id,cardId) {
  return has(player(s,id),cardId);
}

function consume(s,ownerId,cardId) {
  const p=player(s,ownerId),i=p.evolution.hand.indexOf(cardId);
  if(i<0||!living(p))throw new Error("S6 Temporary Evolution is not held: "+cardId);
  p.evolution.hand.splice(i,1);p.evolution.discard.push(cardId);
  log(s,"discard_evolution",{playerId:ownerId,cardId});
}

function ownTurn(s,id){return active(s).id===id;}
function manual(jobs,canActivate=()=>true) {
  return {event:"manual",canActivate,jobs};
}
const onlyOwner=(fn)=>(s,id,e)=>e.actorId===id?fn(s,id,e):[];
const reaction=(window,fn)=>({activation:{event:"reaction",window},reactions:{[window]:fn}});

export const COMBAT_RULES = Object.freeze({
  [COMBAT_IDS.heatRay]: {modifiers:{heatRaySmash:true}},
  [COMBAT_IDS.armor]: {modifiers:{ruggedArmor:true}},
  [COMBAT_IDS.king]: {activation:manual(
    (s,id)=>[gain(id,"vp",5,COMBAT_IDS.king)],
    (s,id)=>s.log.some(e=>e.turn===s.turn&&e.kind==="elimination"&&e.actorId===id),
  )},
  [COMBAT_IDS.hand]:reaction("afterDamage",
    (s,id,e)=>e.targetId===id&&e.actorId!==id&&e.source==="smash"&&e.amount>0
      &&living(player(s,e.actorId))?[damage([e.actorId],3,id,COMBAT_IDS.hand)]:[]),
  [COMBAT_IDS.wings]:{modifiers:{preventWhenYield:true}},
  [COMBAT_IDS.teleporter]:{hooks:{
    startTurn:onlyOwner((s,id)=>[job("combatResetTeleporter",{playerId:id})]),
    endTurn:onlyOwner((s,id)=>[job("combatOfferTeleporter",{playerId:id})]),
  }},
  [COMBAT_IDS.shape]:{hooks:{endTurn:onlyOwner((s,id)=>
    (s.turnData.smashTargets??[]).some(targetId=>targetId!==id)?
      [gain(id,"hp",1,COMBAT_IDS.shape)]:[])}},
  [COMBAT_IDS.ghidorahWings]:{modifiers:{ghidorahWings:true}},
  [COMBAT_IDS.stomp]:reaction("yield",
    (s,id,e)=>e.actorId===id&&e.targetId!==id&&living(player(s,e.targetId))?
      [damage([e.targetId],3,id,COMBAT_IDS.stomp)]:[]),
  [COMBAT_IDS.flux]:{modifiers:{gravityFlux:true}},
  [COMBAT_IDS.defender]:reaction("stayTokyo",
    (s,id,e)=>e.targetId===id&&e.amount>=3&&player(s,id).tokyo?
      [gain(id,"vp",3,COMBAT_IDS.defender)]:[]),
  [COMBAT_IDS.pteranodon]:{modifiers:{halveWhenYield:true}},
  // Swoop is intentionally not registered: the 2026 print does not decide
  // when a player may prove that nobody will lose HP before turn end.
  [COMBAT_IDS.opportunist]:reaction("skullReached",
    (s,id,e)=>living(player(s,id))&&(!(
      e.targetId==="mothra"&&player(s,"mothra").vp>=5&&
      player(s,"mothra").evolution.hand.includes("evo-mothra-rebirth")
    ))?[gain(id,"vp",4,COMBAT_IDS.opportunist)]:[]),
  [COMBAT_IDS.unstoppable]:{activation:manual(
    (s,id)=>[job("combatSetHealthExact",{playerId:id,amount:5})],
    (s,id)=>ownTurn(s,id),
  )},
  [COMBAT_IDS.amorphous]:{modifiers:{amorphousCap:4}},
  [COMBAT_IDS.sludge]:reaction("enterTokyo",
    (s,id,e)=>e.enteredId===id&&player(s,id).tokyo?
      [damage(survivors(s).filter(p=>p.id!==id).map(p=>p.id),2,id,COMBAT_IDS.sludge)]:[]),
  [COMBAT_IDS.flooded]:{modifiers:{floodedStreets:true}},
  [COMBAT_IDS.shield]:{activation:manual(
    (s,id)=>[job("combatEnableShield",{playerId:id})],
    (s,id)=>player(s,id).energy>=2,
  )},
});

/** Jobs registered by prime in the existing S5 runtime. */
export const COMBAT_HANDLERS = Object.freeze({
  combatSetHealthExact(s,j) {
    const p=player(s,j.playerId);
    if(p.id!=="rodan"||!living(p)||active(s).id!==p.id||j.amount!==5)
      throw new Error("Invalid Unstoppable assignment");
    p.hp=5;log(s,"combat_set_health",{playerId:p.id,amount:5,cardId:COMBAT_IDS.unstoppable});
  },
  combatResetTeleporter(s,j) {
    const state=combatState(s);
    if(!combatHas(s,j.playerId,COMBAT_IDS.teleporter))return;
    state.teleporterEnergy[j.playerId]=0;
    log(s,"combat_teleporter_reset",{playerId:j.playerId});
  },
  combatOfferTeleporter(s,j,api) {
    const p=player(s,j.playerId);
    if(!living(p)||!combatHas(s,p.id,COMBAT_IDS.teleporter)||!ownTurn(s,p.id)||p.energy<1)return;
    // Any amount, without a fabricated numeric input UI: choosing one Energy
    // repeatedly also allows arbitrary large balances without huge menus.
    api.prepend([choice(p.id,"Quantum Teleporter: store Energy?",[
      option("store","Store 1 Energy",[job("combatStoreEnergy",{playerId:p.id,amount:1}),
        job("combatOfferTeleporter",{playerId:p.id})]),
      option("done","Finish storing"),
    ])]);
  },
  combatStoreEnergy(s,j) {
    const p=player(s,j.playerId),combat=combatState(s);
    if(j.amount!==1||!living(p)||p.energy<1||!combatHas(s,p.id,COMBAT_IDS.teleporter))
      throw new RangeError("Quantum Teleporter storage requires one Energy");
    p.energy--;combat.teleporterEnergy[p.id]=(combat.teleporterEnergy[p.id]??0)+1;
    log(s,"combat_teleporter_store",{playerId:p.id,amount:1});
  },
  combatEnableShield(s,j) {
    const p=player(s,j.playerId),combat=combatState(s);
    if(p.id!=="mechagodzilla"||!living(p)||p.energy<2)
      throw new RangeError("Doesn't Need to Hide needs 2 Energy");
    // Manual activation already moved the Temporary Evolution to discard.
    // A live damage interrupt instead moves it from hand exactly once.
    if(j.fromHand)consume(s,p.id,COMBAT_IDS.shield);
    else if(!p.evolution.discard.includes(COMBAT_IDS.shield))
      throw new Error("Shield Evolution was not consumed");
    p.energy-=2;
    combat.shieldUntilTurn[p.id]=s.turn;
    log(s,"combat_shield",{playerId:p.id,turn:s.turn});
  },
});
