import {createGameServer} from "./http-server.mjs";
import {lockRoomDirectory} from "./process-lock.mjs";
import {resolve} from "node:path";
import {homedir} from "node:os";

const port=Number(process.env.KOT_PORT??4179);
const host=process.env.KOT_HOST??"127.0.0.1";
if(!Number.isSafeInteger(port)||port<0||port>65535)
  throw new Error("KOT_PORT must be between 0 and 65535");
const directory=resolve(process.env.KOT_DATA_DIR??resolve(homedir(),".kot-godzilla-local-rooms"));
const behindTlsProxy=process.env.KOT_BEHIND_TLS_PROXY==="1";
const apiOnly=behindTlsProxy||process.env.KOT_API_ONLY==="1";
const releaseLock=lockRoomDirectory(directory);
let app,listening;
try{
  app=createGameServer({host,port,directory,
    behindTlsProxy,
    apiOnly,
    publicOrigin:process.env.KOT_PUBLIC_ORIGIN??null,
    operatorToken:process.env.KOT_OPERATOR_TOKEN??null,
    trustedProxyPeers:(process.env.KOT_TRUSTED_PROXY_PEERS??"127.0.0.1,::1").split(",").map(s=>s.trim()),
  });
  listening=await app.start();
}catch(error){releaseLock();throw error;}
process.stdout.write(`S6 rooms (${apiOnly?"API-only":"private dev static+API"}): http://${host}:${listening.port}/ · persistence in private configured directory\n`);
process.stdout.write("Server-authenticated seats only; never expose directly to public internet without HTTPS reverse proxy.\n");
let shutdownStarted=false;
for(const signal of ["SIGINT","SIGTERM"])process.on(signal,()=>{
  if(shutdownStarted)return;
  shutdownStarted=true;
  // The persistent snapshots were synchronously committed per S6 action;
  // close SSE/HTTP first, then release the single-writer room-data lock.
  // A second termination signal cannot race another server.close().
  const deadline=setTimeout(()=>{
    process.stderr.write(JSON.stringify({event:"server_shutdown_deadline"})+"\n");
    process.exitCode=1;
    releaseLock();process.exit();
  },5000);
  app.close().then(()=>{
    clearTimeout(deadline);releaseLock();process.exit(0);
  }).catch(error=>{
    clearTimeout(deadline);
    process.stderr.write(JSON.stringify({event:"server_shutdown_failed",
      reason:typeof error?.code==="string"?error.code:"CLOSE_ERROR"})+"\n");
    releaseLock();process.exit(1);
  });
});
process.once("exit",releaseLock);
