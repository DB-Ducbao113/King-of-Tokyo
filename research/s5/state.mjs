import {getCard} from "./registry.mjs";
import {requirePlayable} from "./rules.mjs";
import {FACES,MONSTERS,living,nonnegative,active} from "./model.mjs";
import {newDice} from "./dice.mjs";
import {shuffle,createEvolutionZones} from "./evolution.mjs";
import {FIRST_PLAYER_MODES,validateFirstPlayerState} from "./first-player.mjs";

export const PHASES=Object.freeze(["setup","first_player","starting","roll","resolving","buy","ending","finished"]);
export const LEGACY_RULESET="king-of-tokyo-godzilla-2026-s2-local-v1";
export const RULESET="king-of-tokyo-godzilla-2026-s2-local-v2";
export const HOUSE_12_RULESET="king-of-tokyo-godzilla-2026-house-12hp-v1";
const record=value=>value!==null&&typeof value==="object"&&!Array.isArray(value)&&
  [Object.prototype,null].includes(Object.getPrototypeOf(value));
const positive=(n,label)=>{
  if(!Number.isSafeInteger(n)||n<1)throw new RangeError("Invalid "+label);
};
export function createState({monsterIds,powerDeck,evolutionDecks,random,shuffleDecks=true,scenario="standard",
  healthCap=10,firstPlayerMode="seat_order",twoPlayerTokyoEnergy=true}){
  if(healthCap!==10&&healthCap!==12)throw new RangeError("Supported Health cap: 10 or 12");
  if(!FIRST_PLAYER_MODES.includes(firstPlayerMode))throw new RangeError("Invalid first-player mode");
  if(typeof twoPlayerTokyoEnergy!=="boolean")throw new TypeError("Two-player Tokyo Energy option must be boolean");
  if(!Array.isArray(monsterIds)||monsterIds.length<2||monsterIds.length>6||
     new Set(monsterIds).size!==monsterIds.length||monsterIds.some(id=>!MONSTERS.some(m=>m.id===id)))
    throw new RangeError("Select 2–6 distinct Monsters");
  if(!["standard","guided"].includes(scenario))throw new RangeError("Invalid scenario");
  if(!Array.isArray(powerDeck)||powerDeck.length<1)throw new RangeError("Power deck is empty");
  for(const id of powerDeck)if(requirePlayable(id).deck!=="energy")throw new RangeError("Power deck contains Evolution");
  const pool=[...powerDeck];
  const players=monsterIds.map((id,seat)=>{
    const deck=evolutionDecks[id];
    if(!Array.isArray(deck)||!deck.length)throw new RangeError("Missing playable Evolution deck: "+id);
    for(const cardId of deck){
      const card=requirePlayable(cardId);
      if(card.deck!=="evolution"||card.monster!==id)throw new RangeError("Wrong Evolution owner: "+cardId);
    }
    pool.push(...deck);
    const evolution=shuffleDecks?createEvolutionZones(deck,random):
      {draw:[...deck].reverse(),hand:[],active:[],discard:[]};
    return {...MONSTERS.find(m=>m.id===id),seat,hp:healthCap,vp:0,
      energy:scenario==="guided"&&seat===0?9:0,diceTokens:0,
      alive:true,tokyo:null,keeps:[],evolution};
  });
  if(new Set(pool).size!==pool.length)throw new RangeError("Duplicate physical card");
  return {version:"s5-v1",ruleset:healthCap===12?HOUSE_12_RULESET:RULESET,healthCap,scenario,
    firstPlayerMode,twoPlayerTokyoEnergy,firstPlayerContest:null,
    phase:"setup",turn:1,round:1,activeIndex:0,players,cardPool:pool,
    market:[null,null,null],drawPile:shuffleDecks?shuffle(powerDeck,random):[...powerDeck],
    discardPile:[],pendingPower:[],peek:[],evolutionOffers:{},
    eventStoredEnergy:{},pendingExtraTurns:[],pendingYields:[],damageBatch:null,attachments:[],
    ...newDice(),roll:null,turnData:{bought:0,damageBy:{},lostBy:{},smashesBy:{},smashTargets:[],
      extraRerolls:0,rerolledFaces:{},criticalSmashLoss:{},shobijinUsed:false},
    combat:{teleporterEnergy:{},ruggedDown:[],shieldUntilTurn:{},yieldIntent:{}},
    queue:[],pendingChoice:null,choiceVersion:0,winnerId:null,endReason:null,log:[],
    effectSequence:0,effectHistory:[]};
}

