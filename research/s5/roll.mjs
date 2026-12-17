import {getCard} from "./registry.mjs";
import {RULES,ownedRules,modifiers} from "./rules.mjs";
import {active,player,living,survivors,FACES,has,count,job,choice,option,optional,gain,damage,emit,log} from "./model.mjs";
import {countRoll,rerollSelectedDice} from "./dice.mjs";

const ACTION="energy-and-action",SMOKE="energy-smoke-cannister",STINK="energy-stink-cannister";
const STASIS="energy-stasis-generator";
// Each numbered face is resolved separately. Combining 1/2/3 in one packet
// prevents the active Monster from ordering separate VP awards against other
// dice and mandatory reactions (official p5 resolve order).
const GROUPS=["1","2","3","energy","heart","claw"];
const groupFaces=group=>group==="numbers"?["1","2","3"]:[group];
const smashes=s=>count(s,"claw")+(s.roll?.virtualSmashes??0);
function recount(s){
  s.roll.counts=Object.fromEntries(FACES.map(f=>[f,0]));
  for(const die of s.roll.results)if(die.status!=="cancelled")s.roll.counts[die.face]++;
}
function pendingDice(s,group=null){
  return s.roll.results.filter(d=>d.status==="pending"&&(!group||groupFaces(group).includes(d.face)));
}
function hasGroup(s,group){
  return pendingDice(s,group).length>0||(group==="claw"&&s.roll.virtualSmashes>0);
}
function targets(s){
  const a=active(s);
  return survivors(s).filter(p=>p.id!==a.id&&
    (modifiers(s,a.id,"smashAll")||Boolean(a.tokyo)!==Boolean(p.tokyo)));
}
function heartBlockedByStasis(s){
  const current=active(s).id;
  return survivors(s).some(p=>p.id!==current&&p.tokyo&&p.keeps.includes(STASIS));
}
function eligibleModifiers(s){
  const p=active(s);
  return ownedRules(p).filter(id=>!s.roll.usedModifiers.includes(id)&&
    RULES[id]?.rollModifier?.(s,p.id)?.length>0);
}
function consumeGroup(s,group){
  for(const die of pendingDice(s,group))die.status="resolved";
  if(group==="claw"){
    s.roll.resolvedVirtualSmashes=s.roll.virtualSmashes;
    s.roll.virtualSmashes=0;
  }
  if(!s.roll.done.includes(group))s.roll.done.push(group);
}
export const ROLL_HANDLERS={
  openFinalRoll(s,j,api){
    if(!s.rollCount)throw new Error("Roll dice first");
    // Local v2: Cat Eyes is the sole before-lock opponent interrupt, with
    // an actor-scoped choice. RNG remains the engine's injected source.
    s.phase="resolving";s.window="cat_eyes";
    api.prepend([job("s6CatEyesWindow"),job("lockFinalRoll")]);
  },
  lockFinalRoll(s,j,api){
    const p=active(s);
    if(s.phase!=="resolving"||s.window!=="cat_eyes"||s.roll!==null)
      throw new Error("Physical Roll can only be locked after Cat Eyes window");
    s.phase="resolving";s.window="final_roll";
    s.roll={faces:[...s.dice],counts:countRoll(s),virtualSmashes:0,resolvedVirtualSmashes:0,
      results:s.dice.map((face,i)=>({id:"die-"+i,face,status:"pending"})),
      usedModifiers:[],done:[],protectedTargets:[]};
    log(s,"final_roll",{playerId:p.id,faces:s.roll.faces});
    api.prepend([
      job("modifierWindow"),
      emit("finalRoll",p.id),
      job("beforeResolve"),
    ]);
  },
  modifierWindow(s,j,api){
    if(!living(active(s)))return;
    const ids=eligibleModifiers(s);
    if(!ids.length)return;
    const jobs=id=>[job("applyModifier",{cardId:id}),job("modifierWindow")];
    if(ids.length===1)api.prepend(jobs(ids[0]));
    else api.prepend([choice(active(s).id,"Choose the next distinct Roll modifier",
      ids.map(id=>option(id,getCard(id).name,jobs(id))))]);
  },
  applyModifier(s,j,api){
    const p=active(s);
    if(!eligibleModifiers(s).includes(j.cardId))throw new Error("Modifier no longer eligible");
    s.roll.usedModifiers.push(j.cardId);
    log(s,"roll_modifier",{playerId:p.id,cardId:j.cardId});
    api.prepend(RULES[j.cardId].rollModifier(s,p.id));
  },
  addSmashes(s,j){
    if(!s.roll||!Number.isSafeInteger(j.amount)||j.amount<0)throw new Error("Invalid virtual Smash");
    s.roll.virtualSmashes+=j.amount;
  },
  beforeResolve(s,j,api){
    const p=active(s);
    if(!living(p)){api.prepend([job("advanceTurn")]);return;}
    s.window="before_roll_resolve";
    const continuation=job("convertEnergyPulse");
    const action=RULES[ACTION]?.activation;
    if(has(p,ACTION)&&action?.canActivate(s,p.id))
      api.prepend([choice(p.id,"And... Action!: end this turn without resolving dice?",[
        option("use","Use",action.jobs(s,p.id)),option("decline","Resolve the Roll",[continuation]),
      ])]);
    else api.prepend([continuation]);
  },
  convertEnergyPulse(s,j,api){
    const p=active(s);
    const ones=pendingDice(s,"numbers").filter(d=>d.face==="1").length;
    if(ones&&modifiers(s,p.id,"energyPulse")){
      api.prepend([choice(p.id,"Energy Pulse: convert number-one results to Energy",
        Array.from({length:ones+1},(_,n)=>option(String(n),"Convert "+n,[job("convertOnes",{amount:n})])))]);
    }else api.prepend([
      job("reactionWindow",{event:emit("s6FinalRoll",p.id)}),
      job("resolveOrder"),
    ]);
  },
  convertOnes(s,j,api){
    const ones=pendingDice(s,"numbers").filter(d=>d.face==="1");
    if(!Number.isInteger(j.amount)||j.amount<0||j.amount>ones.length)throw new Error("Invalid conversion");
    for(const d of ones.slice(0,j.amount))d.face="energy";
    recount(s);api.prepend([
      job("reactionWindow",{event:emit("s6FinalRoll",active(s).id)}),
      job("resolveOrder"),
    ]);
  },
  resolveOrder(s,j,api){
    if(!living(active(s))){api.prepend([job("advanceTurn")]);return;}
    s.window="resolve_dice";
    const groups=GROUPS.filter(g=>!s.roll.done.includes(g)&&hasGroup(s,g));
    if(!groups.length){api.prepend([job("afterRoll")]);return;}
    const jobs=g=>[job("resolveGroup",{group:g}),job("resolveOrder")];
    if(groups.length===1)api.prepend(jobs(groups[0]));
    else api.prepend([choice(active(s).id,"Choose which remaining dice results to resolve",
      groups.map(g=>option(g,g,jobs(g))))]);
  },
  resolveGroup(s,j,api){
    if(s.roll.done.includes(j.group)||!GROUPS.includes(j.group))throw new Error("Dice group already resolved");
    // Stasis prevents other Monsters from using Heart die faces while its
    // owner occupies Tokyo. The faces remain a locked Roll record (three
    // rolled Hearts still qualify the ordinary Evolution draw).
    if(j.group==="heart"&&heartBlockedByStasis(s))
      api.prepend([job("commitGroup",{group:j.group})]);
    else if(j.group==="claw"||j.group==="heart")
      api.prepend([job("cannisterWindow",{group:j.group,seen:[]})]);
    else api.prepend([job("commitGroup",{group:j.group})]);
  },
  cannisterWindow(s,j,api){
    const cardId=j.group==="claw"?SMOKE:STINK;
    if(!hasGroup(s,j.group)){api.prepend([job("commitGroup",{group:j.group})]);return;}
    const owner=survivors(s).find(p=>p.keeps.includes(cardId)&&!j.seen.includes(p.id));
    if(!owner){
      api.prepend([j.group==="claw"?job("outOfReachWindow",{seen:[]}):job("commitGroup",{group:j.group})]);
      return;
    }
    api.prepend([choice(owner.id,getCard(cardId).name+": cancel unresolved "+j.group+" results?",[
      option("use","Discard and cancel",[
        job("discardKeep",{playerId:owner.id,cardId}),job("cancelGroup",{group:j.group}),
        job("commitGroup",{group:j.group})]),
      option("decline","Decline",[job("cannisterWindow",{group:j.group,seen:[...j.seen,owner.id]})]),
    ])]);
  },
  cancelGroup(s,j){
    for(const d of pendingDice(s,j.group))d.status="cancelled";
    if(j.group==="claw")s.roll.virtualSmashes=0;
    recount(s);log(s,"dice_cancelled",{group:j.group});
  },
  outOfReachWindow(s,j,api){
    if(!hasGroup(s,"claw")){api.prepend([job("commitGroup",{group:"claw"})]);return;}
    const owner=targets(s).find(p=>modifiers(s,p.id,"outOfReach")&&!j.seen.includes(p.id));
    if(!owner){api.prepend([job("commitGroup",{group:"claw"})]);return;}
    const next=job("outOfReachWindow",{seen:[...j.seen,owner.id]});
    api.prepend([choice(active(s).id,"Out of Reach: discard one unresolved physical die to hit "+owner.name,[
      ...pendingDice(s).map(d=>option(d.id,"Discard "+d.face,[job("cancelDie",{dieId:d.id}),next])),
      option("protect","Do not damage "+owner.name,[job("protectTarget",{playerId:owner.id}),next]),
    ])]);
  },
  cancelDie(s,j){
    const d=pendingDice(s).find(d=>d.id===j.dieId);
    if(!d)throw new Error("Only unresolved dice may be discarded");
    d.status="cancelled";recount(s);log(s,"die_cancelled",{dieId:d.id,face:d.face});
  },
  protectTarget(s,j){
    if(!s.roll.protectedTargets.includes(j.playerId))s.roll.protectedTargets.push(j.playerId);
  },
  commitGroup(s,j,api){
    const p=active(s),g=j.group;
    if(!living(p))return;
    const pending=pendingDice(s,g);
    const numberCounts=Object.fromEntries(groupFaces(g).map(f=>[f,pending.filter(d=>d.face===f).length]));
    const n=pending.length+(g==="claw"?s.roll.virtualSmashes:0);
    consumeGroup(s,g);
    log(s,"resolve_group",{playerId:p.id,group:g,count:n});
    if(["1","2","3"].includes(g)){
      const c=numberCounts[g];
      const score=c>=3?Number(g)+c-3:0;
      api.prepend([gain(p.id,"vp",score,"dice")]);
    }else if(g==="energy")api.prepend([gain(p.id,"energy",n,"dice")]);
    else if(g==="heart"){
      if(heartBlockedByStasis(s)){
        log(s,"dice_suppressed",{group:"heart",source:STASIS});
      }else api.prepend([gain(p.id,"hp",n,"rolled_heart")]);
    }
    else if(g==="claw"&&n>0)api.prepend([damage(targets(s).map(p=>p.id),n,p.id,"smash")]);
  },
  afterRoll(s,j,api){
    const p=active(s);
    if(!living(p)){api.prepend([job("advanceTurn")]);return;}
    // Evolution checks the final interpreted Roll after card face changes.
    // A cancelled Heart still counts as rolled; a Heart converted to Smash
    // does not. Neither a blocked heal nor Tokyo changes that Roll result.
    api.prepend([
      ...(s.roll.results.filter(die=>die.face==="heart").length>=3
        ?[job("offerEvolution",{playerId:p.id,setup:false})]:[]),
      job("offerCannon"),job("offerYield"),job("enterTokyo"),job("openBuy"),
    ]);
  },
};

