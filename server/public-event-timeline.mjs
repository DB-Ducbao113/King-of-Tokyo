/** Public, committed-event projection for an authenticated S6 room seat.
 *
 * Neither the raw engine log nor any arbitrary nested payload is copied into
 * this journal. Every field is explicitly re-created from a public fact.
 * It is a bounded, HMAC-persisted read model, not gameplay authority.
 */
export const PUBLIC_TIMELINE_LIMIT=240;
const KINDS=new Set([
  "turn_started","afterDamage","damage_packet","enter_tokyo","yield",
  "purchase_paid","activate_evolution","gain","loss","payment",
  "finished","elimination","combat_gravity_flux_decision",
  // These are public execution facts needed by the 3D FX/audio presenter,
  // not raw private card/choice/roll-state traces.
  "card_effect","evolution_chosen","combat_shield",
  "combat_rugged_armor","combat_teleporter_prevent","cat_eyes_reroll",
]);
const RESOURCES=new Set(["hp","vp","energy","diceTokens","dice_token"]);
const ID=/^[a-z][a-z0-9_-]{0,79}$/;
const publicId=x=>typeof x==="string"&&ID.test(x)?x:null;
const publicInt=(x,max=100000)=>Number.isSafeInteger(x)&&x>=0&&x<=max?x:null;
const field=(out,key,value)=>{if(value!==null)out[key]=value;};
const validCard=x=>typeof x==="string"&&/^(energy-|evo-)[a-z0-9_-]{1,96}$/.test(x)?x:null;
const isFaceUp=(cardId,state)=>Boolean(cardId&&(
  (state?.players??[]).some(p=>
    p.keeps?.includes(cardId)||p.evolution?.active?.includes(cardId)||
    p.evolution?.discard?.includes(cardId))||
  state?.discardPile?.includes(cardId)||
  (state?.market??[]).some(e=>e===cardId||e?.id===cardId)));
const REACTION_WINDOWS=new Set([
  "purchase","reveal","finalRoll","startTurn","endTurn","enterTokyo",
  "yield","afterDamage","beforeDamage","afterAttack","beforeAttack",
  "elimination","heal","roll","afterRoll","startRound","endRound",
  "afterSpend","afterGain","smash","afterSmash","attack","counter",
]);

