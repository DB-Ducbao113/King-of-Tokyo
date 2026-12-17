/**
 * Read-only game feedback, derived from authoritative committed engine logs.
 * The board game has Victory Points (VP), NOT experience levels (XP).
 * No result is inferred from intended damage or uncommitted roll outcomes.
 */
const prettyName=(s,id)=>s.players.find(p=>p.id===id)?.name??id??"Monster";
import {cardView} from "../session.mjs";
const entry=(kind,title,detail,turn)=>({kind,title,detail,turn});

/** Exact suffix/prefix overlap survives the engine's 300-entry log rollover. */
export function appendedLogs(before,after){
  const previous=before?.log??[],current=after?.log??[];
  if(!before)return [];
  let overlap=Math.min(previous.length,current.length);
  for(;overlap>0;overlap--){
    let matches=true;
    for(let i=0;i<overlap;i++){
      if(JSON.stringify(previous[previous.length-overlap+i])!==JSON.stringify(current[i])){
        matches=false;break;
      }
    }
    if(matches)break;
  }
  // Unrelated histories (e.g. a reset/session swap) cannot prove a commit.
  // A real rollover retains a matching suffix/prefix and is handled above.
  if(previous.length&&current.length&&overlap===0)return [];
  return current.slice(overlap);
}

export function describeCommittedEvents(before,after){
  if(!after?.players)return [];
  if(!before){
    const p=after.players[after.activeIndex];
    const contest=after.firstPlayerContest;
    const reason=contest?.winnerId===p.id?
      "Thắng thi Smash · "+contest.history.length+" vòng · ":"Bắt đầu ván · ";
    return [entry("turn","Đến lượt "+p.name,reason+after.healthCap+" HP",after.turn)];
  }
  const changes=appendedLogs(before,after);
  const result=[];
  const damagePackets=[];
  for(const e of changes){
    const first=result.length;
    const subject=prettyName(after,e.playerId??e.targetId??e.actorId);
    switch(e.kind){
      case "turn_started":
        result.push(entry("turn","Đến lượt "+prettyName(after,e.playerId),
          "Lượt "+e.turn,e.turn));break;
      case "damage_packet":
        // The authoritative intent records the card source and targets.
        // Wait for committed afterDamage before telling the user HP changed.
        if(Array.isArray(e.targets))damagePackets.push(e);
        break;
      case "afterDamage":{
        const packet=[...damagePackets].reverse().find(packet=>
          packet.targets.includes(e.targetId)&&
          (!e.actorId||!packet.actorId||packet.actorId===e.actorId));
        // Terminal afterDamage records may use the generic "card" marker.
        // The preceding committed damage packet preserves the real card ID.
        const source=e.source==="card"&&packet?.source&&packet.source!=="card"
          ?packet.source:e.source??packet?.source;
        const card=source?cardView(source):null;
        const explanation=card?"Thẻ "+card.name+" gây sát thương":
          source==="smash"&&e.actorId!==e.targetId?
            "Bị "+prettyName(after,e.actorId)+" tấn công":"Nhận sát thương";
        if(e.amount>0)result.push({
          ...entry("hit",subject+" −"+e.amount+" HP",explanation,e.turn),
          ...(packet?{packetId:damagePackets.indexOf(packet)}:{}),
        });
        break;
      }
      case "gain":
        if(e.amount<=0)break;
        if(e.resource==="hp")result.push(entry("heal",subject+" +"+e.amount+" HP","Hồi máu",e.turn));
        else if(e.resource==="vp")result.push(entry("vp",subject+" +"+e.amount+" VP",
          "Điểm chiến thắng",e.turn));
        else if(e.resource==="energy"&&e.amount>0)
          result.push(entry("energy",subject+" +"+e.amount+" Energy","Nhận năng lượng",e.turn));
        else if(["diceTokens","dice_token"].includes(e.resource))
          result.push(entry("token",subject+" +"+e.amount+" Dice Token","Nhận token",e.turn));
        break;
      case "loss":
        if(e.amount>0&&e.resource==="energy")
          result.push(entry("energy",subject+" −"+e.amount+" Energy","Mất năng lượng",e.turn));
        if(e.amount>0&&e.resource==="vp")
          result.push(entry("vp",subject+" −"+e.amount+" VP","Mất điểm chiến thắng",e.turn));
        break;
      case "payment":
        if(e.amount>0&&e.resource==="energy")
          result.push(entry("energy",subject+" −"+e.amount+" Energy","Đã chi năng lượng",e.turn));
        break;
      case "purchase_paid":
        if(e.cardId)
          result.push(entry("card",subject+" mua "+(cardView(e.cardId)?.name??e.cardId),
            "Thẻ mới · "+(e.cost??0)+" Energy",e.turn));
        break;
      case "activate_evolution":
        if(e.cardId)
          result.push(entry("card",subject+" kích hoạt "+(cardView(e.cardId)?.name??e.cardId),
            "Evolution",e.turn));
        break;
      case "card_effect":
        if(e.ownerId){
          // The authority may intentionally hide a card ID from other
          // seats. Explain the public trigger without revealing the source.
          const name=e.cardId?cardView(e.cardId)?.name:null;
          result.push(entry("card",prettyName(after,e.ownerId)+
            (name?" kích hoạt "+name:" có hiệu ứng thẻ"),
            "Hiệu ứng đã thực thi · "+(e.window==="other"?"lượt chơi":e.window),
            e.turn));
        }
        break;
      case "evolution_chosen":
        if(!e.setup&&e.playerId){
          const name=e.cardId?cardView(e.cardId)?.name:null;
          result.push(entry("card",subject+" nhận Evolution"+(name?" "+name:""),
            "Đã chọn Evolution · thông tin bài kín của từng ghế",e.turn));
        }
        break;
      case "combat_shield":
      case "combat_rugged_armor":
      case "combat_teleporter_prevent":
        if(e.playerId){
          const name=e.kind==="combat_shield"?"lá chắn":
            e.kind==="combat_rugged_armor"?"Rugged Armor":"Quantum Teleporter";
          result.push(entry("defense",subject+" phòng thủ bằng "+name,
            e.kind==="combat_teleporter_prevent"?
              "Đã ngăn "+e.amount+" sát thương bằng Energy dự trữ":
              "Phòng thủ đã thực thi",e.turn));
        }
        break;
      case "cat_eyes_reroll":
        if(e.playerId&&Number.isSafeInteger(e.index))
          result.push(entry("card",prettyName(after,e.ownerId)+
            " dùng Cat Eyes",prettyName(after,e.playerId)+
            " quay lại xúc xắc số "+(e.index+1),e.turn));
        break;
      case "combat_gravity_flux_decision":{
        if(e.cardId!=="evo-ghidorah-gravity-flux"||
          !["block","allow"].includes(e.decision)||
          !["before_hit","after_hit"].includes(e.timing))break;
        const owner=prettyName(after,e.playerId);
        const target=prettyName(after,e.targetId);
        const window=e.timing==="before_hit"?"trước sát thương":"sau sát thương";
        const title=e.decision==="block"?
          owner+" ngăn "+target+" rời Tokyo":
          owner+" cho phép "+target+" rời Tokyo";
        result.push(entry("defense",title,
          "Gravity Flux · "+window+" · "+
          String(e.defenderHP)+" HP đối diện "+String(e.attackerHP)+" HP",
          e.turn));
        break;
      }
      case "enter_tokyo":
        result.push(entry("tokyo",subject+" vào Tokyo",
          e.spot==="bay"?"Tokyo Bay":"Tokyo City",e.turn));break;
      case "yield":
        result.push(entry("tokyo",subject+" rời Tokyo","Nhường Tokyo",e.turn));break;
      case "elimination":
        result.push(entry("elimination",prettyName(after,e.targetId)+" bị loại",
          "0 HP",e.turn));break;
      case "finished":
        result.push(entry("victory",e.winnerId?
          prettyName(after,e.winnerId)+" chiến thắng":"Trận hòa",
          "Ván đã kết thúc",e.turn));break;
      default:break;
    }
    // A source-authenticated room assigns one monotonically increasing
    // number per publicly committed raw event; the renderer carries it into
    // the history row to avoid restoring a previous action twice.
    if(Number.isSafeInteger(e.seq)&&e.seq>0)
      for(let index=first;index<result.length;index++)result[index].sequence=e.seq;
  }
  // The engine may log a terminal checkpoint instead of queued individual
  // afterDamage events. Compare committed HP to avoid a silent lethal blow.
  for(const p of after.players){
    const old=before.players.find(x=>x.id===p.id);
    if(!old||p.hp>=old.hp)continue;
    if(result.some(r=>r.kind==="hit"&&r.title.startsWith(p.name+" −")))continue;
    result.push(entry("hit",p.name+" −"+(old.hp-p.hp)+" HP",
      p.alive?"Nhận sát thương":"Đã bị hạ",after.turn));
  }
  if(after.turn!==before.turn&&!result.some(r=>r.kind==="turn")){
    const p=after.players[after.activeIndex];
    result.push(entry("turn","Đến lượt "+p.name,"Lượt "+after.turn,after.turn));
  }
  if(after.phase==="finished"&&before.phase!=="finished"&&!result.some(r=>r.kind==="victory")){
    result.push(entry("victory",after.winnerId?
      prettyName(after,after.winnerId)+" chiến thắng":"Trận hòa",
      "Ván đã kết thúc",after.turn));
  }
  // Terminal state is the final announcement, even when the engine omitted
  // individual lethal-damage log entries and the HP fallback ran afterward.
  const terminal=result.filter(e=>e.kind==="victory");
  return [...result.filter(e=>e.kind!=="victory"),...terminal];
}

