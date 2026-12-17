// Deterministic prototype interpretation of disputed 2026 card behavior.
// Authority for each decision is in boardgame-reference-decisions.json.
// Not all decisions are official: some use observed play, other-edition
// precedent or a clearly labeled provisional policy.

const asResource=(n,label)=>{
  if(!Number.isInteger(n)||n<0)throw new RangeError(label+" must be a nonnegative integer");
  return n;
};

export function tokyoTwoPlayerBonus({
  event,
  currentEnergy=0,
  currentVP=0,
  variantEnabled=true,
}){
  asResource(currentEnergy,"Energy");
  asResource(currentVP,"VP");
  if(!["enter_tokyo","start_turn_tokyo"].includes(event))
    throw new RangeError("Unknown Tokyo event");
  if(!variantEnabled)return {
    energy:currentEnergy,
    vp:currentVP+(event==="enter_tokyo"?1:2),
  };
  // The scanned 2026 English rulebook on printed p6 says both are +1 Energy,
  // even though the publisher French page's shorter FAQ says +1 VP at start.
  return {energy:currentEnergy+1,vp:currentVP};
}

export function purchaseStaticCollector({
  ownerEnergy,
  cost=4,
}){
  asResource(ownerEnergy,"Energy");
  asResource(cost,"cost");
  if(ownerEnergy<cost)throw new RangeError("Insufficient Energy");
  // 2026 face: "when you buy THIS card" +3, and "when you buy A Power
  // card" +1. Buying it qualifies as a Power card purchase. Unlike the
  // observed playthrough (+3 explicitly demonstrated), using BOTH
  // printed clauses for the same transaction is our literal house rule.
  return {
    energy:ownerEnergy-cost+4,
    activeKeeps:["energy-static-collector"],
    onSelfPurchaseEnergy:3,
    onSamePurchaseGenericEnergy:1,
    laterPowerCardBonusEnergy:1,
    decisionLevel:"provisional_house_rule",
  };
}

export function purchaseWithStaticCollector({
  ownerEnergy,
  cost,
  activeKeeps,
}){
  asResource(ownerEnergy,"Energy");
  asResource(cost,"cost");
  if(ownerEnergy<cost)throw new RangeError("Insufficient Energy");
  if(!Array.isArray(activeKeeps))throw new TypeError("Required owned Keep card IDs");
  const n=activeKeeps.filter(id=>id==="energy-static-collector").length;
  return {energy:ownerEnergy-cost+n,triggerCount:n};
}

export function purchaseAmbulance({
  ownerHP,
  ownerEnergy,
  printedCost,
}){
  asResource(ownerHP,"Health");
  asResource(ownerEnergy,"Energy");
  asResource(printedCost,"cost");
  if(ownerHP>10)throw new RangeError("Health exceeds official cap");
  if(ownerEnergy<printedCost)throw new RangeError("Insufficient Energy");
  // 2026 printed Ambulance explicitly says 'including this one'.
  const hp=Math.min(10,ownerHP+1);
  return {hp,energy:ownerEnergy-printedCost,healed:hp-ownerHP};
}

export function magneticFieldSteal({players,ownerId,eligibleRoll=true}){
  if(!Array.isArray(players)||players.length<2)throw new TypeError("Missing Monsters");
  const copied=structuredClone(players);
  const owner=copied.find(p=>p.id===ownerId);
  if(!owner||owner.hp<=0||owner.alive===false)throw new RangeError("Owner must be alive");
  const living=copied.filter(p=>p.hp>0&&p.alive!==false);
  living.forEach(p=>asResource(p.vp,"VP"));
  if(!eligibleRoll)return {players:copied,victims:[],stolen:0};
  // 2026 card says "Monster(s) with the most VP": it is plural.  Steal
  // 1 VP from EACH tied highest-scoring opponent, not a chosen one.
  // "Steal" cannot transfer a point from yourself to yourself.
  const max=Math.max(...living.map(p=>p.vp));
  const victims=living.filter(p=>p.id!==ownerId&&p.vp===max&&p.vp>0);
  for(const victim of victims){victim.vp--;owner.vp++;}
  return {players:copied,victims:victims.map(p=>p.id),stolen:victims.length};
}

export function eligibleTwinMasersPairs({seats}){
  if(!Array.isArray(seats)||seats.length<2||seats.length>6)
    throw new RangeError("Need 2–6 Monster seating positions");
  const pairs=[];
  // The card says "choose 2 Monsters seated next to EACH OTHER", not
  // "choose the 2 adjacent to you". Owner can be chosen. Eliminated
  // Monsters are removed from turn order; this is a LOCAL house choice.
  const remaining=seats.filter(s=>s.hp>0&&s.alive!==false);
  if(remaining.length<2)return [];
  for(let i=0;i<remaining.length;i++){
    const a=remaining[i],b=remaining[(i+1)%remaining.length];
    const key=[a.id,b.id].sort().join("|");
    if(!pairs.some(p=>p.key===key))pairs.push({ids:[a.id,b.id],key});
  }
  return pairs.map(p=>p.ids);
}

export function twinMasersHit({seats,chosenIds,hasThreeSmashes}){
  if(!Array.isArray(chosenIds)||chosenIds.length!==2||new Set(chosenIds).size!==2)
    throw new RangeError("Choose exactly two distinct Monsters");
  const pairs=eligibleTwinMasersPairs({seats});
  if(!pairs.some(p=>p.every(x=>chosenIds.includes(x))))
    throw new RangeError("Chosen pair are not adjacent living Monsters");
  const next=structuredClone(seats);
  if(hasThreeSmashes){
    for(const p of next)if(chosenIds.includes(p.id))p.hp=Math.max(0,p.hp-1);
  }
  return {seats:next,damaged:hasThreeSmashes?[...chosenIds]:[]};
}

export function shouldReapplyEffectThisRoll({
  effectId,
  alreadyTriggeredEffects,
}){
  if(!effectId||!Array.isArray(alreadyTriggeredEffects))
    throw new TypeError("Expected effect identity and resolved-effect log");
  return !alreadyTriggeredEffects.includes(effectId);
}
