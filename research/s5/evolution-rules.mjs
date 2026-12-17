import {active,player,living,survivors,otherIds,count,matching,has,job,gain,damage,
  choice,option,optional} from "./model.mjs";
import {eligibleTwinMasersPairs} from "../s2/reference_community_cases.mjs";

const own = (fn)=>(s,id,e)=>e.actorId===id?fn(s,id,e):[];
const manual = (jobs,canActivate=()=>true)=>({event:"manual",jobs,canActivate});
const E = {
  "evo-godzilla-regeneration":{modifiers:{healingBonus:1}},
  "evo-godzilla-amphibious":{modifiers:{immuneDamage:true}},
  "evo-godzilla-cultural-ambassador":{hooks:{startTurn:own((s,id)=>
    player(s,id).tokyo?[gain(id,"vp",1)]:[])}},
  "evo-godzilla-it-learns":{activation:manual((s,id)=>[gain(id,"diceTokens",2)],
    (s,id)=>active(s).id===id&&s.turnData.bought>=2)},
  "evo-ghidorah-3-headed":{hooks:{finalRoll:own((s,id)=>matching(s,3,true)?
    [gain(id,"diceTokens",1)]:[])}},
  "evo-ghidorah-monster-zero":{hooks:{finalRoll:own((s,id)=>matching(s,3,true)?
    [choice(id,"Monster Zero",[
      option("vp","+1 VP",[gain(id,"vp",1)]),option("hp","+1 HP",[gain(id,"hp",1)])])]:[])}},
  "evo-ghidorah-gravity-beam":{rollModifier:(s,id)=>matching(s,3,true)?
    [job("addSmashes",{amount:1})]:[]},
  "evo-mothra-night-flight":{activation:manual((s,id)=>[gain(id,"energy",3)])},
  "evo-mothra-rebirth":{activation:{event:"reaction",window:"lethal"}},
  "evo-mothra-moth-wings":{modifiers:{mothWings:true}},
  "evo-mothra-rescue-priestess":{activation:{event:"reaction",window:"startTurn"},
    reactions:{startTurn:(s,id,e)=>e.actorId===id&&player(s,id).tokyo?
      [gain(id,"vp",4)]:[]}},
  "evo-rodan-warm-blooded":{hooks:{finalRoll:own((s,id)=>count(s,"energy")===0?
    [gain(id,"energy",1)]:[])}},
  "evo-rodan-wing-thunderclap":{rollModifier:(s,id)=>count(s,"energy")>=3?
    [job("addSmashes",{amount:1})]:[]},
  "evo-rodan-rodan-shriek":{modifiers:{rodanShriek:true}},
  "evo-rodan-unstoppable":{activation:manual((s,id)=>[job("setHealth",{playerId:id,amount:5})],
    (s,id)=>active(s).id===id)},
  "evo-hedorah-from-orion":{activation:manual((s,id)=>[choice(id,"From Orion: divide 3 Health and Energy",
    [0,1,2,3].map(hp=>option(String(hp),hp+" HP / "+(3-hp)+" Energy",
      [gain(id,"hp",hp),gain(id,"energy",3-hp)])))])},
  "evo-hedorah-pollution-spray":{hooks:{finalRoll:own((s,id)=>matching(s,4)?
    [damage(otherIds(s,id),1,id)]:[])}},
  "evo-hedorah-wires-in-the-city":{activation:manual((s,id)=>[gain(id,"diceTokens",2)],
    (s,id)=>player(s,id).hp===s.healthCap)},
  "evo-mechagodzilla-twin-masers":{hooks:{finalRoll:own((s,id)=>{
    if(count(s,"claw")+(s.roll?.virtualSmashes??0)<3)return [];
    const pairs=eligibleTwinMasersPairs({seats:s.players});
    return pairs.length?[choice(id,"Twin Masers: choose adjacent living Monsters",
      pairs.map(pair=>option(pair.join("|"),pair.join(" + "),[damage(pair,1,id)])))]:[];
  })}},
  "evo-mechagodzilla-rail-guns":{rollModifier:(s,id)=>(count(s,"claw")+(s.roll?.virtualSmashes??0))>0&&player(s,id).energy>=2?
    [optional(id,"Rail Guns: pay 2 Energy for two virtual Smashes",[
      job("pay",{playerId:id,resource:"energy",amount:2}),job("addSmashes",{amount:2})])]:[]},
  "evo-mechagodzilla-internal-reactor":{hooks:{finalRoll:own((s,id)=>
    [gain(id,"energy",Math.floor(count(s,"energy")/2))])}},
  "evo-mechagodzilla-built-for-defense":{hooks:{yield:own((s,id)=>[gain(id,"vp",1)])}},
  "evo-mechagodzilla-heavily-armed":{activation:manual((s,id)=>[
    damage(survivors(s).filter(p=>p.hp===s.healthCap).map(p=>p.id),
      survivors(s).some(p=>p.id==="godzilla")?4:3,id)])},
  "evo-mechagodzilla-airlift":{activation:{event:"reaction",window:"enterTokyo"}},
  "evo-mechagodzilla-absolute-zero-cannon":{attachment:true},
};

export const EVOLUTION_RULES=Object.freeze(E);
export const EVOLUTION_HANDLERS=Object.freeze({});