export function sanitizePublicEvent(event,sourceState,{signedJournal=false}={}){
  if(!event||typeof event!=="object"||Array.isArray(event)||!KINDS.has(event.kind))
    return null;
  const turn=publicInt(event.turn,1000000);
  if(turn===null)return null;
  const out={kind:event.kind,turn};
  const players=new Set((sourceState?.players??[]).map(p=>p.id));
  const playerField=key=>{
    const id=publicId(event[key]);
    if(id&&players.has(id))out[key]=id;
  };
  for(const key of ["playerId","actorId","targetId","winnerId"])
    playerField(key);
  switch(event.kind){
    case "turn_started":
    case "yield":
      if(!out.playerId)return null;
      break;
    case "enter_tokyo":
      if(!out.playerId||!["city","bay"].includes(event.spot))return null;
      out.spot=event.spot;
      break;
    case "afterDamage":
      if(!out.targetId||publicInt(event.amount,10000)===null)return null;
      out.amount=event.amount;
      // Card IDs from hidden reactive zones are NOT public just because
      // a server-side effect generated a packet.
      out.source=event.source==="smash"?"smash":"card";
      break;
    case "damage_packet":{
      if(!Array.isArray(event.targets)||event.targets.length>6||
         publicInt(event.amount,10000)===null)return null;
      const targets=event.targets.map(publicId);
      if(targets.some(x=>!x||!players.has(x)))return null;
      out.targets=targets;out.amount=event.amount;
      out.source=event.source==="smash"?"smash":"card";
      break;
    }
    case "gain":
    case "loss":
    case "payment":
      if(!out.playerId||!RESOURCES.has(event.resource)||
         publicInt(event.amount,10000)===null)return null;
      out.resource=event.resource;out.amount=event.amount;
      // Never include event.source, private draws, option IDs or jobs.
      break;
    case "purchase_paid":
    case "activate_evolution":{
      if(!out.playerId)return null;
      const cardId=validCard(event.cardId);
      if(!cardId||event.kind==="purchase_paid"&&!cardId.startsWith("energy-")||
         event.kind==="activate_evolution"&&!cardId.startsWith("evo-"))
        return null;
      out.cardId=cardId; // Revealed, executed purchase / activation only.
      if(event.kind==="purchase_paid"){
        const cost=publicInt(event.cost,50);
        if(cost===null)return null;
        out.cost=cost;
      }
      break;
    }
    case "combat_gravity_flux_decision":
      if(event.cardId!=="evo-ghidorah-gravity-flux"||
         !["block","allow"].includes(event.decision)||
         !["before_hit","after_hit"].includes(event.timing)||
         !out.playerId||!out.targetId)return null;
      out.cardId="evo-ghidorah-gravity-flux";
      out.decision=event.decision;out.timing=event.timing;
      field(out,"defenderHP",publicInt(event.defenderHP,30));
      field(out,"attackerHP",publicInt(event.attackerHP,30));
      break;
    case "card_effect":{
      if(!out.ownerId){
        const owner=publicId(event.ownerId);
        if(!owner||!players.has(owner))return null;
        out.ownerId=owner;
      }
      // An unrevealed Evolution from a hidden hand must NEVER become a
      // public card ID just because its internal hook was executed.
      // All seats can see a generic committed card trigger; a face-up
      // Keep, active Evolution or public discard may name that card.
      const card=validCard(event.cardId);
      // A signed, already-authorized public receipt stays public even if its
      // card later leaves play. Re-checking *current* active/Keep zones at
      // restart would silently reject a legitimate historical HMAC journal.
      if(card&&(signedJournal||isFaceUp(card,sourceState)))out.cardId=card;
      if(typeof event.window!=="string"||event.window.length>48||
         !/^[a-z][A-Za-z0-9]*$/.test(event.window))return null;
      // Window is control flow, NOT a safe arbitrary string from a hook.
      // Unknown windows are projected as a generic card trigger.
      out.window=REACTION_WINDOWS.has(event.window)?event.window:"other";
      break;
    }
    case "evolution_chosen":
      if(!out.playerId||typeof event.setup!=="boolean")return null;
      // Drawing a private card is visible as a generic draw, never its ID.
      // The authenticated owner gets their own ID through the seat-scoped
      // rendering adapter below. It is excluded from the shared HMAC journal.
      out.setup=event.setup;
      break;
    case "combat_shield":
    case "combat_rugged_armor":
      if(!out.playerId)return null;
      break;
    case "combat_teleporter_prevent":
      if(!out.playerId||publicInt(event.amount,30)===null)return null;
      out.amount=event.amount;
      break;
    case "cat_eyes_reroll":{
      const owner=publicId(event.ownerId);
      if(!owner||!players.has(owner)||!out.playerId||
         !Number.isSafeInteger(event.index)||event.index<0||
         event.index>=sourceState?.dice?.length||
         owner!=="hedorah"||out.playerId===owner)
        return null;
      out.ownerId=owner;out.index=event.index;
      break;
    }
    case "elimination":
      if(!out.targetId)return null;
      break;
    case "finished":
      if(event.winnerId!==null&&event.winnerId!==undefined&&!out.winnerId)
        return null;
      break;
  }
  return out;
}

/** Backwards-compatible short, non-durable rendering log for dice/contest.
 * Never carry arbitrary engine trace fields through a projected snapshot.
 * Only the event types above are kept in the persistent match history.
 */
