/** One authoritative writer per persistent directory for the standalone server.
 * Not a multi-node coordinator. Use a transactional DB instead of shared JSON
 * if multiple servers or clusters are ever deployed.
 */
import {mkdirSync,openSync,writeSync,fsyncSync,closeSync,readFileSync,unlinkSync} from "node:fs";
import {join} from "node:path";
import {randomBytes} from "node:crypto";

export function lockRoomDirectory(directory){
  mkdirSync(directory,{recursive:true,mode:0o700});
  const path=join(directory,".standalone-server.lock");
  const recoveryGuard=path+".recovery-guard";
  const identity=randomBytes(16).toString("hex");
  const payload=JSON.stringify({pid:process.pid,identity,createdAt:Date.now()});
  const writeFully=(fd,bytes)=>{
    const data=Buffer.from(bytes);
    for(let offset=0;offset<data.length;){
      const count=writeSync(fd,data,offset,data.length-offset);
      if(!Number.isSafeInteger(count)||count<=0||count>data.length-offset)
        throw new Error("Room writer lock/guard short write: manual review required");
      offset+=count;
    }
  };
  function syncDirectory(){
    if(process.platform==="win32")return;
    const fd=openSync(directory,"r");
    try{fsyncSync(fd);}finally{closeSync(fd);}
  }
  function withGuard(fn){
    // A separate exclusive guard covers stale-lock RECHECK, unlink and
    // takeover atomically against every other cooperative writer. Comparing
    // the old lock's bytes before unlink without a guard is a TOCTOU that
    // lets two processes both acquire the room directory.
    let fd;
    try{
      fd=openSync(recoveryGuard,"wx",0o600);
      writeFully(fd,JSON.stringify({pid:process.pid,identity}));
      fsyncSync(fd);
      syncDirectory();
    }catch(error){
      if(error.code==="EEXIST")
        throw new Error("Room lock recovery is already in progress; fail closed");
      throw error;
    }finally{if(fd!==undefined)closeSync(fd);}
    try{return fn();}
    finally{
      // Never automatically steal an orphaned recovery guard. A crash may
      // require manual operator review, not simultaneous future writers.
      try{
        if(JSON.parse(readFileSync(recoveryGuard,"utf8")).identity===identity){
          unlinkSync(recoveryGuard);
          syncDirectory();
        }
      }catch(error){
        if(error.code!=="ENOENT")
          process.stderr.write('[room-lock] recovery-guard cleanup failed\n');
      }
    }
  }
  function createOwnLock(){
    const fd=openSync(path,"wx",0o600);
    try{writeFully(fd,payload);fsyncSync(fd);}
    finally{closeSync(fd);}
    syncDirectory();
  }
  // The recovery guard must protect EVEN THE FIRST apparently-empty lock
  // acquisition. If a previous takeover crashed after unlinking the old
  // lock but before creating its replacement, the lock path is absent
  // while its orphaned guard still proves writer ownership is uncertain.
  // Never bypass or automatically delete that guard.
  withGuard(()=>{
    try{createOwnLock();return;}
    catch(error){if(error.code!=="EEXIST")throw error;}
      let previous,original;
      try{original=readFileSync(path,"utf8");previous=JSON.parse(original);}
      catch{throw new Error("Room lock corrupt; verify no live writer before manual recovery");}
      const pid=previous?.pid;
      if(!Number.isSafeInteger(pid)||pid<=0)
        throw new Error("Invalid room lock; manual operator review required");
      try{
        process.kill(pid,0);
        throw new Error("Room directory already owned by a live writer");
      }catch(check){
        if(check.code==="EPERM")
          throw new Error("Room directory owner cannot be inspected");
        if(check.code!=="ESRCH")throw check;
      }
      if(readFileSync(path,"utf8")!==original)
        throw new Error("Room lock changed during recovery; fail closed");
      unlinkSync(path);
      syncDirectory();
      createOwnLock();
  });
  // A successful lock contains our identity. Never remove another writer.
  if(JSON.parse(readFileSync(path,"utf8")).identity!==identity)
    throw new Error("Standalone room directory lock could not be acquired");
  let closed=false;
  return ()=>{
    if(closed)return;closed=true;
    try{
      withGuard(()=>{
        if(JSON.parse(readFileSync(path,"utf8")).identity===identity)
          unlinkSync(path);
      });
    }catch(error){
      if(error.code!=="ENOENT")process.stderr.write('[room-lock] lock release failed\n');
    }
  };
}
