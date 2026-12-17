/** UI-only navigation. NEVER propagate seat tokens or emergency recovery
 * proofs in paths, history, query strings, URL fragments, invite links or
 * analytics. Navigation never mutates the authoritative match.
 */
const CODE=/^[A-HJ-NP-Z2-9]{8}$/;
export function onlineLobbyUrl(gameUrl,{mode="resume",code=null,seat=null}={}){
  const from=new URL(gameUrl);
  if(!["resume","recover"].includes(mode))
    throw new TypeError("Unsupported room navigation mode");
  const lobby=new URL("../../../index.html",from);
  lobby.search="";
  lobby.hash="";
  if(from.searchParams.get("visualPack")==="geometric-qa")
    lobby.searchParams.set("visualPack","geometric-qa");
  const lang=from.searchParams.get("lang");
  if(lang==="vi"||lang==="en")lobby.searchParams.set("lang",lang);
  if(mode==="recover"){
    if(typeof code!=="string"||!CODE.test(code))
      throw new TypeError("Recovery requires a valid public room code");
    lobby.searchParams.set("recover",code);
    if(Number.isInteger(seat)&&seat>=0&&seat<6)
      lobby.searchParams.set("seat",String(seat+1));
  }
  return lobby;
}
