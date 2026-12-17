/** Narrow same-origin API bridge for an independently hosted HTTPS S6 server.
 *
 * The renderer, 3D textures and saved hotseat origin ALWAYS remain the
 * embedded localhost app. Only whitelisted S6 API traffic crosses the TLS
 * boundary. No generic URL-fetch/SSRF endpoint or untrusted remote HTML.
 */
import https from "node:https";

const ROOM=/^\/api\/rooms\/[A-HJ-NP-Z2-9]{8}\/(?:join|state|actions|events|rotate-token|issue-recovery|recover-seat|cancel)$/;
const routes=new Set(["GET /api/health","POST /api/rooms"]);

export function validateRemoteRoomOrigin(value){
  if(value==null||value==="")return null;
  if(typeof value!=="string"||value.length>280||
     /[\s\\]/.test(value))throw new TypeError("Remote room origin must be a single HTTPS origin");
  let parsed;
  try{parsed=new URL(value);}catch{throw new TypeError("Invalid remote room origin");}
  if(parsed.protocol!=="https:"||parsed.origin!==value||
     parsed.username||parsed.password||parsed.pathname!=="/"||
     parsed.search||parsed.hash)
    throw new TypeError("Remote rooms require an exact HTTPS origin without path or credentials");
  return parsed.origin;
}

export function allowedRemoteRoomRoute(path,method){
  if(routes.has(method+" "+path))return true;
  if(!ROOM.test(path))return false;
  const route=path.split("/").at(-1);
  return route==="state"||route==="events"?method==="GET":method==="POST";
}