export function validateS5State(s){
  if(!record(s)||s.version!=="s5-v1"||
     !((s.ruleset===RULESET&&s.healthCap===10)||
       (s.ruleset===HOUSE_12_RULESET&&s.healthCap===12))||
     !["standard","guided"].includes(s.scenario)||!PHASES.includes(s.phase)||
     !Array.isArray(s.players)||s.players.length<2||s.players.length>6||
     !Number.isInteger(s.activeIndex)||!s.players[s.activeIndex])throw new Error("Invalid S5 state");
  validateFirstPlayerState(s);
  positive(s.turn,"turn");positive(s.round,"round");
  if(s.round>s.turn)throw new Error("Round exceeds turn");
  for(const key of ["queue","drawPile","discardPile","peek","pendingPower","attachments",
    "pendingExtraTurns","pendingYields","cardPool","log","held"])
    if(!Array.isArray(s[key]))throw new Error("Invalid array: "+key);
  for(const key of ["eventStoredEnergy","evolutionOffers","turnData"])
    if(!record(s[key]))throw new Error("Invalid record: "+key);
  if(!Object.hasOwn(s,"pendingChoice")||
     (s.pendingChoice!==null&&!record(s.pendingChoice)))throw new Error("Invalid runtime state");
  nonnegative(s.choiceVersion,"Choice version");
  nonnegative(s.effectSequence,"Effect sequence");
  if(!Array.isArray(s.effectHistory)||s.effectHistory.length>120)throw new Error("Invalid effect history");
  const traces=[...s.effectHistory,...s.queue.map(j=>j._trace),
    ...(s.pendingChoice?[s.pendingChoice._trace]:[])];
  const sequences=new Set();
  for(const trace of traces){
    if(!record(trace)||!Number.isSafeInteger(trace.sequence)||trace.sequence<1||
       trace.sequence>s.effectSequence||sequences.has(trace.sequence)||
       (trace.parent!==null&&(!Number.isSafeInteger(trace.parent)||trace.parent<1||trace.parent>=trace.sequence))||
       !["pending","paused","completed","cancelled"].includes(trace.status))
      throw new Error("Invalid effect trace");
    sequences.add(trace.sequence);
  }
  if(!Array.isArray(s.market)||s.market.length!==3||!Array.isArray(s.dice)||
     s.dice.length>8||s.dice.length!==s.held.length||!s.dice.every(f=>f===null||FACES.includes(f))||
     !s.held.every(v=>typeof v==="boolean"))throw new Error("Invalid dice or market");
  for(const key of ["rollCount","tokensSpent"])nonnegative(s[key],key);
  if(s.tokensSpent>2||!Number.isSafeInteger(s.maxRolls)||s.maxRolls<1||s.rollCount>s.maxRolls)
    throw new Error("Invalid roll limits");
  if(s.rollCount&&s.dice.includes(null))throw new Error("Missing rolled face");
  const seen=new Set();
  const track=(id,deck,monster=null)=>{
    if(typeof id!=="string")throw new Error("Invalid physical card ID");
    const card=requirePlayable(id);
    if(card.deck!==deck||(monster&&card.monster!==monster))throw new Error("Card in wrong zone: "+id);
    if(seen.has(id))throw new Error("Duplicate card: "+id);
    seen.add(id);
  };
  for(const id of s.market)if(id!==null)track(id,"energy");
  for(const id of [...s.drawPile,...s.discardPile,...s.peek])track(id,"energy");
  for(const id of s.pendingPower)track(id,"energy");
  for(const a of s.attachments){
    if(!s.players.some(p=>p.id===a.ownerId)||!s.players.some(p=>p.id===a.holderId)||
       a.ownerId===a.holderId||a.cardId!=="evo-mechagodzilla-absolute-zero-cannon")
      throw new Error("Invalid Evolution attachment");
    track(a.cardId,"evolution",a.ownerId);
  }
  const players=new Set(),spaces=new Set();
  for(const [i,p] of s.players.entries()){
    if(!record(p)||players.has(p.id)||p.seat!==i||!MONSTERS.some(m=>m.id===p.id))throw new Error("Invalid seating");
    players.add(p.id);
    for(const resource of ["hp","vp","energy","diceTokens"])nonnegative(p[resource],resource);
    // A multi-target damage packet may pause on a later defender while
    // an earlier target awaits atomic elimination settlement.
    if(p.hp>s.healthCap||typeof p.alive!=="boolean"||
      (!s.damageBatch&&p.alive!==(p.hp>0))||(!p.alive&&p.hp>0))throw new Error("Invalid health: "+p.id);
    if(p.tokyo!==null){
      if(!p.alive||!["city","bay"].includes(p.tokyo)||spaces.has(p.tokyo))
        throw new Error("Invalid Tokyo occupancy");
      spaces.add(p.tokyo);
    }
    if(!Array.isArray(p.keeps)||!record(p.evolution))throw new Error("Invalid card zones");
    for(const id of p.keeps){
      track(id,"energy");if(getCard(id).type!=="keep")throw new Error("Non-Keep in Keep zone");
    }
    for(const zone of ["draw","discard","hand","active"]){
      if(!Array.isArray(p.evolution[zone]))throw new Error("Invalid Evolution zone");
      for(const id of p.evolution[zone]){
        track(id,"evolution",p.id);
        if(zone==="active"&&getCard(id).type!=="permanent")throw new Error("Temporary Evolution left active");
      }
    }
    const offer=s.evolutionOffers[p.id];
    if(offer!==undefined&&(!Array.isArray(offer)||offer.length<1||offer.length>2))
      throw new Error("Invalid Evolution offer");
    for(const id of offer??[])track(id,"evolution",p.id);
  }
  for(const id of Object.keys(s.evolutionOffers))
    if(!players.has(id))throw new Error("Unknown Evolution offer owner");
  for(const [id,n] of Object.entries(s.eventStoredEnergy)){
    if(id!=="event-satellite-dish")throw new Error("Unknown Event energy ledger");
    nonnegative(n,"Event stored Energy");
    if(n>0&&!s.market.includes(id)&&!s.pendingPower.includes(id))
      throw new Error("Stored Energy without its Event");
  }
  nonnegative(s.turnData.bought,"Purchase count");
  nonnegative(s.turnData.extraRerolls??0,"Additional rerolls");
  if(!record(s.turnData.rerolledFaces??{}))throw new Error("Invalid reroll history");
  for(const [face,n] of Object.entries(s.turnData.rerolledFaces??{})){
    if(!FACES.includes(face))throw new Error("Unknown rerolled face");
    nonnegative(n,"Rerolled face count");
  }
  if(!record(s.turnData.criticalSmashLoss??{}))throw new Error("Invalid single-hit Smash ledger");
  for(const [id,n] of Object.entries(s.turnData.criticalSmashLoss??{})){
    if(!players.has(id))throw new Error("Invalid critical Smash target");
    nonnegative(n,"Critical Smash loss");
  }
  for(const key of ["shobijinUsed","s6SkippedRollUnresolved","s6HighAltitudePaid"])
    if(s.turnData[key]!==undefined&&typeof s.turnData[key]!=="boolean")
      throw new Error("Invalid S6 turn flag: "+key);
  const filthPaid=s.turnData.s6FilthPaid??[];
  if(!Array.isArray(filthPaid)||filthPaid.length>1||
     filthPaid.some(id=>id!=="hedorah"||!players.has(id)))
    throw new Error("Invalid Filth Eater ledger");
  if(s.damageBatch!==null){
    const batch=s.damageBatch;
    if(!record(batch)||!players.has(batch.actorId)||
      !["card","smash"].includes(batch.source)||!Array.isArray(batch.losses))
      throw new Error("Invalid pending damage batch");
    const losses=new Set();
    for(const loss of batch.losses){
      if(!record(loss)||!players.has(loss.targetId)||losses.has(loss.targetId)||
        loss.actorId!==batch.actorId||loss.source!==batch.source)
        throw new Error("Invalid damage loss record");
      positive(loss.amount,"Actual damage loss");
      losses.add(loss.targetId);
    }
    const rewards=batch.finalCombatRewards??[];
    if(!Array.isArray(rewards)||rewards.length>1||rewards.some(r=>
      !record(r)||r.cardId!=="evo-rodan-opportunist"||r.playerId!=="rodan"||
      !players.has(r.playerId)||!losses.has(r.targetId)||r.targetId===r.playerId||
      !s.players.find(p=>p.id===r.playerId).evolution.discard.includes(r.cardId)))
      throw new Error("Invalid deferred Opportunist reward");
  }
  // S6 persistent card counters; older trusted S5 snapshots can omit these.
  if(s.combat!==undefined){
    const c=s.combat;
    if(!record(c)||!record(c.teleporterEnergy)||!Array.isArray(c.ruggedDown)||
      !record(c.shieldUntilTurn)||!record(c.yieldIntent??{}))throw new Error("Invalid combat state");
    for(const [id,n] of Object.entries(c.teleporterEnergy)){
      if(!players.has(id))throw new Error("Invalid Teleporter owner");
      nonnegative(n,"Stored Teleporter Energy");
      if(n>0&&!s.players.some(p=>p.id===id&&p.keeps.includes("energy-quantum-teleporter")))
        throw new Error("Stored Energy without Quantum Teleporter");
    }
    if(new Set(c.ruggedDown).size!==c.ruggedDown.length||c.ruggedDown.some(id=>!players.has(id)))
      throw new Error("Invalid face-down armor ledger");
    for(const [id,n] of Object.entries(c.shieldUntilTurn)){
      if(!players.has(id))throw new Error("Invalid shield owner");
      positive(n,"Shield expiry turn");
    }
    for(const [id,intent] of Object.entries(c.yieldIntent??{}))
      if(!players.has(id)||!["stay","leave"].includes(intent))
        throw new Error("Invalid Yield intent");
  }
  for(const key of ["damageBy","lostBy","smashesBy"]){
    if(!record(s.turnData[key]))throw new Error("Invalid turn ledger: "+key);
    for(const [id,n] of Object.entries(s.turnData[key])){
      if(!players.has(id))throw new Error("Unknown turn ledger owner");
      nonnegative(n,key);
    }
  }
  for(const ids of [s.turnData.smashTargets,s.pendingYields]){
    if(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.some(id=>!players.has(id)))
      throw new Error("Invalid turn target list");
  }
  for(const turn of s.pendingExtraTurns)
    if(!record(turn)||!players.has(turn.playerId)||!["chronocure","and_action"].includes(turn.source))
      throw new Error("Invalid extra turn");
  if(!Array.isArray(s.cardPool)||seen.size!==s.cardPool.length||
     s.cardPool.some(id=>!seen.has(id))||new Set(s.cardPool).size!==s.cardPool.length)
    throw new Error("Physical card conservation failed");
  if(!s.damageBatch&&s.players.filter(living).length<=4&&spaces.has("bay"))throw new Error("Bay requires five living Monsters");
  if(s.pendingChoice&&!players.has(s.pendingChoice.actorId))throw new Error("Invalid choice actor");
  if(s.phase!=="finished"&&(s.winnerId!==null||s.endReason!==null))throw new Error("Premature winner");
  if(["setup","starting","resolving","ending"].includes(s.phase)&&!s.pendingChoice)
    throw new Error("Unsettled phase without a choice");
  if(s.phase!=="finished"&&!s.pendingChoice&&s.queue.length)throw new Error("Unprocessed effect queue");
  if(s.phase==="finished"){
    if(s.pendingChoice||s.queue.length)throw new Error("Finished game has pending work");
    if(s.winnerId!==null&&!s.players.some(p=>p.id===s.winnerId&&living(p)))throw new Error("Invalid winner");
  }else if(!living(active(s))&&!s.pendingChoice)throw new Error("Dead active player");
  return true;
}

/** One physical identity per location; derives current ownership without
 * introducing a second mutable card ledger. */
export function cardLocations(s){
  validateS5State(s);
  const locations=[];
  const add=(id,zone,holder=null,owner=holder,slot=null)=>{
    const card=getCard(id);
    locations.push({instanceId:id,cardId:id,origin:card.monster??"power-deck",
      owner,holder,zone,slot});
  };
  for(const [slot,id] of s.market.entries())if(id)add(id,"market",null,null,slot);
  for(const zone of ["drawPile","discardPile","pendingPower","peek"])
    for(const id of s[zone])add(id,zone);
  for(const p of s.players){
    for(const id of p.keeps)add(id,"keep",p.id);
    for(const zone of ["draw","hand","discard","active"])
      for(const id of p.evolution[zone])add(id,"evolution."+zone,p.id);
    for(const id of s.evolutionOffers[p.id]??[])add(id,"evolution.offer",p.id);
  }
  for(const a of s.attachments)add(a.cardId,"attachment",a.holderId,a.ownerId);
  return locations;
}
