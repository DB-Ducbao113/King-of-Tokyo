/**
 * S14 per-authority seat vault. The old menu deleted ALL online tokens when
 * the desktop switched from local to HTTPS rooms. Returning to the previous
 * backend then lost authenticated reconnect despite a perfectly valid room.
 *
 * This module moves tokens only inside the existing private Electron
 * localStorage origin. It never puts them in URLs, HTTP requests, logs,
 * cookies, session snapshots or a different authority's active seat keys.
 * Browser XSS can still read this origin's localStorage: this is realm
 * isolation and usability, NOT encryption or an OS credential store.
 */
export const ACTIVE_REALM_KEY="kot-godzilla:online:realm";
const VAULT_PREFIX="kot-godzilla:online:realm-vault:";
const SEAT_PREFIX="kot-godzilla:online:seat:";
const LATEST="kot-godzilla:online:latest";
const PENDING_CLAIM="kot-godzilla:online:pending-claim";
const CODE=/^[A-HJ-NP-Z2-9]{8}$/;
const BEARER=/^[a-f0-9]{64}$/;
const REALM=/^(?:local|remote-[a-f0-9]{20})$/;
const MAX_SEATS=32,MAX_REALMS=8;
const own=Object.hasOwn;

function liveSeats(storage){
  const seats={};
  for(let i=0;i<storage.length;i++){
    const key=storage.key(i);
    if(!key?.startsWith(SEAT_PREFIX))continue;
    const code=key.slice(SEAT_PREFIX.length),token=storage.getItem(key);
    if(CODE.test(code)&&BEARER.test(token))seats[code]=token;
  }
  return Object.fromEntries(Object.entries(seats).sort(([a],[b])=>a.localeCompare(b))
    .slice(0,MAX_SEATS));
}
function clearLive(storage){
  // Reverse iteration avoids skipping keys when localStorage shifts indices.
  for(let i=storage.length-1;i>=0;i--){
    const key=storage.key(i);
    if(key?.startsWith(SEAT_PREFIX)||key===LATEST||key===PENDING_CLAIM)
      storage.removeItem(key);
  }
}
function loadVault(storage,realm){
  let raw;
  try{raw=JSON.parse(storage.getItem(VAULT_PREFIX+realm)??"null");}
  catch{return null;}
  if(raw?.schema!==1||raw.realm!==realm||!raw.seats||
     typeof raw.seats!=="object"||Array.isArray(raw.seats))return null;
  const entries=Object.entries(raw.seats);
  if(entries.length>MAX_SEATS||
     entries.some(([code,token])=>!CODE.test(code)||!BEARER.test(token)))
    return null;
  return {seats:raw.seats,latest:CODE.test(raw.latest)?raw.latest:null};
}
function trimVaults(storage){
  const entries=[];
  for(let i=0;i<storage.length;i++){
    const key=storage.key(i);
    if(!key?.startsWith(VAULT_PREFIX))continue;
    let touched=0;
    try{touched=JSON.parse(storage.getItem(key))?.touched??0;}
    catch{}
    entries.push({key,touched:Number.isFinite(touched)?touched:0});
  }
  entries.sort((a,b)=>b.touched-a.touched);
  for(const stale of entries.slice(MAX_REALMS))storage.removeItem(stale.key);
}

export function switchSeatRealm(storage,realm,{now=Date.now}={}){
  if(!REALM.test(realm))throw new TypeError("Invalid authenticated room realm");
  if(!storage||typeof storage.getItem!=="function"||
     typeof storage.setItem!=="function")throw new TypeError("Seat storage unavailable");
  const old=storage.getItem(ACTIVE_REALM_KEY);
  if(old===realm)return {changed:false,restored:0,saved:0};
  const previousSeats=liveSeats(storage),previousLatest=storage.getItem(LATEST);
  if(old&&REALM.test(old)){
    // Persist previous authority first, before removing its active bearers.
    // If localStorage is full, throw and keep the current active realm intact.
    storage.setItem(VAULT_PREFIX+old,JSON.stringify({
      schema:1,realm:old,touched:now(),
      latest:CODE.test(previousLatest)?previousLatest:null,seats:previousSeats,
    }));
  }
  const target=loadVault(storage,realm);
  clearLive(storage);
  // Set current realm before restoring tokens; failed restoral cannot expose
  // old authority tokens under another realm.
  storage.setItem(ACTIVE_REALM_KEY,realm);
  for(const [code,token] of Object.entries(target?.seats??{}))
    storage.setItem(SEAT_PREFIX+code,token);
  if(target?.latest&&own(target.seats,target.latest))
    storage.setItem(LATEST,target.latest);
  trimVaults(storage);
  return {changed:true,saved:Object.keys(previousSeats).length,
    restored:Object.keys(target?.seats??{}).length};
}
