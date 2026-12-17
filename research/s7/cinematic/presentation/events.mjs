/**
 * Stable, presentation-only event projections from S6's committed snapshots.
 * This layer cannot roll dice, spend resources or decide card reactions.
 *
 * Event IDs are deterministic for the same before/after transition.
 * The caller must process each transition once; the S6 snapshot does not
 * expose a globally monotonic event sequence across sessions.
 */
import {appendedLogs} from "../feedback.mjs";

/** Public online event sequence is the only reconnect-stable commit clock.
 * Engine log is used just to enrich the authenticated owner's own private
 * Evolution draw, never to replace server-sanctioned public journal fields.
 * Hotseat still uses the original S6 append-only log.
 */
export function appendedPresentationLogs(before,after){
  if(!before||!after)return Object.freeze([]);
  const prior=before.publicTimeline,current=after.publicTimeline;
  if(prior?.schema!==1||current?.schema!==1)
    return Object.freeze(appendedLogs(before,after));
  if(!Number.isSafeInteger(prior.lastSeq)||
     !Number.isSafeInteger(current.lastSeq)||
     current.lastSeq<=prior.lastSeq)return Object.freeze([]);
  const fresh=current.events.filter(e=>e.seq>prior.lastSeq);
  if(!fresh.length||fresh[0].seq!==prior.lastSeq+1||
     fresh.at(-1).seq!==current.lastSeq)return Object.freeze([]);
  let privateLog=[];
  try{privateLog=appendedLogs(before,after);}catch{}
  const ownerDraws=privateLog.filter(e=>
    e.kind==="evolution_chosen"&&typeof e.cardId==="string");
  const result=fresh.map(row=>{
    if(row.kind!=="evolution_chosen"||row.cardId)return row;
    const match=ownerDraws.findIndex(e=>e.turn===row.turn&&
      e.playerId===row.playerId&&e.setup===row.setup);
    if(match<0)return row;
    const [owner]=ownerDraws.splice(match,1);
    return {...row,cardId:owner.cardId};
  });
  return Object.freeze(result);
}

/** Cat Eyes die animation follows the committed, public reroll index. The
 * after-snapshot's changed dice faces alone cannot prove which die should
 * spin. A repeated state GET or a reconnect must not reanimate old dice.
 */
export function catEyesSpinIndices(before,after,action){
  if(action?.type!=="choose"||!before)return Object.freeze([]);
  const count=Array.isArray(after?.dice)?after.dice.length:0;
  return Object.freeze(appendedPresentationLogs(before,after)
    .filter(e=>e.kind==="cat_eyes_reroll"&&
      Number.isSafeInteger(e.index)&&e.index>=0&&e.index<count)
    .map(e=>e.index));
}

const priority=Object.freeze({
  victory:100,elimination:90,hit:85,defense:83,evolution:80,
  card:70,tokyo:65,vp:60,heal:55,energy:45,token:40,turn:20,
});
const RESOURCE=Object.freeze({
  hp:"hp",health:"hp",vp:"vp",energy:"energy",
  diceTokens:"diceTokens",dice_token:"diceTokens",
});
const cleanId=value=>typeof value==="string"&&value?value:null;
const number=value=>Number.isFinite(value)?value:0;
const indexById=players=>new Map((players??[]).map(player=>[player.id,player]));
const resourceValue=(player,resource)=>number(player?.[resource]??0);
const delta=(targetId,resource,amount)=>Object.freeze({
  targetId,resource,amount,
});
const freezeEvent=event=>Object.freeze({
  ...event,
  targetIds:Object.freeze(event.targetIds??[]),
  deltas:Object.freeze(event.deltas??[]),
});
const fallbackActor=(entry,after)=>cleanId(
  entry.actorId??entry.playerId??entry.targetId??
  after.players?.[after.activeIndex]?.id
);
const ALLOWED=new Set(["hit","heal","vp","energy","token","tokyo","card",
  "evolution","elimination","victory","turn","defense"]);

function hash(text){
  let h=2166136261;
  for(let i=0;i<text.length;i++){
    h=Math.imul(h^text.charCodeAt(i),16777619);
  }
  return (h>>>0).toString(36);
}