/** Recover the visible match history from the current authoritative
 * session log after a desktop restart, browser reload or online reconnect.
 * Only committed log rows are converted. Never reconstruct historical HP
 * changes by subtracting the current counters, and never replay an old
 * event as a fresh damage/VP animation.
 *
 * The engine bounds its retained log to 300 rows: this is a truthful
 * truncated match history, not an invented full audit trail.
 */
export function describeLoggedHistory(snapshot,{limit=60}={}){
  if(!snapshot||!Array.isArray(snapshot.log)||!Array.isArray(snapshot.players)||
     !Number.isSafeInteger(limit)||limit<1||limit>300)
    return [];
  if(snapshot.publicTimeline?.schema===1){
    const {lastSeq,events}=snapshot.publicTimeline;
    if(!Number.isSafeInteger(lastSeq)||lastSeq<0||!Array.isArray(events)||
       events.length>240)return [];
    let previous=lastSeq-events.length;
    for(const e of events){
      if(!Number.isSafeInteger(e.seq)||e.seq!==previous+1)return [];
      previous=e.seq;
    }
    // Decode the entire retained bounded window FIRST so preceding damage
    // packet attribution is available, then select only strictly newer seqs.
    return describeCommittedEvents({...snapshot,log:[]},
      {...snapshot,log:events}).slice(-limit);
  }
  // A zero-length presentation cursor over the SAME authoritative
  // snapshot lets the existing committed-event decoder read actual log
  // packets without pretending a second S6 game state existed.
  const decoded=describeCommittedEvents({...snapshot,log:[]},snapshot);
  return decoded.slice(-limit);
}