/**
 * Runtime assembly supplies the very same RNG used by normal rollDice.
 * Keeping this handler in a factory makes the Cat Eyes choice serializable
 * without introducing global or fake random sources.
 */
export function makeRollHandlers(random){
  if(typeof random!=="function")throw new TypeError("Roll handlers require RNG");
  return {
    ...ROLL_HANDLERS,
    s6CatEyesReroll(s,j,api){
      const current=active(s);
      const hedorah=s.players.find(p=>p.id==="hedorah");
      if(s.phase!=="resolving"||s.window!=="cat_eyes"||s.roll!==null||
         j.actorId!==current.id||j.ownerId!=="hedorah"||
         !hedorah||!living(hedorah)||hedorah.tokyo===null||
         !hedorah.evolution.active.includes("evo-hedorah-cat-eyes")||
         current.id===hedorah.id){
        throw new Error("Cat Eyes may only force an opposing unlocked Roll in Tokyo");
      }
      rerollSelectedDice(s,random,[j.index]);
      log(s,"cat_eyes_reroll",{ownerId:hedorah.id,playerId:current.id,index:j.index});
      // A forced reroll of an Energy face counts for Omega Power Plant;
      // rerolled Smash results likewise count for Omega Whip at final Roll.
      api.prepend([job("s6RerollRewards",{playerId:current.id})]);
    },
  };
}
