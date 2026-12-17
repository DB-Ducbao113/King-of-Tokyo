/** Static site + first-party seat-authenticated S6 room HTTP/SSE service.
 * No external npm dependencies. Use an HTTPS reverse proxy for public tests;
 * direct binding beyond loopback is forbidden unless explicitly configured.
 */
import http from "node:http";
import {createReadStream,statSync,realpathSync,existsSync,readFileSync} from "node:fs";
import {resolve,join,relative,extname,sep,isAbsolute} from "node:path";
import {fileURLToPath} from "node:url";
import {RoomService,RoomError} from "./room-service.mjs";
import {validateRemoteRoomOrigin,forwardRoomApi} from "./remote-room-proxy.mjs";
import {timingSafeEqual,createHash} from "node:crypto";

const MIME=Object.freeze({
  ".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",
  ".mjs":"text/javascript; charset=utf-8",".js":"text/javascript; charset=utf-8",
  ".json":"application/json; charset=utf-8",".png":"image/png",
  ".jpeg":"image/jpeg",".jpg":"image/jpeg",".webp":"image/webp",
  ".gif":"image/gif",".svg":"image/svg+xml",".ico":"image/x-icon",
  ".woff2":"font/woff2",".woff":"font/woff",".ttf":"font/ttf",
  ".pdf":"application/pdf",".glb":"model/gltf-binary",".gltf":"model/gltf+json",
  ".bin":"application/octet-stream",".wasm":"application/wasm",
  ".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav",
  ".mp4":"video/mp4",".webm":"video/webm",".avif":"image/avif",
});
const PRIVATE=new Set([".git",".github",".env","node_modules","server","scripts","test",
  "tests","evidence","security","__pycache__",".local-room-data","release",
  "release-staging","archive","docs","dist","build","private",".tooling",".venv",
  "package.json","package-lock.json","npm-shrinkwrap.json"]);
const LOOPBACK=new Set(["127.0.0.1","::1","localhost"]);
const ROOT=resolve(fileURLToPath(new URL("../",import.meta.url)));
const STATIC_METADATA=new Set(["PRIVATE_QA_MANIFEST.json",
  "QA_SLIM_VISUAL_PROFILE.json","DO_NOT_DISTRIBUTE.txt"]);
const strictPath=path=>path==="/"||path==="/index.html"||
  path==="/research/s7/cinematic/index.html";

const headers=(path="/")=>({
  "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer",
  "X-Frame-Options":"DENY","Cross-Origin-Resource-Policy":"same-origin",
  "Permissions-Policy":"camera=(), microphone=(), geolocation=()",
  "Cache-Control":"no-cache, no-store, must-revalidate",
  "Content-Security-Policy":"default-src 'self'; base-uri 'self'; object-src 'none'; " +
    "frame-ancestors 'none'; form-action 'self'; connect-src 'self'; "+
    (strictPath(path)?"script-src 'self'; ":"script-src 'self' 'unsafe-inline'; ")+
    "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; "+
    "media-src 'self' blob:; worker-src 'self' blob:",
});
const json=(res,status,data,extra={})=>{
  res.writeHead(status,{"Content-Type":"application/json; charset=utf-8",...extra});
  res.end(JSON.stringify(data));
};
const inside=(root,file)=>{
  const rel=relative(root,file);
  return rel===""||(!isAbsolute(rel)&&rel!==".."&&!rel.startsWith(".."+sep));
};
const privatePart=part=>part==="."||part===".."||part.startsWith(".")||PRIVATE.has(part.toLowerCase());
function publicFile(rawPath,root,roomDirectory){
  if(typeof rawPath!=="string"||rawPath.length>2048||rawPath.includes("\\")||rawPath.includes("\0"))return null;
  let pathname=rawPath.split("?")[0].split("#")[0];
  try{pathname=decodeURIComponent(pathname);}catch{return null;}
  const parts=pathname.split("/");
  if(parts.some(privatePart))return null;
  if(pathname==="/"||pathname.endsWith("/"))pathname+="index.html";
  if(!Object.hasOwn(MIME,extname(pathname).toLowerCase()))return null;
  const file=resolve(root,"."+pathname),rel=relative(root,file);
  if(rel.startsWith("..")||rel.includes(".."+sep))return null;
  try{
    if(!statSync(file).isFile())return null;
    const real=realpathSync(file),realRel=relative(root,real);
    if(!inside(root,real)||inside(roomDirectory,real)||realRel.split(sep).some(privatePart))return null;
    return {file:real,type:MIME[extname(file).toLowerCase()]};
  }catch{return null;}
}
function readJson(req,max=12_000){
  if(req.headers["content-type"]?.split(";")[0].trim()!=="application/json")
    throw new RoomError(415,"CONTENT_TYPE","application/json required");
  const declared=Number(req.headers["content-length"]||0);
  if(!Number.isSafeInteger(declared)||declared>max||declared<0)
    throw new RoomError(413,"PAYLOAD_TOO_LARGE","Request body too large");
  return new Promise((resolveBody,reject)=>{
    let size=0,chunks=[],rejected=false;
    req.on("data",part=>{
      if(rejected)return;
      size+=part.length;
      if(size>max){
        rejected=true;chunks=[];
        reject(new RoomError(413,"PAYLOAD_TOO_LARGE","Request body too large"));
      }
      else chunks.push(part);
    });
    req.on("end",()=>{
      if(rejected)return;
      try{
        const body=JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if(!body||typeof body!=="object"||Array.isArray(body))throw new TypeError();
        resolveBody(body);
      }catch{reject(new RoomError(400,"BAD_JSON","Invalid JSON object"));}
    });
    req.on("error",reject);
  });
}

