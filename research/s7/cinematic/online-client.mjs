/** S6 room transport: no reducer or authoritative RNG runs in the browser.
 * Seat tokens never appear in URLs, invites, logs or shared screen labels.
 * SSE carries revision signals only; authenticated GET retrieves each seat's
 * own privacy-filtered view. A bounded poll covers proxy/SSE failures.
 */
const ROOM_RE=/^[A-HJ-NP-Z2-9]{8}$/;
const tokenKey=code=>"kot-godzilla:online:seat:"+code;
const pendingRecoveryKey=code=>"kot-godzilla:online:pending-recovery:"+code;
const pendingClaimKey="kot-godzilla:online:pending-claim";
const latestKey="kot-godzilla:online:latest";
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const api=code=>`/api/rooms/${encodeURIComponent(code)}`;
const newRequestId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>
  byte.toString(16).padStart(2,"0")).join("");
const newClaimProof=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>
  byte.toString(16).padStart(2,"0")).join("");
export function roomCode(value){
  const code=String(value??"").trim().toUpperCase().replace(/[^A-Z0-9]/g,"");
  if(!ROOM_RE.test(code))throw new TypeError("Mã phòng gồm 8 ký tự A–Z, 2–9 (không I/O/1/0)");
  return code;
}
export function getSeatToken(code,storage=globalThis.localStorage){
  return storage?.getItem(tokenKey(roomCode(code)))??null;
}
export function getLastRoom(storage=globalThis.localStorage){
  try{return roomCode(storage?.getItem(latestKey));}catch{return null;}
}
export function rememberSeat(result,storage=globalThis.localStorage){
  if(!result||typeof result.token!=="string"||result.token.length!==64)
    throw new TypeError("Server did not return an authenticated seat");
  const code=roomCode(result.code);
  storage.setItem(tokenKey(code),result.token);
  storage.setItem(latestKey,code);
  return result;
}
/** A backup secret must be displayed explicitly and copied OUTSIDE the game.
 * Keep it only within this tab until the user copies or discards it, never
 * in localStorage/room invite or the URL.
 */