export function sanitizePublicRenderingLog(event,sourceState,viewerId=null){
  const committed=sanitizePublicEvent(event,sourceState);
  if(committed){
    if(event.kind==="evolution_chosen"&&committed.playerId===viewerId){
      const card=validCard(event.cardId);
      const owner=sourceState.players.find(p=>p.id===viewerId);
      // A private Evolution is disclosed ONLY to its authenticated owner
      // and only when the chosen card is demonstrably in their own zone.
      if(card&&(
        owner?.evolution?.hand?.includes(card)||
        owner?.evolution?.active?.includes(card)||
        owner?.evolution?.discard?.includes(card)))
        return {...committed,cardId:card};
    }
    return committed;
  }
  if(!event||typeof event!=="object"||Array.isArray(event))return null;
  const turn=publicInt(event.turn,1000000);
  if(turn===null)return null;
  const result={kind:event.kind,turn};
  const ids=new Set((sourceState?.players??[]).map(p=>p.id));
  const owner=publicId(event.playerId);
  if(!owner||!ids.has(owner))return null;
  result.playerId=owner;
  if(["roll","special_reroll"].includes(event.kind)){
    const faces=event.faces;
    if(!Array.isArray(faces)||faces.length>8||
       faces.some(x=>!["1","2","3","energy","claw","heart"].includes(x)))
      return null;
    result.faces=[...faces];
    if(event.kind==="special_reroll"){
      if(!Array.isArray(event.indices)||event.indices.length>8||
         event.indices.some(n=>!Number.isInteger(n)||n<0||n>7))
        return null;
      result.indices=[...event.indices];
    }
    return result;
  }
  if(event.kind==="first_player_roll"||event.kind==="first_player_winner"){
    const round=publicInt(event.round,1000);
    if(round===null)return null;
    result.round=round;
    const smashes=publicInt(event.smashes,8);
    if(smashes!==null)result.smashes=smashes;
    return result;
  }
  if(event.kind==="start_turn"||event.kind==="end_turn"||
     event.kind==="buy"||event.kind==="smash"||
     event.kind==="victory"||event.kind==="game_finished")
    return result;
  return null;
}

function commonLogSuffix(before,after){
  if(!Array.isArray(before)||!Array.isArray(after))throw new TypeError("S6 log required");
  if(!before.length)return after;
  for(let overlap=Math.min(before.length,after.length);overlap>0;overlap--){
    let matched=true;
    for(let i=0;i<overlap;i++){
      if(JSON.stringify(before[before.length-overlap+i])!==JSON.stringify(after[i])){
        matched=false;break;
      }
    }
    if(matched)return after.slice(overlap);
  }
  // Never invent a newly committed history if snapshots have no overlap.
  // Under normal S6 actions (bounded to 4,000 runtime steps), this is
  // exceptional and must be investigated instead of falsely replaying data.
  throw new Error("Committed S6 history lost its continuity");
}

export function appendPublicTimeline(previous,sourceState,newRawEvents,{sequence=0}={}){
  if(!Array.isArray(previous)||!Array.isArray(newRawEvents)||
     !Number.isSafeInteger(sequence)||sequence<0)throw new TypeError("Invalid journal state");
  const rows=previous.slice(),max=PUBLIC_TIMELINE_LIMIT;
  for(const raw of newRawEvents){
    const event=sanitizePublicEvent(raw,sourceState);
    if(!event)continue;
    sequence++;
    rows.push({seq:sequence,...event});
    if(rows.length>max)rows.shift();
  }
  return {sequence,events:rows};
}
export function initialPublicTimeline(sourceState){
  return appendPublicTimeline([],sourceState,sourceState?.log??[]);
}
export function advancePublicTimeline({events=[],sequence=0},before,after){
  return appendPublicTimeline(events,after,
    commonLogSuffix(before?.log??[],after?.log??[]),{sequence});
}
export function verifyStoredTimeline(rows,sequence,sourceState){
  if(!Array.isArray(rows)||rows.length>PUBLIC_TIMELINE_LIMIT||
     !Number.isSafeInteger(sequence)||sequence<0)
    throw new TypeError("Persisted public event journal format invalid");
  let last=sequence-rows.length;
  if(last<0)throw new TypeError("Public journal sequence gap");
  for(const item of rows){
    if(!Number.isSafeInteger(item.seq)||item.seq!==last+1)
      throw new TypeError("Public journal sequence must be contiguous");
    const safe=sanitizePublicEvent(item,sourceState,{signedJournal:true});
    if(!safe||JSON.stringify({seq:item.seq,...safe})!==JSON.stringify(item))
      throw new TypeError("Persisted public journal contains a private/unsafe field");
    last=item.seq;
  }
  if(last!==sequence)throw new TypeError("Public journal tail differs from counter");
  return true;
}
export function projectedPublicTimeline(rows,sequence){
  return {schema:1,lastSeq:sequence,events:rows.map(r=>({...r}))};
}
