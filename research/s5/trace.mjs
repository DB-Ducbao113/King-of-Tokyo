// Bounded, serializable audit data. A physical card ID is also its stable
// instance ID in this edition's singleton catalog.
import {getCard} from "./registry.mjs";

const LIMIT=120;
const cardSource=value=>typeof value==="string"&&getCard(value)?value:null;
export const effectAudit=Object.freeze({
  schedule(s,j,parent=null){
    const instanceId=cardSource(j.cardId)??cardSource(j.source)??parent?.instanceId??null;
    const targets=Array.isArray(j.targets)?[...j.targets]:j.targetId?[j.targetId]:
      ["gain","loss","pay","setHealth"].includes(j.kind)&&j.playerId?[j.playerId]:[];
    return {
      sequence:++s.effectSequence,parent:parent?.sequence??null,instanceId,
      controller:j.ownerId??j.actorId??parent?.controller??j.playerId??s.players[s.activeIndex]?.id??null,
      targets,kind:j.kind,turn:s.turn,scheduledWindow:s.window??s.phase,
      status:"pending",
    };
  },
  record(s,meta,status,details={}){
    if(!meta)return;
    s.effectHistory.push({...meta,status,executionWindow:s.window??s.phase,...details});
    if(s.effectHistory.length>LIMIT)s.effectHistory.splice(0,s.effectHistory.length-LIMIT);
  },
});

// Migrate older local v1 saves without claiming historical trace evidence.
export function initializeAudit(s){
  if(!Object.hasOwn(s,"effectSequence")&&!Object.hasOwn(s,"effectHistory")){
    s.effectSequence=0;s.effectHistory=[];
    for(const j of s.queue)j._trace=effectAudit.schedule(s,j);
    if(s.pendingChoice)s.pendingChoice._trace={
      ...effectAudit.schedule(s,{kind:"choice",actorId:s.pendingChoice.actorId}),status:"paused",
    };
  }
}