export function rememberRecoveryForDisplay(result,storage=globalThis.sessionStorage){
  if(result?.recoveryKey&&/^[a-f0-9]{64}$/.test(result.recoveryKey))
    storage?.setItem(pendingRecoveryKey(roomCode(result.code)),result.recoveryKey);
}
export function pendingRecoveryForDisplay(code,storage=globalThis.sessionStorage){
  const key=storage?.getItem(pendingRecoveryKey(roomCode(code)));
  return key&&/^[a-f0-9]{64}$/.test(key)?key:null;
}
export function clearPendingRecovery(code,storage=globalThis.sessionStorage){
  storage?.removeItem(pendingRecoveryKey(roomCode(code)));
}
export function clearSeat(code,storage=globalThis.localStorage){
  const normalized=roomCode(code);
  storage?.removeItem(tokenKey(normalized));
  if(storage?.getItem(latestKey)===normalized)storage.removeItem(latestKey);
}
async function jsonResponse(response){
  let data;
  try{data=await response.json();}catch{throw new Error("Máy chủ trả phản hồi không hợp lệ");}
  if(!response.ok){
    const error=new Error(data?.message??"Lỗi giao tiếp máy chủ");
    error.code=data?.error??"NETWORK_ERROR";error.status=response.status;
    throw error;
  }
  return data;
}
async function sendJson(url,body,{token=null,signal}={}){
  const headers={"Content-Type":"application/json"};
  if(token)headers.Authorization="Bearer "+token;
  const response=await fetch(url,{method:"POST",headers,
    body:JSON.stringify(body),signal,cache:"no-store"});
  return jsonResponse(response);
}
function recordClaim(url,body,storage){
  const serialized=JSON.stringify({url,body});
  let old=null;
  try{old=JSON.parse(storage?.getItem(pendingClaimKey)??"null");}catch{}
  if(old?.serialized===serialized&&/^[a-f0-9]{64}$/.test(old.proof))
    return old.proof;
  const proof=newClaimProof();
  storage?.setItem(pendingClaimKey,JSON.stringify({serialized,proof}));
  return proof;
}
async function sendClaim(url,body,storage){
  // Generated BEFORE the first HTTP request so a connection drop after a
  // committed claim can retry with the same independent 256-bit proof.
  const proof=recordClaim(url,body,storage);
  const payload={...body,recoveryKey:proof};
  let result;
  try{result=await sendJson(url,payload);}
  catch(error){
    if(error.status)throw error;
    await sleep(250);
    result=await sendJson(url,payload);
  }
  const seat=rememberSeat(result,storage);
  storage?.removeItem(pendingClaimKey);
  return seat;
}
export async function createOnlineRoom(options,storage=globalThis.localStorage){
  return sendClaim("/api/rooms",options,storage);
}
export async function joinOnlineRoom(code,{name=""}={},storage=globalThis.localStorage){
  return sendClaim(api(roomCode(code))+"/join",{name},storage);
}
export function hasInterruptedClaim(storage=globalThis.localStorage){
  try{
    const pending=JSON.parse(storage?.getItem(pendingClaimKey)??"null");
    return typeof pending?.serialized==="string"&&/^[a-f0-9]{64}$/.test(pending.proof);
  }catch{return false;}
}
export async function resumeInterruptedClaim(storage=globalThis.localStorage){
  if(!hasInterruptedClaim(storage))throw new TypeError("Không có đăng ký phòng bị gián đoạn");
  const {serialized}=JSON.parse(storage.getItem(pendingClaimKey));
  const {url,body}=JSON.parse(serialized);
  if(url!=="/api/rooms"&&!/^\/api\/rooms\/[A-HJ-NP-Z2-9]{8}\/join$/.test(url))
    throw new TypeError("Đăng ký bị gián đoạn không hợp lệ");
  return sendClaim(url,body,storage);
}
export async function recoverOnlineSeat(code,{seat,recoveryKey}={},
    storage=globalThis.localStorage){
  const normalized=roomCode(code);
  if(!Number.isSafeInteger(seat)||seat<0||seat>5||
     typeof recoveryKey!=="string"||!/^[a-f0-9]{64}$/.test(recoveryKey))
    throw new TypeError("Mã khôi phục và số ghế không hợp lệ");
  const restored=await sendJson(api(normalized)+"/recover-seat",{seat,recoveryKey});
  return rememberSeat(restored,storage);
}
export class OnlineClient{
  #code;#token;#closed=false;#controller=null;#poll=null;#stream=null;
  #refreshing=null;#inFlight=false;#revision=0;#info=null;#reachable=false;
  #rotating=false;
  #transport="connecting";
  onUpdate=null;onStatus=null;
  constructor(code,token){
    this.#code=roomCode(code);
    if(typeof token!=="string"||!/^[a-f0-9]{64}$/.test(token))
      throw new TypeError("Không có token ghế hợp lệ cho phòng này");
    this.#token=token;
  }
  get code(){return this.#code;}
  get room(){return this.#info;}
  get snapshot(){return this.#info?.snapshot??null;}
  get revision(){return this.#revision;}
  get seat(){return this.#info?.seat??null;}
  get playerId(){return this.#info?.snapshot?.players?.[this.seat]?.id??null;}
  get connected(){return !this.#closed&&this.#reachable&&this.#info!==null;}
  // This is a UI-only health signal. HTTP polling remains authoritative
  // when a reverse proxy rejects SSE; it never grants seat/turn rights.
  get transport(){return this.#transport;}
  canAct(action){
    if(this.#closed||!this.#reachable||this.#inFlight||this.#rotating||
       this.#info?.status!=="playing")return false;
    const s=this.snapshot;
    if(!s||!action||action.actorId!==this.playerId)return false;
    if(s.pendingChoice)return s.pendingChoice.actorId===action.actorId&&action.type==="choose";
    if(s.phase==="first_player")
      return action.type==="rollForFirst"&&s.firstPlayerContest?.contenders?.[
        s.firstPlayerContest?.rolls?.length]===action.actorId;
    if(action.type==="activateEvolution")return ["roll","buy"].includes(s.phase);
    return s.players[s.activeIndex].id===action.actorId;
  }
  async refresh({silent=false}={}){
    if(this.#closed)return this.#info;
    if(this.#refreshing)return this.#refreshing;
    this.#refreshing=(async()=>{
      const response=await fetch(api(this.#code)+"/state",{
        headers:{Authorization:"Bearer "+this.#token},cache:"no-store"});
      const next=await jsonResponse(response);
      if(this.#closed)return this.#info;
      const wasReachable=this.#reachable;
      const oldRevision=this.#revision;
      this.#reachable=true;
      const before=this.snapshot;
      const changed=this.#revision!==next.revision;
      this.#info=next;this.#revision=next.revision;
      this.onStatus?.(next.status,next);
      // Replay/restored revisions update gameplay and history but are not
      // new one-shot 3D FX/audio. Only a continuous single-revision live
      // commit can animate. Otherwise the client catches up silently.
      if(changed||!silent)this.onUpdate?.(next,before,null,{
        liveCommit:Boolean(wasReachable&&before&&
          next.revision===oldRevision+1),
        transport:"refresh",
      });
      return next;
    })().catch(error=>{
      this.#reachable=false;
      if([401,403,404,410].includes(error.status)){
        if(!this.#rotating){
          this.onStatus?.(error.status===410||error.status===404?"expired":"revoked",this.#info);
          this.close();
        }
      }else this.onStatus?.("offline",this.#info);
      throw error;
    }).finally(()=>{this.#refreshing=null;});
    return this.#refreshing;
  }
  async send(action){
    if(!this.canAct(action))throw new Error("Chưa đến lượt ghế này hoặc máy chủ đang xử lý");
    this.#inFlight=true;
    try{
      const previous=this.snapshot;
      const payload={expectedRevision:this.#revision,action,requestId:newRequestId()};
      let next;
      try{next=await sendJson(api(this.#code)+"/actions",payload,{token:this.#token});}
      catch(error){
        // A lost HTTP response does NOT mean the S6 action failed. Retry
        // only a transport error with the SAME server-deduplicated requestId.
        if(error.status||this.#closed)throw error;
        await sleep(250);
        next=await sendJson(api(this.#code)+"/actions",payload,{token:this.#token});
      }
      if(this.#closed)return null;
      // SSE/poll can observe the committed authority revision BEFORE the
      // original POST response arrives. Do not dispatch the same revision
      // again: previously this replayed card audio, Cat Eyes die motion and
      // victory cues even though journal sequence/FX meshes deduplicated.
      if(next.revision>this.#revision){
        this.#info=next;this.#revision=next.revision;
        this.onStatus?.(next.status,next);
        this.onUpdate?.(next,previous,action,{
          liveCommit:next.revision>payload.expectedRevision&&
            !next.deduplicated,
          transport:"action",
        });
      }
      return next;
    }catch(error){
      try{await this.refresh();}catch{}
      throw error;
    }finally{this.#inFlight=false;}
  }
  async rotateToken(storage=globalThis.localStorage){
    if(this.#closed||this.#inFlight||this.#rotating)
      throw new Error("Phiên không sẵn sàng");
    this.#rotating=true;
    const previous=this.#token;
    try{
      const result=await sendJson(api(this.#code)+"/rotate-token",{}, {token:previous});
      if(this.#closed)return;
      rememberSeat(result,storage);
      this.#token=result.token;
      // Terminate the pre-rotation SSE request. Its delayed 403 must not
      // close the client after the new credential was committed.
      this.#controller?.abort();
      // A pre-rotation GET /state may also still be in flight. Await its
      // settlement (which may be 403) before reading with the NEW bearer;
      // otherwise refresh() reuses the stale promise and rejects even though
      // the server already committed the new token.
      if(this.#refreshing){
        try{await this.#refreshing;}catch{}
      }
      await this.refresh();
      return result;
    }finally{this.#rotating=false;}
  }
  async issueRecoveryKey(){
    if(this.#closed||this.#inFlight||this.#rotating)
      throw new Error("Phiên không sẵn sàng");
    const result=await sendJson(api(this.#code)+"/issue-recovery",{},
      {token:this.#token});
    return result;
  }
  async cancelWaitingRoom(storage=globalThis.localStorage){
    if(this.#closed||this.seat!==0||this.room?.status!=="waiting")
      throw new Error("Chỉ chủ phòng được hủy khi chưa đủ ghế");
    const result=await sendJson(api(this.#code)+"/cancel",{}, {token:this.#token});
    clearSeat(this.#code,storage);
    this.close();
    return result;
  }
  async start(){
    await this.refresh();
    this.#stream=this.#listen();
    this.#poll=setInterval(()=>this.refresh({silent:true}).catch(()=>{}),8000);
    return this;
  }
  async #listen(){
    let backoff=700;
    while(!this.#closed){
      this.#controller=new AbortController();
      const streamToken=this.#token;
      try{
        const response=await fetch(api(this.#code)+"/events",{
          headers:{Authorization:"Bearer "+streamToken},
          signal:this.#controller.signal,cache:"no-store"});
        if(!response.ok){
          if([401,403,404,410].includes(response.status)){
            // Token rotation can race with an in-flight pre-rotation
            // EventSource response. Only the ACTIVE credential may revoke
            // the seat; retry the new token without dropping the room.
            if(this.#rotating||streamToken!==this.#token){
              await sleep(200);continue;
            }
            this.onStatus?.(response.status>=404?"expired":"revoked",this.#info);
            this.close();break;
          }
          throw new Error("SSE connection refused: "+response.status);
        }
        this.#transport="sse";
        this.onStatus?.(this.#info?.status??"connecting",this.#info);
        backoff=700;
        const reader=response.body.getReader();
        const decoder=new TextDecoder();let buffer="";
        while(!this.#closed){
          const {value,done}=await reader.read();
          if(done)break;
          buffer+=decoder.decode(value,{stream:true});
          if(buffer.length>30_000)buffer="";
          while(buffer.includes("\n\n")){
            const index=buffer.indexOf("\n\n"),block=buffer.slice(0,index);
            buffer=buffer.slice(index+2);
            for(const line of block.split("\n")){
              if(!line.startsWith("data: "))continue;
              try{
                const update=JSON.parse(line.slice(6));
                if(update.type==="connected"||update.revision>this.#revision)
                  await this.refresh();
                else if(update.type==="changed")this.onStatus?.(this.#info?.status,this.#info);
              }catch{ /* Unknown event cannot mutate state. */ }
            }
          }
        }
      }catch(error){if(this.#closed)break;}
      if(this.#closed)break;
      // A broken SSE stream does not imply the room API is offline.
      // Enterprise proxies can buffer/deny EventSource while authenticated
      // GET /state (8-second polling) and POST /actions work normally.
      // Only an actual failed state fetch may mark the seat unreachable.
      try{
        await this.refresh({silent:true});
        if(this.#closed)break;
        this.#transport="polling";
        this.onStatus?.(this.#info?.status??"connecting",this.#info);
      }
      catch{ /* refresh reports offline/revoked without leaking bearer */ }
      await sleep(backoff);
      backoff=Math.min(10000,backoff*2);
    }
  }
  close(){
    this.#closed=true;
    this.#controller?.abort();
    if(this.#poll)clearInterval(this.#poll);
  }
}
export async function connectOnlineRoom(code,{storage=globalThis.localStorage}={}){
  const normalized=roomCode(code);
  const token=getSeatToken(normalized,storage);
  if(!token)throw new Error("Không có quyền ghế trong phòng này. Trở về menu để tham gia.");
  const client=new OnlineClient(normalized,token);
  await client.start();return client;
}