export function createGameServer({root=ROOT,directory=join(root,".local-room-data"),
  host="127.0.0.1",port=0,behindTlsProxy=false,publicOrigin=null,
  trustedProxyPeers=["127.0.0.1","::1"],remoteRoomsOrigin=null,
  operatorToken=null,apiOnly=false,remoteProxyTimeouts=undefined}={}){
  if(!LOOPBACK.has(host)&&!behindTlsProxy)
    throw new Error("Non-loopback binding requires an explicitly configured HTTPS reverse proxy");
  if(behindTlsProxy){
    if(!publicOrigin||new URL(publicOrigin).protocol!=="https:"||
      new URL(publicOrigin).origin!==publicOrigin||
      new URL(publicOrigin).username||new URL(publicOrigin).password)
      throw new Error("Production reverse proxy requires exact KOT_PUBLIC_ORIGIN=https://hostname");
    if(!Array.isArray(trustedProxyPeers)||trustedProxyPeers.length<1||
       trustedProxyPeers.some(ip=>typeof ip!=="string"||ip.length>64))
      throw new Error("Explicit trusted proxy peer IPs required");
  }
  const trustedPeers=new Set(trustedProxyPeers);
  if(operatorToken!==null&&!/^[a-f0-9]{64}$/.test(operatorToken))
    throw new Error("KOT_OPERATOR_TOKEN requires a random 32-byte lowercase hex secret");
  const operatorHash=operatorToken?createHash("sha256").update(operatorToken).digest():null;
  const originHost=behindTlsProxy?new URL(publicOrigin).host:null;
  const realRoot=realpathSync(root);
  const slimVisualOnly=existsSync(join(realRoot,"QA_SLIM_VISUAL_PROFILE.json"));
  // A packaged private QA desktop only serves exactly the runtime files it
  // declared, not unlisted files accidentally introduced by a bad installer.
  // This is independent of the S6 canonical engine/card text rights gate.
  let slimStaticPaths=null;
  if(slimVisualOnly){
    const manifest=JSON.parse(readFileSync(join(realRoot,"PRIVATE_QA_MANIFEST.json"),"utf8"));
    if(manifest.visualProfile!=="geometric-qa-only"||
       manifest.rightsCleared!==false||manifest.SteamUploadAuthorized!==false||
       !Array.isArray(manifest.files))
      throw new Error("Invalid private QA static source manifest");
    slimStaticPaths=new Set(manifest.files.map(item=>"/"+item.path));
  }
  const rooms=new RoomService({directory});
  const roomDirectory=realpathSync(directory);
  let remoteRooms=validateRemoteRoomOrigin(remoteRoomsOrigin);
  let authorityGeneration=0;
  let closing=false,closePromise=null;
  const proxiedRequests=new Set();
  const rate=new Map();
  function limitRate(key,limit,now){
    const previous=rate.get(key);
    const current=previous&&now-previous.started<60_000?
      previous:{started:now,count:0};
    if(!rate.has(key)&&rate.size>=4096){
      // Clearing the whole map at capacity permits unlimited brute force.
      // Retain live counters and reject new keys under actual overload.
      for(const [entry,bucket] of rate)
        if(now-bucket.started>=60_000)rate.delete(entry);
      if(rate.size>=4096)
        throw new RoomError(503,"RATE_CAPACITY","Rate limiter is at capacity");
    }
    current.count++;rate.set(key,current);
    if(current.count>limit)
      throw new RoomError(429,"RATE_LIMIT","Too many requests");
  }
  const streams=new Set();
  const streamsBySeat=new Map();
  const sweep=setInterval(()=>rooms.cleanup(),60_000);
  sweep.unref();
  const server=http.createServer(async(req,res)=>{
    const requestGeneration=authorityGeneration;
    // Body parsing yields to other requests and desktop configuration changes.
    // Reject even A→B→A changes before committing or forwarding credentials.
    const forAuthority=body=>{
      if(closing)
        throw new RoomError(503,"SERVER_SHUTTING_DOWN",
          "Server is shutting down; retry after reconnecting");
      if(requestGeneration!==authorityGeneration)
        throw new RoomError(409,"AUTHORITY_CHANGED","Room authority changed; reconnect before retrying");
      return body;
    };
    const raw=req.url??"/";
    const started=Date.now();
    const requestId=String(started)+"-"+String(Math.floor(Math.random()*1_000_000));
    res.once("finish",()=>{
      if(res.statusCode<400)return;
      // Deliberately NEVER log the raw path (room code), query, request body,
      // client IP or Authorization header. Errors are auditable by requestId.
      process.stderr.write(JSON.stringify({event:"http_response",requestId,
        method:req.method,route:raw.startsWith("/api/")?"/api/*":"/static/*",
        status:res.statusCode,elapsedMs:Date.now()-started})+"\n");
    });
    let parsed;
    try{parsed=new URL(raw,"http://localhost");}catch{
      res.writeHead(400,headers());res.end();return;
    }
    if(closing){
      return json(res,503,{error:"SERVER_SHUTTING_DOWN",
        message:"Server is shutting down; retry after reconnecting"});
    }
    const path=parsed.pathname;
    for(const [k,v] of Object.entries(headers(path)))res.setHeader(k,v);
    res.setHeader("X-Request-Id",requestId);
    try{
      if(behindTlsProxy){
        const peer=(req.socket.remoteAddress??"").replace(/^::ffff:/,"");
        // Reject bypassing the HTTPS edge, untrusted forwarded headers and
        // DNS rebinding/Host spoofing even for static resources and SSE.
        if(!trustedPeers.has(peer)||req.headers["x-forwarded-proto"]!=="https"||
           req.headers.host!==originHost)
          throw new RoomError(421,"TLS_PROXY_REQUIRED","Request must arrive through the trusted HTTPS reverse proxy");
      }else{
        // A loopback socket alone is NOT a DNS-rebinding defense. A hostile
        // webpage may rebind its own hostname to 127.0.0.1, then send
        // Host/Origin set to the attacker's domain. Never derive the allowed
        // origin from a client-controlled Host without validating it first.
        const bind=server.address();
        const listeningPort=typeof bind==="object"?bind?.port:null;
        const hostHeader=req.headers.host;
        if(!Number.isInteger(listeningPort)||
           ![ `127.0.0.1:${listeningPort}`,
              `localhost:${listeningPort}`,
              `[::1]:${listeningPort}` ].includes(hostHeader))
          throw new RoomError(421,"LOCAL_HOST_REQUIRED",
            "Loopback game server accepts only its bound localhost origin");
      }
      if(path.startsWith("/api/")){
        // Never trust arbitrary X-Forwarded-For. The authenticated seat
        // bearer provides per-player fairness behind a shared HTTPS proxy;
        // anonymous claim/recovery routes remain IP-bounded.
        const ip=req.socket.remoteAddress??"unknown",now=Date.now();
        const roomPath=/^\/api\/rooms\/([A-HJ-NP-Z2-9]{8})\/([a-z-]+)$/.exec(path);
        const action=roomPath?.[2],rateBearer=req.headers.authorization;
        const authenticatedAction=((req.method==="POST"&&
          ["actions","rotate-token","issue-recovery","cancel"].includes(action))||
          (req.method==="GET"&&["state","events"].includes(action)))&&
          typeof rateBearer==="string"&&/^Bearer [a-f0-9]{64}$/.test(rateBearer);
        let authorized=false;
        let verifiedSeat=null;
        if(authenticatedAction){
          // An arbitrary 64-hex string is NOT an authenticated player.
          // Only bucket it by credential once local authority has validated
          // the exact seat/room; otherwise millions of fake tokens can fill
          // the 4096-key limiter and block all unrelated legitimate rooms.
          if(remoteRooms){
            // The local desktop HTTPS bridge cannot validate a remote
            // credential. Treat arbitrary bearer strings as untrusted and
            // consume ONE shared bridge bucket instead of 4096 distinct keys.
            // The real authoritative server verifies the seat upstream.
            limitRate("bridge-auth:"+ip,4800,now);
          }else{
            try{
              verifiedSeat=rooms.authorize(roomPath[1],rateBearer.slice(7));
              authorized=true;
            }catch{/* Invalid bearer receives ordinary room 401/403 below. */}
          }
          if(authorized){
            // Shared trusted TLS peers must not let unrelated anonymous
            // traffic exhaust a valid seat's global budget. Only an
            // independently verified local bearer enters this bounded
            // bucket (max 128 rooms × 6 seats), never a forged credential.
            // Read-only state polling MUST NOT consume the legal mutation
            // budget; a malicious peer can otherwise block a player's next
            // actual roll with 300 harmless reads. Stable room+seat identity
            // also prevents resetting quotas simply by bearer rotation.
            const seatKey=createHash("sha256")
              .update(roomPath[1]+":"+verifiedSeat.seat).digest("hex");
            limitRate("valid-seat-global:"+seatKey,6000,now);
            limitRate("valid-seat-"+(req.method==="POST"?"write":"read")+":"+seatKey,
              req.method==="POST"?300:1000,now);
          }else if(!remoteRooms)limitRate("invalid-seat:"+ip,120,now);
        }else if(action==="recover-seat"&&req.method==="POST"){
          // Thirty attempts per proxy peer wrongfully blocks the 31st
          // independently verified seat on the same LAN/HTTPS edge. Reserve
          // that budget for *invalid* proofs after validation below.
          if(remoteRooms)limitRate("bridge-recover:"+ip,1800,now);
        }else{
          limitRate(ip+":"+(req.method==="POST"?"claim":"read"),
            req.method==="POST"?300:2000,now);
        }
        // Limit anonymous and unverifiable traffic by true socket peer.
        // Do not trust X-Forwarded-For: this must not turn invalid bearer
        // floods or external health probes into seat-wide 429 responses.
        if(!authenticatedAction||!authorized)
          if(action!=="recover-seat")limitRate("global:"+ip,6000,now);
        const origin=req.headers.origin;
        if(origin){
          const expected=behindTlsProxy?publicOrigin:
            `${req.socket.encrypted?"https":"http"}://${req.headers.host}`;
          if(origin!==expected)
            throw new RoomError(403,"BAD_ORIGIN","Cross-origin action rejected");
        }
        if(path==="/api/operator/metrics"&&req.method==="GET"){
          if(!operatorHash)throw new RoomError(404,"NOT_CONFIGURED","Operator metrics disabled");
          const candidate=req.headers["x-operator-token"];
          if(typeof candidate!=="string"||!/^[a-f0-9]{64}$/.test(candidate)||
             !timingSafeEqual(operatorHash,createHash("sha256").update(candidate).digest()))
            throw new RoomError(403,"OPERATOR_FORBIDDEN","Valid operator credential required");
          // Deliberately no room IDs, seat names, token hashes, IPs or
          // individual session data in operational telemetry.
          return json(res,200,{status:"ok",protocol:"s6-room-v1",
            mode:remoteRooms?"remote-api-proxy":"local-authoritative",
            uptimeSeconds:Math.floor(process.uptime()),
            activeSseConnections:streams.size,
            inFlightRemoteRequests:proxiedRequests.size,
            localPersistenceHealthy:rooms.persistenceHealthy,
            localReadinessHealthy:rooms.readinessHealthy,
            roomCounters:rooms.metrics});
        }
        if(remoteRooms){
          if(parsed.search||parsed.hash)throw new RoomError(400,"BAD_QUERY","Room API does not accept query arguments");
          // The S8 HTTPS bridge previously piped an UNBOUNDED raw request
          // body straight to the remote authority. Check JSON syntax,
          // Content-Type and the same 12 KiB cap as local S6 routes BEFORE
          // forwarding any bytes or bearer-controlled mutations.
          const body=req.method==="POST"?JSON.stringify(forAuthority(await readJson(req))):null;
          return forwardRoomApi(req,res,remoteRooms,path,proxiedRequests,body,
            remoteProxyTimeouts);
        }
        if(path==="/api/health"&&req.method==="GET")
          return json(res,rooms.readinessHealthy?200:503,{
            status:rooms.readinessHealthy?"ok":"degraded",
            protocol:"s6-room-v1",
            ...(!rooms.readinessHealthy?{error:rooms.persistenceHealthy?
              "ROOM_RESTORE_REJECTED":"ROOM_PERSISTENCE_UNCERTAIN"}:{})});
        const parts=path.split("/").filter(Boolean);
        const bearer=req.headers.authorization;
        const token=typeof bearer==="string"&&bearer.startsWith("Bearer ")?bearer.slice(7):null;
        if(parts.length===2&&parts[1]==="rooms"&&req.method==="POST")
          return json(res,201,rooms.create(forAuthority(await readJson(req))));
        if(parts.length===4&&parts[1]==="rooms"){
          const code=parts[2],route=parts[3];
          if(route==="join"&&req.method==="POST")
            return json(res,201,rooms.join(code,forAuthority(await readJson(req))));
          if(route==="state"&&req.method==="GET")
            return json(res,200,rooms.state(code,token));
          if(route==="actions"&&req.method==="POST")
            return json(res,200,rooms.action(code,token,forAuthority(await readJson(req))));
          if(route==="rotate-token"&&req.method==="POST"){
            forAuthority(await readJson(req));
            return json(res,200,rooms.rotateToken(code,token));
          }
          if(route==="issue-recovery"&&req.method==="POST"){
            forAuthority(await readJson(req));
            return json(res,200,rooms.issueRecoveryKey(code,token));
          }
          if(route==="recover-seat"&&req.method==="POST"){
            const proof=forAuthority(await readJson(req));
            try{
              const verified=rooms.verifyRecoveryProof(code,proof);
              // Allocate per-seat limiter state only AFTER a valid 256-bit
              // proof. Fake recovery codes cannot fill 4096 rate keys.
              limitRate("recovery-seat:"+createHash("sha256")
                .update(code+":"+verified.seat).digest("hex"),30,Date.now());
            }catch(error){
              if(error instanceof RoomError&&error.code==="RATE_LIMIT")throw error;
              limitRate("recover-invalid:"+ip,30,Date.now());
              throw error;
            }
            return json(res,200,rooms.recoverSeat(code,proof));
          }
          if(route==="cancel"&&req.method==="POST"){
            forAuthority(await readJson(req));
            return json(res,200,rooms.cancelWaiting(code,token));
          }
          if(route==="events"&&req.method==="GET"){
            const initial=rooms.state(code,token); // Authentication before SSE headers.
            const seatKey=code+":"+createHash("sha256").update(token).digest("hex");
            // An authenticated-but-buggy client can open unlimited SSE
            // connections. Cap both the global stream count and one seat.
            if(streams.size>=128||(streamsBySeat.get(seatKey)??0)>=4)
              throw new RoomError(429,"SSE_LIMIT","Too many live room subscriptions");
            res.writeHead(200,{"Content-Type":"text/event-stream; charset=utf-8",
              "Cache-Control":"no-store","Connection":"keep-alive","X-Accel-Buffering":"no"});
            res.write(`data: ${JSON.stringify({type:"connected",revision:initial.revision})}\n\n`);
            const off=rooms.subscribe(code,token,event=>{
              if(res.destroyed||res.writableEnded)return;
              try{rooms.authorize(code,token);}catch{res.end();return;}
              if(!res.destroyed&&!res.write(`data: ${JSON.stringify(event)}\n\n`))
                res.end(); // Drop slow subscribers; polling/resume is safe.
              if(event.type==="expired"||event.type==="closed")res.end();
            });
            const beat=setInterval(()=>{
              if(res.destroyed||res.writableEnded)return;
              try{rooms.authorize(code,token);
                if(!res.write(": heartbeat\n\n"))res.end();}
              catch{res.end();}
            },12000);
            let closed=false;
            const done=()=>{
              if(closed)return;closed=true;
              clearInterval(beat);off();streams.delete(res);
              const count=streamsBySeat.get(seatKey)??0;
              if(count<=1)streamsBySeat.delete(seatKey);
              else streamsBySeat.set(seatKey,count-1);
            };
            streams.add(res);
            streamsBySeat.set(seatKey,(streamsBySeat.get(seatKey)??0)+1);
            req.on("close",done);res.on("close",done);return;
          }
        }
        throw new RoomError(404,"API_NOT_FOUND","Endpoint not found");
      }
      // A standalone remote S6 authority must never act as a public static
      // host for copyrighted game cards, 4K scans, images or HTML. The local
      // Electron shell owns the renderer; HTTPS remote only owns room API.
      // Reverse-proxy production mode enforces API-only even when a caller
      // accidentally passes apiOnly:false.
      if(apiOnly||behindTlsProxy){
        res.writeHead(404,{"Content-Type":"application/json; charset=utf-8",
          "Cache-Control":"no-store"});
        res.end(JSON.stringify({error:"STATIC_DISABLED"}));return;
      }
      if(slimVisualOnly&&(
        path.startsWith("/assets/card-scans/")||
        path.startsWith("/assets/rulebook-model/")||
        path.startsWith("/assets/dice/")||
        path.startsWith("/assets/standee-models/")||
        path.includes("/physical-assets/")||
        path.includes("/qa/tabletop-reference-"))){
        res.writeHead(403,{"Content-Type":"application/json; charset=utf-8",
          "Cache-Control":"no-store"});
        res.end(JSON.stringify({error:"VISUAL_ONLY_ASSET_BLOCKED"}));return;
      }
      if(slimStaticPaths){
        const staticPath=path.endsWith("/")?path+"index.html":path==="/"?"/index.html":path;
        if(STATIC_METADATA.has(staticPath.slice(1))||
          staticPath==="/game-content/private-s6/manifest.json"||
          !slimStaticPaths.has(staticPath)){
          res.writeHead(403,{"Content-Type":"application/json; charset=utf-8",
            "Cache-Control":"no-store"});
          res.end(JSON.stringify({error:"PACK_CONTENT_DENIED"}));return;
        }
      }
      if(!["GET","HEAD"].includes(req.method)){
        res.writeHead(405,{Allow:"GET, HEAD"});res.end();return;
      }
      const asset=publicFile(raw,realRoot,roomDirectory);
      if(!asset){res.writeHead(403);res.end("File not public");return;}
      const stat=statSync(asset.file);
      res.writeHead(200,{"Content-Type":asset.type,"Content-Length":stat.size});
      if(req.method==="HEAD")res.end();
      else createReadStream(asset.file).pipe(res);
    }catch(error){
      // Disconnects during a bounded shutdown are expected; never try to
      // write another response to a closed socket or log a noisy stack.
      if(res.destroyed||res.writableEnded)return;
      if(res.headersSent){if(!res.destroyed)res.end();return;}
      const known=error instanceof RoomError;
      const status=known?error.status:500;
      if(!known)process.stderr.write(JSON.stringify({
        event:"server_internal_error",requestId,
        // Never log stack/message: filesystem exceptions may contain a room
        // code, private path or parent user directory.
        error:"SERVER_ERROR",
        category:["EIO","ENOENT","EMFILE","ENOSPC","EROFS"].includes(error?.code)?
          "STORAGE_IO":"UNEXPECTED",
      })+"\n");
      json(res,status,{error:known?error.code:"SERVER_ERROR",
        message:known?error.message:"Server could not complete request"});
    }
  });
  server.requestTimeout=15_000;
  server.headersTimeout=10_000;
  return {server,rooms,
    getRemoteRoomsOrigin:()=>remoteRooms,
    setRemoteRoomsOrigin:value=>{
      if(closing)throw new RoomError(503,"SERVER_SHUTTING_DOWN",
        "Server is shutting down");
      const next=validateRemoteRoomOrigin(value);
      if(next===remoteRooms)return;
      authorityGeneration++;
      remoteRooms=next;
      // Session authority changed: no old SSE streams or delayed request
      // responses may remain bound to the new seat-token realm.
      for(const upstream of proxiedRequests)
        upstream.destroy(new Error('Room authority changed'));
      for(const stream of streams)stream.end();
    },
    start:()=>new Promise((ok,fail)=>{
    if(closing){fail(new RoomError(503,"SERVER_SHUTTING_DOWN","Server has closed"));return;}
    server.once("error",fail);
    server.listen(port,host,()=>{server.off("error",fail);ok(server.address());});
  }),close:()=>{
    if(closePromise)return closePromise;
    closing=true;
    clearInterval(sweep);
    for(const stream of streams)stream.end();
    for(const upstream of proxiedRequests)upstream.destroy();
    closePromise=new Promise((ok,fail)=>{
      if(!server.listening){ok();return;}
      // A client can leave a POST body unfinished forever. Drain normal
      // active requests and force-close stalled sockets after a bounded grace.
      const force=setTimeout(()=>server.closeAllConnections?.(),2000);
      server.close(error=>{
        clearTimeout(force);
        error?fail(error):ok();
      });
      server.closeIdleConnections?.();
    });
    return closePromise;
  }};
}