/**
 * Build events for one committed transition only.
 *
 * @param {object|null} before prior authoritative snapshot
 * @param {object} after next authoritative snapshot
 * @param {object|null} action player's committed action; never an outcome
 * @returns {ReadonlyArray<object>}
 */
export function mapPresentationEvents(before,after,action=null){
  if(!Array.isArray(after?.players))return Object.freeze([]);
  const current=indexById(after.players);
  if(before&&(!Array.isArray(before.players)||
      before.turn>after.turn||
      before.players.length!==after.players.length||
      before.players.some(player=>!current.has(player.id))))return Object.freeze([]);

  const origin=before?indexById(before.players):new Map();
  const logs=before?appendedPresentationLogs(before,after):[];
  const records=[];
  const loggedResource=new Set();
  const purchases=new Set(logs.filter(item=>item.kind==="purchase_paid")
    .map(item=>String(item.playerId)+":"+String(item.cardId)));
  const fingerprint=hash(JSON.stringify([
    after.turn,after.phase,after.rollCount,after.choiceVersion,after.winnerId,
    after.log?.slice(-4),after.players.map(p=>[p.id,p.hp,p.vp,p.energy,p.diceTokens,p.tokyo,p.alive]),
    action?.type,
  ]));
  let emittedFromSeq=null;
  const emit=(kind,actorId,targetIds=[],deltas=[],cause=null,cardId=null,logTurn=after.turn)=>{
    if(!ALLOWED.has(kind))return;
    const id=emittedFromSeq!==null?
      "s7:commit:"+emittedFromSeq+":"+kind+":"+records.length:
      "s7:"+fingerprint+":"+records.length+":"+kind;
    records.push(freezeEvent({
      eventId:id,kind,turn:number(logTurn||after.turn),actorId:cleanId(actorId),
      targetIds:targetIds.filter(Boolean),cardId:cleanId(cardId),
      cause:cause??null,
      choiceVersion:Number.isInteger(after.choiceVersion)?after.choiceVersion:null,
      deltas,priority:priority[kind],
    }));
  };

  if(!before){
    const player=after.players[after.activeIndex];
    if(player)emit("turn",player.id,[player.id],[],"match-start");
    return Object.freeze(records);
  }

  for(const item of logs){
    emittedFromSeq=Number.isSafeInteger(item.seq)?item.seq:null;
    const actor=fallbackActor(item,after);
    const subject=cleanId(item.playerId??item.targetId??actor);
    const amount=number(item.amount);
    switch(item.kind){
      case "turn_started":
        emit("turn",item.playerId,[item.playerId],[],"turn-start",null,item.turn);
        break;
      case "afterDamage":
        if(amount>0&&item.targetId){
          emit("hit",item.actorId,[item.targetId],
            [delta(item.targetId,"hp",-amount)],item.source??"damage",item.cardId,item.turn);
          loggedResource.add(`${item.targetId}:hp`);
        }
        break;
      case "gain":
      case "loss":
      case "payment":{
        if(amount<=0||!subject)break;
        const resource=RESOURCE[item.resource];
        if(!resource)break;
        const signed=item.kind==="gain"?amount:-amount;
        const kind=resource==="hp"?(signed>0?"heal":"hit"):
          resource==="diceTokens"?"token":resource;
        emit(kind,actor,[subject],[delta(subject,resource,signed)],
          item.kind==="payment"?"payment":item.kind,item.cardId,item.turn);
        loggedResource.add(`${subject}:${resource}`);
        break;
      }
      case "purchase_paid":
        if(item.cardId)emit("card",item.playerId,[subject],[],
          "purchase",item.cardId,item.turn);
        break;
      case "card_effect":
        // A triggered passive is distinct from the original purchase. It
        // belongs to the actual hook owner, never the current active seat.
        // The just-purchased card's own purchase hook is one physical card
        // reveal, not two identical VFX on the same object in one commit.
        if(item.window==="purchase"&&
           purchases.has(String(item.ownerId)+":"+String(item.cardId)))break;
        if(item.ownerId)emit("card",item.ownerId,[item.ownerId],[],
          "trigger:"+String(item.window??"unknown"),item.cardId,item.turn);
        break;
      case "evolution_chosen":
        // Midgame three-Hearts choice creates an Evolution receipt. Starting
        // setup happens before the first rendered scene and is not replayed.
        if(item.playerId&&!item.setup)emit("evolution",item.playerId,[item.playerId],[],
          "draw",item.cardId,item.turn);
        break;
      case "activate_evolution":
        if(item.cardId)emit("evolution",item.playerId,[subject],[],
          "activation",item.cardId,item.turn);
        break;
      case "combat_shield":
      case "combat_rugged_armor":
      case "combat_teleporter_prevent":
        // S6's actual committed defense log vocabulary. A shield choice
        // alone cannot prove prevention; these logs are engine receipts.
        if(item.playerId)emit("defense",item.playerId,[item.playerId],[],
          item.kind,item.cardId,item.turn);
        break;
      case "combat_gravity_flux_decision":
        if(item.cardId==="evo-ghidorah-gravity-flux"&&
           ["block","allow"].includes(item.decision)&&
           ["before_hit","after_hit"].includes(item.timing))
          emit("defense",item.playerId,[item.targetId].filter(Boolean),[],
            "gravity-flux:"+item.decision+":"+item.timing,item.cardId,item.turn);
        break;
      case "enter_tokyo":
        emit("tokyo",subject,[subject],[],"enter:"+String(item.spot??"city"),
          null,item.turn);
        break;
      case "yield":
        emit("tokyo",subject,[subject],[],"yield",null,item.turn);
        break;
      case "elimination":
        emit("elimination",item.actorId??null,[item.targetId],[],
          "hp-zero",null,item.turn);
        break;
      case "finished":
        emit("victory",item.winnerId??after.winnerId,
          [item.winnerId??after.winnerId].filter(Boolean),[],
          after.endReason??"match-finished",null,item.turn);
        break;
      case "prevent_damage":
      case "shield_used":
      case "damage_prevented":
        // Only explicit S6 resolution logs prove prevention. A choice
        // labelled 'use shield' cannot prove that prevention succeeded.
        emit("defense",actor,[item.targetId??subject],[],
          item.kind,item.cardId,item.turn);
        break;
      default:break;
    }
  }
  emittedFromSeq=null;

  // Engine logging may omit a single terminal HP result. Read committed
  // counters to avoid an unreported knockout, but never double announce a
  // resource that was already reported by the same transition.
  for(const [id,player] of current){
    const previous=origin.get(id);
    if(!previous)continue;
    for(const resource of ["hp","vp","energy","diceTokens"]){
      const signed=resourceValue(player,resource)-resourceValue(previous,resource);
      if(!signed||loggedResource.has(`${id}:${resource}`))continue;
      const kind=resource==="hp"?(signed>0?"heal":"hit"):
        resource==="diceTokens"?"token":resource;
      emit(kind,null,[id],[delta(id,resource,signed)],"snapshot-verified");
    }
    if(previous.tokyo!==player.tokyo&&!records.some(e=>e.kind==="tokyo"&&
        e.targetIds.includes(id))){
      emit("tokyo",id,[id],[],player.tokyo?"enter:"+player.tokyo:"yield");
    }
    if(previous.alive!==false&&player.alive===false&&
        !records.some(e=>e.kind==="elimination"&&e.targetIds.includes(id))){
      emit("elimination",null,[id],[],"snapshot-verified");
    }
  }
  if(before.turn!==after.turn&&!records.some(e=>e.kind==="turn")){
    const id=after.players[after.activeIndex]?.id;
    if(id)emit("turn",id,[id],[],"turn-start");
  }
  if(before.phase!=="finished"&&after.phase==="finished"&&
      !records.some(e=>e.kind==="victory")){
    emit("victory",after.winnerId,[after.winnerId].filter(Boolean),[],
      after.endReason??"match-finished");
  }
  // Victory always follows any knockout or damage in the same transition.
  const all=[...records.filter(event=>event.kind!=="victory"),
             ...records.filter(event=>event.kind==="victory")];
  return Object.freeze(all);
}