/** Authoritative per-seat read model wins over legacy raw snapshot.log.
 * afterSeq is the last processed committed event, not the room revision.
 * A replayed action or repeated SSE refresh cannot append a duplicate.
 */
export function describeNewPublicEvents(snapshot,{afterSeq=0,limit=60}={}){
  if(!Number.isSafeInteger(afterSeq)||afterSeq<0||
     !snapshot?.publicTimeline||snapshot.publicTimeline.schema!==1)return [];
  return describeLoggedHistory(snapshot,{limit:240})
    .filter(e=>Number.isSafeInteger(e.sequence)&&e.sequence>afterSeq)
    .slice(-limit);
}

/** The transient HUD may display only two lines, but must not silently omit
 * other committed targets of a single multi-Monster damage packet. Preserve
 * all per-player history entries; only condense the visible message.
 */
export function selectVisibleFeedback(events,max=2){
  const weight={victory:100,hit:95,defense:90,vp:85,elimination:80,heal:70,
    tokyo:60,energy:40,token:35,card:30,turn:20};
  const groups=new Map();
  for(let i=0;i<events.length;i++){
    const event=events[i];
    if(event.kind!=="hit"||!Number.isInteger(event.packetId))continue;
    const match=/^(.+) −(\d+) HP$/.exec(event.title);
    if(!match)continue;
    // Distinct damage packets can be committed during the same turn with
    // the same source, target and amount. Never merge separate reactions.
    const key=JSON.stringify([event.packetId,event.turn,event.detail,match[2]]);
    const group=groups.get(key)??[];
    group.push({event,index:i,name:match[1],amount:Number(match[2])});
    groups.set(key,group);
  }
  const replacements=new Map(),suppressed=new Set();
  for(const group of groups.values()){
    if(group.length<3||new Set(group.map(e=>e.name)).size!==group.length)continue;
    const last=group.at(-1);
    for(const item of group)suppressed.add(item.index);
    // Signed damage is sourced from afterDamage; no pre-defense promise.
    replacements.set(last.index,{
      kind:"hit",grouped:true,turn:last.event.turn,
      title:`${group.length} MONSTER −${last.amount} HP`,
      detail:group.map(e=>e.name).join(" · "),
    });
  }
  const candidates=events.flatMap((event,index)=>[
    ...(replacements.has(index)?[{event:replacements.get(index),index}]:[]),
    ...(!suppressed.has(index)?[{event,index}]:[]),
  ]);
  return candidates.sort((a,b)=>(weight[b.event.kind]??0)-(weight[a.event.kind]??0)
    ||b.index-a.index).slice(0,max).sort((a,b)=>a.index-b.index).map(item=>item.event);
}