export function forwardRoomApi(req,res,origin,path,active,body=null,
    {headerTimeoutMs=12_000,sseIdleTimeoutMs=30_000,jsonIdleTimeoutMs=12_000}={}){
  if(!allowedRemoteRoomRoute(path,req.method)){
    res.writeHead(404,{"Content-Type":"application/json"});
    res.end(JSON.stringify({error:"API_NOT_FOUND"}));return;
  }
  for(const value of [headerTimeoutMs,sseIdleTimeoutMs,jsonIdleTimeoutMs]){
    if(!Number.isSafeInteger(value)||value<1||value>120_000)
      throw new Error("Invalid upstream request timeout");
  }
  // API schemas never need cookies, arbitrary forwarded headers, credentials
  // in a query string, redirect following or a custom upstream CA bypass.
  const remote=new URL(path,origin);
  const headers={Accept:path.endsWith("/events")?"text/event-stream":"application/json",
    Origin:origin,Host:remote.host};
  if(req.method==="POST"){
    if(typeof body!=="string"||Buffer.byteLength(body)>12_000)
      throw new Error("HTTPS room proxy requires validated bounded JSON");
    headers["Content-Type"]="application/json";
    headers["Content-Length"]=Buffer.byteLength(body);
  }
  if(typeof req.headers.authorization==="string"&&
     /^Bearer [a-f0-9]{64}$/.test(req.headers.authorization))
    headers.Authorization=req.headers.authorization;
  let headerTimer,bodyTimer;
  const clearTimers=()=>{
    clearTimeout(headerTimer);clearTimeout(bodyTimer);
  };
  const armBodyTimer=ms=>{
    clearTimeout(bodyTimer);
    bodyTimer=setTimeout(()=>upstream.destroy(new Error("upstream idle timeout")),ms);
    bodyTimer.unref();
  };
  const upstream=https.request(remote,{method:req.method,headers,
    timeout:path.endsWith("/events")?0:jsonIdleTimeoutMs},response=>{
    clearTimeout(headerTimer);
    if(res.destroyed){upstream.destroy();return;}
    const kind=String(response.headers["content-type"]??"");
    const sse=path.endsWith("/events")&&kind.startsWith("text/event-stream");
    if(!sse&&!kind.startsWith("application/json")){
      // Ordinary HTTPS gateways can return HTML/empty 502 pages. The game
      // requires a typed API error, not a misleading JSON Content-Type.
      response.resume();
      res.writeHead(502,{"Content-Type":"application/json; charset=utf-8",
        "Cache-Control":"no-store"});
      res.end(JSON.stringify({error:"REMOTE_UNAVAILABLE",
        message:"Remote S6 gateway did not return valid JSON"}));
      return;
    }
    if(path==="/api/health"){
      // A TLS gateway returning HTTP 200 with an HTML-compatible JSON MIME
      // and a bogus or degraded body is NOT an authoritative S6 readiness
      // probe. Never claim a ready backend on this unvalidated response.
      // Bound the only buffered response to 4KiB and project only known
      // protocol/status fields to the desktop, never upstream diagnostics.
      armBodyTimer(jsonIdleTimeoutMs);
      let chunks=[],total=0,finished=false;
      const reject=(status,error)=>{
        if(finished)return;
        finished=true;
        clearTimers();
        if(!res.destroyed&&!res.headersSent){
          res.writeHead(status,{"Content-Type":"application/json; charset=utf-8",
            "Cache-Control":"no-store"});
          res.end(JSON.stringify({status:"degraded",error}));
        }
      };
      response.on("data",chunk=>{
        armBodyTimer(jsonIdleTimeoutMs);
        total+=chunk.length;
        if(total>4096){
          chunks=[];
          reject(502,"REMOTE_HEALTH_INVALID");
          upstream.destroy();
          return;
        }
        chunks.push(chunk);
      });
      response.on("end",()=>{
        if(finished)return;
        let body;
        try{body=JSON.parse(Buffer.concat(chunks).toString("utf8"));}
        catch{reject(502,"REMOTE_HEALTH_INVALID");return;}
        if(!body||typeof body!=="object"||Array.isArray(body)||
           body.protocol!=="s6-room-v1"||
           typeof body.status!=="string"){
          reject(502,"REMOTE_HEALTH_INVALID");return;
        }
        if(response.statusCode!==200||body.status!=="ok"){
          reject(503,"REMOTE_HEALTH_DEGRADED");return;
        }
        finished=true;clearTimers();
        if(res.destroyed||res.headersSent)return;
        res.writeHead(200,{"Content-Type":"application/json; charset=utf-8",
          "Cache-Control":"no-store"});
        res.end(JSON.stringify({status:"ok",protocol:"s6-room-v1"}));
      });
      response.on("error",()=>reject(502,"REMOTE_HEALTH_INVALID"));
      return;
    }
    const allowedType=sse?"text/event-stream; charset=utf-8":"application/json; charset=utf-8";
    res.writeHead(response.statusCode??502,{"Content-Type":allowedType,
      "Cache-Control":"no-store",...(sse?{"X-Accel-Buffering":"no"}:{})});
    armBodyTimer(sse?sseIdleTimeoutMs:jsonIdleTimeoutMs);
    let received=0;
    response.on("data",chunk=>{
      armBodyTimer(sse?sseIdleTimeoutMs:jsonIdleTimeoutMs);
      received+=chunk.length;
      // Stream the revision events. A single JSON response is bounded to
      // 4 MiB; never cache bearer/seat state in the desktop main process.
      if(received>4_000_000&&!sse){upstream.destroy();res.destroy();return;}
      if(!res.write(chunk))response.pause();
    });
    res.on("drain",()=>response.resume());
    response.on("end",()=>{clearTimers();res.end();});
    response.on("error",()=>{clearTimers();res.destroy();});
  });
  // Node's socket inactivity timeout does not bound the time until TLS
  // response headers, and an SSE stream may stop heartbeating indefinitely.
  headerTimer=setTimeout(()=>
    upstream.destroy(new Error("upstream response headers timeout")),headerTimeoutMs);
  headerTimer.unref();
  active.add(upstream);
  const clear=()=>{clearTimers();active.delete(upstream);};
  upstream.once("close",clear);
  req.once("aborted",()=>upstream.destroy());
  res.once("close",()=>upstream.destroy());
  upstream.once("timeout",()=>upstream.destroy(new Error("upstream timeout")));
  upstream.on("error",()=>{
    if(res.destroyed)return;
    if(res.headersSent){res.end();return;}
    res.writeHead(502,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
    res.end(JSON.stringify({error:"REMOTE_UNAVAILABLE",
      message:"Secure multiplayer room service is currently unavailable"}));
  });
  if(req.method==="POST")upstream.end(body);
  else upstream.end();
}
