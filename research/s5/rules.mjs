import {CATALOG,getCard} from "./registry.mjs";
import {POWER_RULES,POWER_HANDLERS} from "./power-rules.mjs";
import {EVENT_RULES,EVENT_HANDLERS} from "./event-rules.mjs";
import {EVOLUTION_RULES,EVOLUTION_HANDLERS} from "./evolution-rules.mjs";
import {MARKET_RULES,MARKET_HANDLERS} from "./s6-market-rules.mjs";
import {ROLL_RULES,ROLL_CARD_HANDLERS} from "./s6-roll-rules.mjs";
import {COMBAT_RULES,COMBAT_HANDLERS} from "./s6-combat-rules.mjs";
import {FINAL_MARKET_RULES,FINAL_MARKET_HANDLERS} from "./s6-final-market.mjs";
import {FINAL_ROLL_RULES,FINAL_ROLL_HANDLERS} from "./s6-final-roll.mjs";
import {FINAL_COMBAT_RULES,FINAL_COMBAT_HANDLERS} from "./s6-final-combat.mjs";
import {player,survivors,active,has,job} from "./model.mjs";

const BASE_RULES=Object.freeze({...POWER_RULES,...EVENT_RULES,...EVOLUTION_RULES});
const BASE_DISABLED=new Set(["event-super-soldiers","event-aggravating-drones",
  "energy-pep-song","evo-rodan-unstoppable"]);
export const BASE_SUPPORTED_IDS=Object.freeze([...CATALOG.keys()]
  .filter(id=>Object.hasOwn(BASE_RULES,id)&&!BASE_DISABLED.has(id)));
export const RULES=Object.freeze({...BASE_RULES,...MARKET_RULES,...ROLL_RULES,...COMBAT_RULES,
  ...FINAL_MARKET_RULES,...FINAL_ROLL_RULES,...FINAL_COMBAT_RULES});
export const CARD_HANDLERS=Object.freeze({...POWER_HANDLERS,...EVENT_HANDLERS,...EVOLUTION_HANDLERS,
  ...MARKET_HANDLERS,...ROLL_CARD_HANDLERS,...COMBAT_HANDLERS,...FINAL_MARKET_HANDLERS,
  ...FINAL_ROLL_HANDLERS,...FINAL_COMBAT_HANDLERS});
// Unresolved card timing is explicitly disabled instead of silently executed.
export const PARTIAL_RULES=Object.freeze({});
export const ADAPTER_IDS=Object.freeze([...CATALOG.keys()].filter(id=>Object.hasOwn(RULES,id)));
export const SUPPORTED_IDS=Object.freeze(ADAPTER_IDS.filter(id=>!Object.hasOwn(PARTIAL_RULES,id)));
export function requirePlayable(id){
  const card=getCard(id);
  if(!card||!Object.hasOwn(RULES,id)||Object.hasOwn(PARTIAL_RULES,id))
    throw new RangeError("UNSUPPORTED_EFFECT: "+id+(PARTIAL_RULES[id]?" — "+PARTIAL_RULES[id]:""));
  return card;
}
export function supportedCards(deck,monster=null){
  return SUPPORTED_IDS.filter(id=>{
    const card=getCard(id);
    return card.deck===deck&&(!monster||card.monster===monster);
  });
}
export function ownedRules(p){
  return [...p.keeps,...p.evolution.active];
}
export function modifiers(s,playerId,key){
  const ids=[...s.market.filter(id=>id&&getCard(id).type==="event"),...ownedRules(player(s,playerId))];
  const values=ids.map(id=>RULES[id]?.modifiers?.[key]).filter(x=>x!==undefined);
  if(values.some(v=>typeof v==="number"))return values.reduce((sum,v)=>sum+(typeof v==="number"?v:0),0);
  return values.some(Boolean);
}
export function hookJobs(s,event){
  const entries=[];
  // A card in the market is an ongoing rule, except a purchased event
  // is no longer there. Its one-shot purchase hook is added separately.
  for(const id of s.market.filter(Boolean)){
    if(getCard(id).type!=="event"||!RULES[id]?.hooks?.[event.name])continue;
    if(["reveal","purchase","play"].includes(event.name)&&event.cardId!==id)continue;
    entries.push({cardId:id,ownerId:event.actorId,event:{...event,cardId:id}});
  }
  for(const p of survivors(s)){
    for(const id of ownedRules(p)){
      if(RULES[id]?.hooks?.[event.name])entries.push({cardId:id,ownerId:p.id});
    }
  }
  if(event.cardId&&["purchase","play"].includes(event.name)&&
      RULES[event.cardId]?.hooks?.[event.name]&&
      !entries.some(x=>x.cardId===event.cardId&&x.ownerId===event.actorId))
    entries.push({cardId:event.cardId,ownerId:event.actorId});
  return entries.map(entry=>job("cardHook",{...entry,event:entry.event??event}));
}
export function hookStillPresent(s,cardId,ownerId,event){
  if(event.cardId===cardId&&["purchase","play"].includes(event.name))return true;
  const meta=getCard(cardId);
  if(meta.type==="event")return s.market.includes(cardId);
  const p=player(s,ownerId);
  return p.alive&&p.hp>0&&has(p,cardId);
}
