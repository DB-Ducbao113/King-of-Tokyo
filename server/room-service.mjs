/** Private, server-authoritative S6 game rooms.
 * No client-supplied snapshots, dice, card draws, RNG or seat identifiers
 * are accepted as authority. Seat bearer and independent recovery secrets
 * are persisted as SHA-256 hashes, never as plaintext.
 */
import {createSession} from "../research/s7/session.mjs";
import {autoAssignStartingEvolution,autoResolveFirstPlayerContest,advanceRoutineChoices}
  from "../research/s7/cinematic/auto-setup.mjs";
import {randomBytes,randomInt,createHash,createHmac,timingSafeEqual} from "node:crypto";
import {mkdirSync,readdirSync,readFileSync,openSync,writeSync,fsyncSync,closeSync,renameSync,unlinkSync,existsSync,statSync} from "node:fs";
import {join} from "node:path";
import {EventEmitter} from "node:events";
import {
  sanitizePublicRenderingLog,initialPublicTimeline,advancePublicTimeline,
  verifyStoredTimeline,projectedPublicTimeline,
} from "./public-event-timeline.mjs";

const ROOM_RE=/^[A-HJ-NP-Z2-9]{8}$/;
const TOKEN_RE=/^[a-f0-9]{64}$/;
const recoveryDigest=key=>digest("seat-recovery-v1:"+key);
const MAX_ROOM_AGE=7*24*60*60*1000;
const WAITING_AGE=30*60*1000;
const FINISHED_AGE=24*60*60*1000;
const TURN_IDLE_WARNING=2*60*1000;
// Authenticated HTTP polling runs every 8s and SSE keepalives every 12s.
// A client with a flaky EventSource is still present while state polling
// succeeds. This is a UI presence signal only, not an ownership/turn lease.
const PRESENCE_GRACE=25_000;
const REQUEST_RE=/^[a-f0-9]{32}$/;
const allowedActions=new Set(["choose","rollForFirst","activateEvolution","roll","hold",
  "spendDiceTokens","resolveRoll","specialReroll","buy","sweep","endTurn"]);
