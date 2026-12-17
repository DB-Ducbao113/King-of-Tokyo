/** Strict visual-only asset path indirection. Never mutates S6 rules/card IDs. */
export const QA_PACK_ID="geometric-qa";
const ROOT="visual-packs/geometric-qa/";
const BOARD="research/s4/ui-directions/3d/physical-assets/board/";
const STAND="research/s4/ui-directions/3d/physical-assets/standees/";
const ROSTER="research/s4/ui-directions/3d/physical-assets/roster-expansion/";
// This is the sole private S6 identity → geometric seat-asset adapter.
// Geometric artwork paths and provenance no longer encode character names.
// The canonical S6 identity is unchanged and still requires permission.
const PRIVATE_S6_IDS=Object.freeze(["godzilla","mechagodzilla","mothra",
  "rodan","hedorah","ghidorah"]);
const seatAsset=id=>{
  const seat=PRIVATE_S6_IDS.indexOf(id);
  return seat<0?null:"seat-"+String(seat+1).padStart(2,"0")+".svg";
};
const FACES=new Set(["1","2","3","energy","claw","heart"]);
export const qaCardVisualPath=index=>{
  if(!Number.isInteger(index)||index<1||index>98)
    throw new RangeError("QA card slot must be within the verified 98-card catalog");
  return ROOT+"cards/card-"+String(index).padStart(3,"0")+".svg";
};
export function visualPackFromQuery(value){
  return value===QA_PACK_ID?QA_PACK_ID:null;
}
export function resolveVisualAssetPath(path,pack){
  if(pack!==QA_PACK_ID)return path;
  if(path===BOARD+"tokyo-physical-board-2048.webp")return ROOT+"board.svg";
  const dice=path.match(/^assets\/dice\/godzilla-2026\/(wood|black)-(1|2|3|energy|claw|heart)\.webp$/);
  if(dice&&FACES.has(dice[2]))return ROOT+"dice/"+dice[1]+"-"+dice[2]+".svg";
  const board=path.match(new RegExp("^(?:"+BOARD+"|"+ROSTER+")([a-z]+)-monster-board\\.webp$"));
  if(board){
    const asset=seatAsset(board[1]);
    if(asset)return ROOT+"monster-boards/"+asset;
  }
  const standee=path.match(new RegExp("^(?:"+STAND+"|"+ROSTER+")([a-z]+)\\.png$"));
  if(standee){
    const asset=seatAsset(standee[1]);
    if(asset)return ROOT+"standees/"+asset;
  }
  // QA replaces the eight original/translated booklet textures with its
  // own explicitly non-authoritative placeholder pages. The real S6 reducer
  // never reads the visual booklet, so this cannot change the game rules.
  const booklet=path.match(/^assets\/rulebook-model\/s7\/(?:vi\/)?page-(0[1-8])\.webp$/);
  if(booklet)return ROOT+"rulebook/page-"+booklet[1]+".svg";
  // Other source-IP card/book assets are intentionally NOT replaced yet.
  return path;
}
export const qaPackDisclosure=Object.freeze({
  kind:"partial-experimental-visuals",
  independentCodeGraphics:true,
  thirdPartyGameContentStillPresent:true,
  rightsCleared:false,
  description:"Board/dice/seat illustrations and eight placeholder book pages are generated locally; card art, S6 IDs/expressive content and original source files remain unlicensed.",
});
