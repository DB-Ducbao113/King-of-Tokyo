/** Persistent hotseat checkpoints. Snapshots are untrusted until the S6
 * constructor validates them. One session occupies one browser-local slot.
 * Session id + revision prevent stale tabs from overwriting a newer game.
 */
export const SESSION_KEY="kot-godzilla:s7:current:v1";
export const SAVE_VERSION=1;
export const MAX_SAVE_LENGTH=3_000_000;

const plain=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const seats=players=>Array.isArray(players)&&players.length>=2&&players.length<=6;
const sessionIdValid=id=>typeof id==="string"&&/^[a-zA-Z0-9_-]{8,80}$/.test(id);

export function newSessionId(){
  if(typeof crypto!=="undefined"&&typeof crypto.randomUUID==="function")
    return crypto.randomUUID();
  // Collision-resistant when randomUUID is unavailable, not authentication.
  return `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,14)}`;
}

export function describeSave(snapshot){
  if(!plain(snapshot)||!seats(snapshot.players)||![10,12].includes(snapshot.healthCap)||
      !Number.isSafeInteger(snapshot.turn)||snapshot.turn<1||
      !["setup","first_player","starting","roll","resolving","buy","ending","finished"].includes(snapshot.phase)||
      snapshot.version!=="s5-v1")throw new TypeError("Snapshot không đúng định dạng S6");
  return {
    players:snapshot.players.length,
    rules:snapshot.healthCap===10?"official":"house",
    healthCap:snapshot.healthCap,
    turn:snapshot.turn,
    phase:snapshot.phase,
    activeName:snapshot.players[snapshot.activeIndex]?.name??"",
  };
}

export function encodeSave(snapshot,{id=newSessionId(),revision=1,savedAt=Date.now()}={}){
  if(!sessionIdValid(id)||!Number.isSafeInteger(revision)||revision<1||
      !Number.isSafeInteger(savedAt)||savedAt<1)throw new TypeError("Phiên lưu không hợp lệ");
  const summary=describeSave(snapshot);
  const envelope={version:SAVE_VERSION,id,revision,savedAt,summary,snapshot};
  const raw=JSON.stringify(envelope);
  if(raw.length>MAX_SAVE_LENGTH)throw new RangeError("Bản lưu vượt giới hạn 3 MB");
  return raw;
}

export function decodeSave(raw){
  if(typeof raw!=="string"||raw.length>MAX_SAVE_LENGTH||raw.length===0)
    throw new TypeError("Tệp lưu trống hoặc quá lớn");
  let entry;
  try{entry=JSON.parse(raw);}catch{throw new TypeError("Tệp lưu không phải JSON hợp lệ");}
  if(!plain(entry)||entry.version!==SAVE_VERSION||
      !sessionIdValid(entry.id)||!Number.isSafeInteger(entry.revision)||entry.revision<1||
      !Number.isSafeInteger(entry.savedAt)||entry.savedAt<1)
    throw new TypeError("Phiên bản hoặc ID bản lưu không hợp lệ");
  const summary=describeSave(entry.snapshot);
  if(JSON.stringify(summary)!==JSON.stringify(entry.summary))
    throw new TypeError("Thông tin bản lưu không khớp trạng thái");
  return entry;
}

export function readSave(storage){
  if(!storage)throw new Error("Trình duyệt không cho phép lưu phiên");
  const raw=storage.getItem(SESSION_KEY);
  return raw===null?null:decodeSave(raw);
}

export class StaleSessionError extends Error{
  constructor(){super("Ván này đã thay đổi trong tab khác. Trở về menu để tiếp tục bản mới nhất.");
    this.name="StaleSessionError";}
}

/** Optimistic revision check; localStorage cannot guarantee cross-device locks. */
export function writeSave(storage,snapshot,{id,revision=0,replace=false}={}){
  if(!storage)throw new Error("Trình duyệt không cho phép lưu phiên");
  const existing=replace?null:readSave(storage);
  if(!replace&&existing&&(existing.id!==id||existing.revision!==revision))
    throw new StaleSessionError();
  const raw=encodeSave(snapshot,{id,revision:revision+1});
  storage.setItem(SESSION_KEY,raw);
  return decodeSave(raw);
}

export function removeSave(storage,{id=null,revision=null}={}){
  if(!storage)return;
  const existing=readSave(storage);
  if((id&&existing?.id!==id)||
     (revision!==null&&existing?.revision!==revision))throw new StaleSessionError();
  storage.removeItem(SESSION_KEY);
}