const actionFields=Object.freeze({
  choose:["type","actorId","optionId","choiceVersion"],
  rollForFirst:["type","actorId"],
  activateEvolution:["type","actorId","cardId"],
  roll:["type","actorId"],
  hold:["type","actorId","index"],
  spendDiceTokens:["type","actorId","amount"],
  resolveRoll:["type","actorId"],
  specialReroll:["type","actorId","cardId","indices"],
  buy:["type","actorId","slot","expectedCardId","expectedTurn","expectedBoughtCount"],
  sweep:["type","actorId"],
  endTurn:["type","actorId","takeEnergy"],
});
const random=()=>randomInt(0,2**32)/(2**32);
const digest=token=>createHash("sha256").update(token).digest("hex");
const roomCode=()=>Array.from({length:8},()=>"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[randomInt(32)]).join("");
const parseName=name=>typeof name==="string"&&name.trim().length>0&&name.trim().length<=30?
  name.trim().replace(/[\u0000-\u001f\u007f]/g,""):null;
// Room codes are invite identifiers. Never write them, seat names or secret
// paths to recover/cleanup logs, including through filesystem exception text.
const recoveryLog=(event,error)=>process.stderr.write(
  JSON.stringify({event,reason:typeof error?.code==="string"&&
    /^[A-Z_]{2,32}$/.test(error.code)?error.code:"INVALID_OR_CORRUPT"})+"\n");

/** fs.writeSync is allowed to return a positive SHORT write. A single
 * successful syscall does NOT mean the whole signed room snapshot reached
 * disk. Loop on offset before fsync/rename; zero progress must hard-fail.
 * Persistence still fences on post-rename uncertainty separately.
 */
function writeFully(fd,bytes){
  const data=Buffer.isBuffer(bytes)?bytes:Buffer.from(bytes);
  for(let offset=0;offset<data.length;){
    const count=writeSync(fd,data,offset,data.length-offset);
    if(!Number.isSafeInteger(count)||count<=0||count>data.length-offset)
      throw new Error("Room persistence short-write made no progress");
    offset+=count;
  }
}

export class RoomError extends Error{
  constructor(status,code,message){super(message);this.name="RoomError";this.status=status;this.code=code;}
}
const err=(status,code,message)=>{throw new RoomError(status,code,message);};

/** Shape used only for rendering, NEVER as a valid reducer snapshot. */
export function projectForSeat(source,seatIndex,journal=null){
  const state=structuredClone(source);
  const viewer=state.players[seatIndex];
  if(!viewer)throw new TypeError("Unknown seat");
  const timeline=journal??initialPublicTimeline(source);
  verifyStoredTimeline(timeline.events,timeline.sequence,source);
  state.publicTimeline=projectedPublicTimeline(timeline.events,timeline.sequence);
  state.drawPile=Array(state.drawPile.length).fill(null);
  state.peek=Array(state.peek.length).fill(null);
  state.pendingPower=Array(state.pendingPower.length).fill(null);
  state.queue=[];
  state.effectHistory=[];
  state.eventStoredEnergy={};
  state.cardPool=[];
  // Other players' hand + future order are secret. Only exposed discard and
  // active cards are public. Each player knows their own Evolution hand.
  for(const player of state.players){
    player.evolution.draw=Array(player.evolution.draw.length).fill(null);
    if(player.seat!==seatIndex)
      player.evolution.hand=Array(player.evolution.hand.length).fill(null);
  }
  for(const id of Object.keys(state.evolutionOffers??{})){
    if(id!==viewer.id)state.evolutionOffers[id]=Array(state.evolutionOffers[id].length).fill(null);
  }
  // Never expose another seat's private choice options or its effect trace.
  if(state.pendingChoice){
    const choice=state.pendingChoice;
    state.pendingChoice=choice.actorId===viewer.id?
      {...choice,_trace:undefined}:
      {actorId:choice.actorId,prompt:"Waiting for player decision",options:[]};
  }
  // Event logs may contain private card IDs from draws. Only committed
  // public-resource action kinds are exposed; hidden zone changes are not.
  // Deprecated log consumers get only sanitized public facts. The durable,
  // ordered read model lives in publicTimeline, never in raw S6 event traces.
  state.log=state.log.map(e=>sanitizePublicRenderingLog(e,source,viewer.id)).filter(Boolean);
  return state;
}

export class RoomService {
  #directory;#rooms=new Map();#events=new EventEmitter();#clock;#secret;
  #persistenceUncertain=false;
  #restoreRejectedCount=0;
  constructor({directory,maxRooms=128,clock=Date.now}={}){
    if(!directory)throw new TypeError("Server room data directory is required");
    this.#directory=directory;this.maxRooms=maxRooms;this.#clock=clock;
    this.#events.setMaxListeners(0);
    mkdirSync(directory,{recursive:true,mode:0o700});
    // The key stays OUTSIDE static web paths and is never returned by the API.
    // Never silently generate a replacement if verified rooms already exist.
    const keyFile=join(directory,".room-integrity-key");
    const migrateLegacy=!existsSync(keyFile);
    if(migrateLegacy){
      const signedRooms=readdirSync(directory).filter(n=>ROOM_RE.test(n.slice(0,8))&&n.endsWith(".json"))
        .some(n=>{try{return JSON.parse(readFileSync(join(directory,n),"utf8")).schema===2;}catch{return false;}});
      if(signedRooms)throw new Error("Room integrity key missing: restore key from backup before startup");
      const fd=openSync(keyFile,"wx",0o600);
      try{writeFully(fd,randomBytes(32));fsyncSync(fd);}finally{closeSync(fd);}
      if(process.platform!=="win32"){
        const dirFd=openSync(directory,"r");
        try{fsyncSync(dirFd);}finally{closeSync(dirFd);}
      }
    }
    if(process.platform!=="win32"&&(statSync(keyFile).mode&0o077)!==0)
      throw new Error("Room integrity key permissions must be 0600");
    this.#secret=readFileSync(keyFile);
    if(this.#secret.length!==32)throw new Error("Room integrity key must contain exactly 32 bytes");
    this.#restore({migrateLegacy});
  }
  #file(code){if(!ROOM_RE.test(code))err(400,"BAD_ROOM","Invalid room code");return join(this.#directory,code+".json");}
  #sign(record){return createHmac("sha256",this.#secret).update(JSON.stringify(record)).digest("hex");}
  #expiry(room){
    const since=room.updatedAt;
    if(room.seats.some(seat=>!seat.tokenHash))return since+WAITING_AGE;
    return since+(room.session.snapshot.phase==="finished"?FINISHED_AGE:MAX_ROOM_AGE);
  }
  #ensureHealthy(){
    if(this.#persistenceUncertain)
      err(503,"ROOM_PERSISTENCE_UNCERTAIN",
        "Room durability is uncertain; restart the authoritative server and verify recovery");
  }
  #fenceAfterRename(){
    if(this.#persistenceUncertain)return;
    this.#persistenceUncertain=true;
    // Stop publishing snapshots from RAM after an uncertain disk commit.
    // Existing authenticated SSE clients must reconnect after recovery.
    for(const [code,room] of this.#rooms)
      this.#events.emit(code,{type:"closed",revision:room.revision});
    recoveryLog("room_persistence_durability_uncertain");
  }
  #save(room){
    this.#ensureHealthy();
    const saved={schema:2,code:room.code,revision:room.revision,createdAt:room.createdAt,
      updatedAt:room.updatedAt,playerCount:room.playerCount,healthCap:room.healthCap,
      twoPlayerTokyoEnergy:room.twoPlayerTokyoEnergy,seats:room.seats.map(
        ({tokenHash,recoveryHash,claimProofHash,claimPurpose,name})=>({
          tokenHash,recoveryHash:recoveryHash??null,
          claimProofHash:claimProofHash??null,
          claimPurpose:claimPurpose??null,name})),
      lastActionAt:room.lastActionAt??room.createdAt,
      receipts:(room.receipts??[]).slice(-64),
      publicTimeline:projectedPublicTimeline(room.publicEvents,room.publicSequence),
      snapshot:room.session.snapshot};
    const target=this.#file(room.code),tmp=target+`.tmp-${process.pid}-${randomBytes(6).toString("hex")}`;
    const bytes=Buffer.from(JSON.stringify({...saved,integrity:this.#sign(saved)}));
    if(bytes.length>3_000_000)throw new Error("Room snapshot exceeds persistence cap");
    let fd,renamed=false;
    try{
      fd=openSync(tmp,"wx",0o600);writeFully(fd,bytes);fsyncSync(fd);closeSync(fd);fd=null;
      renameSync(tmp,target);
      renamed=true;
      // Durability after power loss: file data and directory entry are synced.
      if(process.platform!=="win32"){
        const dirFd=openSync(this.#directory,"r");
        try{fsyncSync(dirFd);}finally{closeSync(dirFd);}
      }
    }catch(error){
      if(renamed){
        // Rename has already changed the visible on-disk revision. Rolling
        // back RAM would create split-brain and permit a second overwrite.
        this.#fenceAfterRename();
        err(503,"ROOM_PERSISTENCE_UNCERTAIN",
          "Commit durability uncertain; reconnect after server recovery");
      }
      throw error; // Before rename: the disk still contains the old revision.
    }finally{if(fd!==undefined&&fd!==null)closeSync(fd);try{unlinkSync(tmp);}catch{}}
  }
  #deleteFileDurably(code){
    this.#ensureHealthy();
    let removed=false;
    try{
      unlinkSync(this.#file(code));
      removed=true;
      if(process.platform!=="win32"){
        const fd=openSync(this.#directory,"r");
        try{fsyncSync(fd);}finally{closeSync(fd);}
      }
    }catch(error){
      // No on-disk room after unlink or ENOENT, but durability uncertain;
      // never serve an old in-memory snapshot or an SSE success afterward.
      if(removed||error.code==="ENOENT"){
        this.#fenceAfterRename();
        err(503,"ROOM_PERSISTENCE_UNCERTAIN",
          "Room removal durability uncertain; restart authority to recover");
      }
      throw error; // Unlink failed BEFORE touching disk: preserve room + SSE.
    }
  }
  #restore({migrateLegacy=false}={}){
    for(const name of readdirSync(this.#directory)){
      if(!ROOM_RE.test(name.replace(/\.json$/,""))||!name.endsWith(".json"))continue;
      try{
        const data=JSON.parse(readFileSync(join(this.#directory,name),"utf8"));
        if(![1,2].includes(data.schema)||data.code!==name.slice(0,8)||
           !Number.isSafeInteger(data.revision)||data.revision<1||
           !Number.isFinite(data.updatedAt)||!Number.isFinite(data.createdAt)||
           !Array.isArray(data.seats)||data.seats.length!==data.playerCount||
           data.seats.some(s=>(s.tokenHash!==null&&!TOKEN_RE.test(s.tokenHash))||
             (s.recoveryHash!==undefined&&s.recoveryHash!==null&&!TOKEN_RE.test(s.recoveryHash))||
             (s.claimProofHash!==undefined&&s.claimProofHash!==null&&!TOKEN_RE.test(s.claimProofHash))||
             (s.claimPurpose!==undefined&&s.claimPurpose!==null&&
               !["create","join"].includes(s.claimPurpose)))){
          this.#restoreRejectedCount++;
          recoveryLog("room_restore_rejected_structure");
          continue;
        }
        if(data.schema===2){
          const {integrity,...content}=data;
          const expected=Buffer.from(this.#sign(content),"hex");
          if(!TOKEN_RE.test(integrity??"")||
             !timingSafeEqual(Buffer.from(integrity,"hex"),expected)){
            recoveryLog("room_restore_rejected_signature");
            this.#restoreRejectedCount++;
            continue;
          }
        }else if(!migrateLegacy){
          recoveryLog("room_restore_rejected_unsigned");
          this.#restoreRejectedCount++;
          continue;
        }else recoveryLog("room_restore_legacy_migrated");
        const session=createSession({snapshot:data.snapshot,random}); // S6 validates.
        if(session.snapshot.players.length!==data.playerCount||
           session.snapshot.healthCap!==data.healthCap){
          this.#restoreRejectedCount++;
          recoveryLog("room_restore_rejected_mismatched_state");
          continue;
        }
        // S20-S24 signed rooms had no separate public event journal. A
        // verified older snapshot is upgraded in memory with sanitized,
        // last-300-row evidence, without trusting private log fields or
        // rewriting an untouched historical saved room on startup.
        const legacyTimeline=initialPublicTimeline(session.snapshot);
        const publicTimeline=data.publicTimeline===undefined?
          legacyTimeline:{
            events:data.publicTimeline?.events,
            sequence:data.publicTimeline?.lastSeq,
          };
        if(data.publicTimeline!==undefined&&data.publicTimeline?.schema!==1)
          throw new TypeError("Unsupported persisted public timeline schema");
        verifyStoredTimeline(publicTimeline.events,publicTimeline.sequence,session.snapshot);
        const room={...data,session,lastActionAt:data.lastActionAt??data.updatedAt,
          publicEvents:publicTimeline.events,publicSequence:publicTimeline.sequence,
          receipts:Array.isArray(data.receipts)?data.receipts.slice(-64):[],
          seats:data.seats.map(seat=>({...seat,connections:0,lastSeen:0}))};
        if(this.#clock()>this.#expiry(room)){
          // Only an authenticated, S6-valid expired room is safe to remove.
          // Without this, old snapshots skipped at boot would accumulate on
          // disk forever even though active-room cleanup already worked.
          try{unlinkSync(this.#file(data.code));}
          catch(error){
            recoveryLog("room_restore_expired_cleanup_failed",error);
          }
          continue;
        }
        this.#rooms.set(data.code,room);
        if(data.schema===1)this.#save(room);
      }catch(error){ // Corrupt room files must never execute or overwrite.
        this.#restoreRejectedCount++;
        recoveryLog("room_restore_rejected",error);
      }
    }
  }
  #get(code){
    this.#ensureHealthy();
    if(typeof code!=="string"||!ROOM_RE.test(code))err(400,"BAD_ROOM","Invalid room code");
    const room=this.#rooms.get(code);
    if(!room)err(404,"ROOM_NOT_FOUND","Room not found");
    if(this.#clock()>this.#expiry(room))
      err(410,"ROOM_EXPIRED","Room session has expired");
    return room;
  }
  #claim(room,seat,name,{recoveryKey=null,claimPurpose=null}={}){
    const token=recoveryKey?
      this.#claimToken(room.code,seat,recoveryKey):randomBytes(32).toString("hex");
    const backupKey=recoveryKey??randomBytes(32).toString("hex");
    const oldSeat=room.seats[seat],oldRevision=room.revision,oldUpdated=room.updatedAt;
    const oldActionAt=room.lastActionAt;
    room.seats[seat]={tokenHash:digest(token),recoveryHash:recoveryDigest(backupKey),
      claimProofHash:recoveryKey?recoveryDigest(recoveryKey):null,
      claimPurpose,
      name:parseName(name)||`Player ${seat+1}`,
      connections:0,lastSeen:this.#clock()};
    room.revision++; // Other seats must see the lobby join immediately.
    room.updatedAt=this.#clock();
    if(room.seats.every(s=>s.tokenHash))room.lastActionAt=room.updatedAt;
    try{this.#save(room);}catch(error){
      if(error instanceof RoomError&&error.code==="ROOM_PERSISTENCE_UNCERTAIN")throw error;
      room.seats[seat]=oldSeat;room.revision=oldRevision;room.updatedAt=oldUpdated;
      room.lastActionAt=oldActionAt;throw error;
    }
    this.#signal(room);
    return {code:room.code,seat,token,recoveryKey:backupKey,
      playerId:room.session.snapshot.players[seat].id,
      playerCount:room.playerCount,healthCap:room.healthCap};
  }
  #signal(room){this.#events.emit(room.code,{type:"changed",revision:room.revision,joined:room.seats.filter(s=>s.tokenHash).length});}
  /** A client-generated high-entropy backup proof can be retried after the
   * first HTTP 201 is lost. Never use room name/code alone for this lookup.
   */
  #lookupProof(recoveryKey){
    const hash=Buffer.from(recoveryDigest(recoveryKey),"hex");
    for(const room of this.#rooms.values()){
      for(let seat=0;seat<room.seats.length;seat++){
        const saved=room.seats[seat].claimProofHash;
        if(saved&&TOKEN_RE.test(saved)&&
          timingSafeEqual(Buffer.from(saved,"hex"),hash))
          return {room,seat};
      }
    }
    return null;
  }
  #claimToken(code,seat,recoveryKey){
    return createHmac("sha256",this.#secret)
      .update("claim-token-v1:"+code+":"+seat+":"+recoveryKey).digest("hex");
  }
  #replayClaim(room,seat,recoveryKey){
    if(room.seats[seat].recoveryHash!==recoveryDigest(recoveryKey))
      err(409,"CLAIM_PROOF_REVOKED","Original claim proof was rotated; use the current recovery code");
    const original=this.#claimToken(room.code,seat,recoveryKey);
    // A response lost after a committed claim must replay the SAME bearer,
    // not continually rotate it while concurrent retries cross in flight.
    if(room.seats[seat].tokenHash===digest(original))
      return {code:room.code,seat,token:original,recoveryKey,
        playerId:room.session.snapshot.players[seat].id,
        playerCount:room.playerCount,healthCap:room.healthCap};
    // If already rotated/recovered, the independent recovery proof is
    // still authoritative; old bearer must never be resurrected.
    return {...this.recoverSeat(room.code,{seat,recoveryKey}),recoveryKey};
  }
  create({playerCount=3,healthCap=10,twoPlayerTokyoEnergy=false,name,recoveryKey}={}){
    this.#ensureHealthy();
    if(!Number.isSafeInteger(playerCount)||playerCount<2||playerCount>6||![10,12].includes(healthCap)||
      typeof twoPlayerTokyoEnergy!=="boolean")
      err(400,"BAD_SETTINGS","Choose 2–6 players and 10 or 12 HP");
    if(recoveryKey!==undefined&&!TOKEN_RE.test(recoveryKey))
      err(400,"BAD_RECOVERY_PROOF","Client recovery proof must be 64 hexadecimal characters");
    this.cleanup();
    if(recoveryKey){
      const existing=this.#lookupProof(recoveryKey);
      if(existing){
        if(existing.seat!==0||existing.room.seats[0].claimPurpose!=="create"||
           existing.room.playerCount!==playerCount||existing.room.healthCap!==healthCap||
           existing.room.twoPlayerTokyoEnergy!==twoPlayerTokyoEnergy||
           existing.room.seats[0].name!==(parseName(name)||"Player 1"))
          err(409,"CLAIM_PROOF_REUSED","This proof belongs to another claim");
        return this.#replayClaim(existing.room,0,recoveryKey);
      }
    }
    if(this.#rooms.size>=this.maxRooms)err(503,"ROOM_CAPACITY","Too many rooms on this server");
    let code;
    do{code=roomCode();}while(this.#rooms.has(code));
    const now=this.#clock();
    const room={code,playerCount,healthCap,twoPlayerTokyoEnergy,revision:1,
      createdAt:now,updatedAt:now,lastActionAt:now,receipts:[],seats:Array.from({length:playerCount},()=>
        ({tokenHash:null,name:null,connections:0,lastSeen:0})),
      session:createSession({playerCount,healthCap,scenario:"standard",random,
        firstPlayerMode:"smash_contest",twoPlayerTokyoEnergy})};
    // EXACT same cinematic mode initialization as local S7, executed only
    // on the authority. Official 10 HP does not auto-select Evolutions.
    if(healthCap===12)autoAssignStartingEvolution(room.session);
    autoResolveFirstPlayerContest(room.session);
    advanceRoutineChoices(room.session,{autoDiceGroups:healthCap===12});
    const initialTimeline=initialPublicTimeline(room.session.snapshot);
    room.publicEvents=initialTimeline.events;
    room.publicSequence=initialTimeline.sequence;
    this.#rooms.set(code,room);
    try{return this.#claim(room,0,name,{recoveryKey,claimPurpose:recoveryKey?"create":null});}
    catch(error){
      if(!(error instanceof RoomError&&error.code==="ROOM_PERSISTENCE_UNCERTAIN"))
        this.#rooms.delete(code);
      throw error;
    }
  }
  join(code,{name,recoveryKey}={}){
    const room=this.#get(code);
    if(recoveryKey!==undefined&&!TOKEN_RE.test(recoveryKey))
      err(400,"BAD_RECOVERY_PROOF","Client recovery proof must be 64 hexadecimal characters");
    if(recoveryKey){
      const existing=this.#lookupProof(recoveryKey);
      if(existing){
        if(existing.room!==room||existing.room.seats[existing.seat].claimPurpose!=="join"||
          existing.room.seats[existing.seat].name!==
            (parseName(name)||"Player "+(existing.seat+1)))
          err(409,"CLAIM_PROOF_REUSED","This proof belongs to another claim");
        return this.#replayClaim(existing.room,existing.seat,recoveryKey);
      }
    }
    const seat=room.seats.findIndex(s=>!s.tokenHash);
    if(seat<0)err(409,"ROOM_FULL","Room has no unclaimed seats");
    return this.#claim(room,seat,name,{recoveryKey,claimPurpose:recoveryKey?"join":null});
  }
  authorize(code,token){
    const room=this.#get(code);
    if(typeof token!=="string"||!TOKEN_RE.test(token))
      err(401,"AUTH_REQUIRED","Valid seat token required");
    const hash=Buffer.from(digest(token),"hex");
    let index=-1;
    // Compare each existing hash in constant time (no token is logged).
    for(let i=0;i<room.seats.length;i++){
      const expected=room.seats[i].tokenHash;
      if(expected&&timingSafeEqual(Buffer.from(expected,"hex"),hash))index=i;
    }
    if(index<0)err(403,"SEAT_FORBIDDEN","This token does not control a seat in the room");
    room.seats[index].lastSeen=this.#clock();
    return {room,seat:index};
  }
  state(code,token){
    const {room,seat}=this.authorize(code,token);
    const joined=room.seats.filter(s=>s.tokenHash).length;
    const allClaimed=joined===room.playerCount;
    return {code,seat,revision:room.revision,status:allClaimed?
      (room.session.snapshot.phase==="finished"?"finished":"playing"):"waiting",
      joined,playerCount:room.playerCount,healthCap:room.healthCap,
      roomUpdatedAt:room.updatedAt,expiresAt:this.#expiry(room),
      activeSeatIdleMs:Math.max(0,this.#clock()-room.lastActionAt),
      activeSeatTimedOut:allClaimed&&room.session.snapshot.phase!=="finished"&&
        this.#clock()-room.lastActionAt>=TURN_IDLE_WARNING,
      players:room.seats.map((s,index)=>({
        seat:index,claimed:!!s.tokenHash,name:s.name,
        connected:s.connections>0||(s.lastSeen>0&&
          this.#clock()-s.lastSeen>=0&&this.#clock()-s.lastSeen<=PRESENCE_GRACE),
        lastSeen:s.lastSeen||null,
      })),
      snapshot:projectForSeat(room.session.snapshot,seat,{
        events:room.publicEvents,sequence:room.publicSequence,
      })};
  }
  action(code,token,{expectedRevision,action,requestId}={}){
    const {room,seat}=this.authorize(code,token);
    if(room.seats.some(s=>!s.tokenHash))err(409,"WAIT_FOR_PLAYERS","Wait for all seats to join");
    if(requestId!==undefined&&(!REQUEST_RE.test(requestId)))
      err(400,"BAD_REQUEST_ID","requestId must be 32 lowercase hexadecimal characters");
    const receiptHash=digest(JSON.stringify({expectedRevision,action}));
    const receipt=requestId&&room.receipts.find(entry=>entry.requestId===requestId&&entry.seat===seat);
    if(receipt){
      if(receipt.hash!==receiptHash)err(409,"REQUEST_ID_REUSED","Request id reused with a different payload");
      return {...this.state(code,token),deduplicated:true,committedRevision:receipt.revision};
    }
    if(!Number.isSafeInteger(expectedRevision)||expectedRevision!==room.revision)
      err(409,"STALE_REVISION","State changed; refresh the room before acting");
    if(!action||typeof action!=="object"||Array.isArray(action)||
       !allowedActions.has(action.type)||typeof action.actorId!=="string")
      err(400,"BAD_ACTION","Invalid S6 action payload");
    if(action.actorId.length>40||
       Object.keys(action).some(key=>!actionFields[action.type].includes(key)))
      err(400,"BAD_ACTION","Unknown action fields are not accepted");
    if(JSON.stringify(action).length>4096)err(413,"ACTION_TOO_LARGE","Action payload too large");
    const snapshot=room.session.snapshot;
    if(snapshot.players[seat].id!==action.actorId)
      err(403,"NOT_YOUR_SEAT","Action actor does not belong to this seat");
    if(snapshot.pendingChoice&&snapshot.pendingChoice.actorId!==action.actorId)
      err(403,"NOT_YOUR_CHOICE","This decision belongs to another player");
    if(snapshot.phase==="first_player"&&action.type==="rollForFirst"&&
       snapshot.firstPlayerContest.contenders[snapshot.firstPlayerContest.rolls.length]!==action.actorId)
      err(403,"NOT_YOUR_ROLL","Not your first-player roll");
    if(!snapshot.pendingChoice&&!new Set(["rollForFirst","activateEvolution"]).has(action.type)&&
       snapshot.players[snapshot.activeIndex].id!==action.actorId)
      err(403,"NOT_YOUR_TURN","Not your turn");
    let nextTimeline;
    try{
      // Never trust a client-side legal-action projection; the S6 runtime
      // checks actual ownership, phase, card effects, resource balances.
      room.session.dispatch(action);
      autoResolveFirstPlayerContest(room.session);
      advanceRoutineChoices(room.session,{autoDiceGroups:room.healthCap===12});
      nextTimeline=advancePublicTimeline({
        events:room.publicEvents,sequence:room.publicSequence,
      },snapshot,room.session.snapshot);
    }catch(error){
      room.session=createSession({snapshot,random});
      // A reducer error may mention unrevealed card or deck information.
      // Do not reflect private server internals into an untrusted client.
      err(422,"ILLEGAL_ACTION","Action rejected by the S6 rules engine");
    }
    const previousRevision=room.revision,previousUpdatedAt=room.updatedAt;
    const previousActionAt=room.lastActionAt,previousReceipts=room.receipts;
    const previousEvents=room.publicEvents,previousSeq=room.publicSequence;
    room.revision++;room.updatedAt=this.#clock();room.lastActionAt=room.updatedAt;
    room.publicEvents=nextTimeline.events;room.publicSequence=nextTimeline.sequence;
    if(requestId)room.receipts=[...room.receipts,{requestId,seat,hash:receiptHash,revision:room.revision}].slice(-64);
    try{this.#save(room);}catch(error){
      if(error instanceof RoomError&&error.code==="ROOM_PERSISTENCE_UNCERTAIN")throw error;
      // Never report a successful action that was not durably committed.
      room.session=createSession({snapshot,random});
      room.revision=previousRevision;room.updatedAt=previousUpdatedAt;
      room.lastActionAt=previousActionAt;room.receipts=previousReceipts;
      room.publicEvents=previousEvents;room.publicSequence=previousSeq;
      throw error;
    }
    this.#signal(room);
    return this.state(code,token);
  }
  subscribe(code,token,callback){
    const {room,seat}=this.authorize(code,token);
    room.seats[seat].connections++;
    this.#events.on(code,callback);
    this.#signal(room);
    let closed=false;
    return ()=>{
      if(closed)return;closed=true;
      this.#events.off(code,callback);
      room.seats[seat].connections=Math.max(0,room.seats[seat].connections-1);
      this.#signal(room);
    };
  }
  rotateToken(code,token){
    const {room,seat}=this.authorize(code,token);
    const nextToken=randomBytes(32).toString("hex");
    const previous=room.seats[seat].tokenHash,revision=room.revision,updatedAt=room.updatedAt;
    room.seats[seat].tokenHash=digest(nextToken);room.revision++;room.updatedAt=this.#clock();
    try{this.#save(room);}catch(error){
      if(error instanceof RoomError&&error.code==="ROOM_PERSISTENCE_UNCERTAIN")throw error;
      room.seats[seat].tokenHash=previous;room.revision=revision;room.updatedAt=updatedAt;
      throw error;
    }
    this.#signal(room); // SSE will close connections holding the old token.
    return {code,seat,token:nextToken,playerId:room.session.snapshot.players[seat].id,
      playerCount:room.playerCount,healthCap:room.healthCap};
  }
  /** Authenticated emergency-code setup or rotation, including S20 rooms.
   * Return the newly generated secret only once; invalidate the old code.
   */
  issueRecoveryKey(code,token){
    const {room,seat}=this.authorize(code,token);
    const recoveryKey=randomBytes(32).toString("hex");
    const previous=room.seats[seat].recoveryHash,revision=room.revision,
      updatedAt=room.updatedAt;
    room.seats[seat].recoveryHash=recoveryDigest(recoveryKey);
    room.revision++;room.updatedAt=this.#clock();
    try{this.#save(room);}catch(error){
      if(error instanceof RoomError&&error.code==="ROOM_PERSISTENCE_UNCERTAIN")throw error;
      room.seats[seat].recoveryHash=previous;
      room.revision=revision;room.updatedAt=updatedAt;throw error;
    }
    this.#signal(room);
    return {code,seat,recoveryKey};
  }
  /** A 256-bit independently issued code is required. Invitation code and
   * player name cannot claim an occupied seat. Emergency secret remains
   * stable across a bearer recovery, allowing safe retry after lost replies.
   * User must store it outside this browser's local storage.
   */
  verifyRecoveryProof(code,{seat,recoveryKey}={}){
    const room=this.#get(code);
    if(!Number.isSafeInteger(seat)||seat<0||seat>=room.playerCount||
       typeof recoveryKey!=="string"||!TOKEN_RE.test(recoveryKey))
      err(403,"RECOVERY_FORBIDDEN","Seat recovery proof invalid");
    const entry=room.seats[seat],expected=entry.recoveryHash;
    if(!expected||!TOKEN_RE.test(expected)||
       !timingSafeEqual(Buffer.from(expected,"hex"),
         Buffer.from(recoveryDigest(recoveryKey),"hex")))
      err(403,"RECOVERY_FORBIDDEN","Seat recovery proof invalid");
    return {room,seat};
  }
  recoverSeat(code,{seat,recoveryKey}={}){
    const {room}=this.verifyRecoveryProof(code,{seat,recoveryKey});
    const entry=room.seats[seat];
    const token=randomBytes(32).toString("hex");
    const previous=entry.tokenHash,revision=room.revision,
      updatedAt=room.updatedAt,lastSeen=entry.lastSeen;
    entry.tokenHash=digest(token);entry.lastSeen=this.#clock();
    room.revision++;room.updatedAt=this.#clock();
    try{this.#save(room);}catch(error){
      if(error instanceof RoomError&&error.code==="ROOM_PERSISTENCE_UNCERTAIN")throw error;
      entry.tokenHash=previous;entry.lastSeen=lastSeen;
      room.revision=revision;room.updatedAt=updatedAt;throw error;
    }
    this.#signal(room);
    return {code,seat,token,playerId:room.session.snapshot.players[seat].id,
      playerCount:room.playerCount,healthCap:room.healthCap};
  }
  cancelWaiting(code,token){
    const {room,seat}=this.authorize(code,token);
    if(seat!==0)err(403,"NOT_HOST","Only the creator may cancel a lobby");
    if(room.seats.every(s=>s.tokenHash))err(409,"GAME_STARTED","Cannot cancel an active match");
    // Persist the removal BEFORE signaling clients or removing from RAM.
    // A failed pre-unlink attempt must not send a false "closed" SSE.
    this.#deleteFileDurably(code);
    this.#events.emit(code,{type:"closed",revision:room.revision});
    this.#rooms.delete(code);
    return {closed:true,code};
  }
  cleanup(){
    if(this.#persistenceUncertain)return 0;
    let removed=0;
    for(const [code,room] of this.#rooms){
      if(this.#clock()<=this.#expiry(room))continue;
      try{this.#deleteFileDurably(code);}
      catch(error){
        recoveryLog("room_cleanup_failed",error);
        if(this.#persistenceUncertain)break;
        continue;
      }
      this.#events.emit(code,{type:"expired",revision:room.revision});
      this.#rooms.delete(code);
      removed++;
    }
    return removed;
  }
  get metrics(){return {roomCount:this.#rooms.size,activeRooms:[...this.#rooms.values()].filter(
    room=>room.seats.every(s=>s.tokenHash)&&room.session.snapshot.phase!=="finished").length,
    // Aggregate count only. Never reveal a corrupt room code, path, owner or
    // raw HMAC/snapshot data in the operator API or HTTP readiness probes.
    restoreRejectedRooms:this.#restoreRejectedCount};}
  get persistenceHealthy(){return !this.#persistenceUncertain;}
  get readinessHealthy(){return this.persistenceHealthy&&this.#restoreRejectedCount===0;}
}
