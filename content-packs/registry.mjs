/**
 * S13 display content contract. IDs in the S6 reducer MUST stay canonical:
 * game rules, card descriptions and character likenesses are NOT licensed.
 * This profile changes only visible labels and non-interactive shell copy.
 * Do not use its existence to bypass Steam/IP release gates.
 */
export const QA_CONTENT_ID="geometric-qa";
export const QA_CONTENT_PROFILE=Object.freeze({
  schema:1,
  id:QA_CONTENT_ID,
  title:"GEOMETRIC TABLE · PRIVATE QA",
  brand:"GEOMETRIC TABLE",
  subtitle:"PROCEDURAL TABLETOP LAB",
  eyebrow:"GEOMETRIC / PRIVATE EVALUATION",
  hero:{vi:"Bàn chơi hình học.",en:"Geometric tabletop."},
  intro:{
    vi:"Khảo sát trải nghiệm 3D với đồ họa tự tạo. Nội dung luật và dữ liệu thẻ S6 chưa có quyền phát hành.",
    en:"A procedural 3D visual study. S6 rules and card expressions are not distribution-cleared.",
  },
  documentDescription:{
    vi:"Bản QA hình học có tài nguyên tự tạo nhưng vẫn sử dụng nội dung game cần cấp phép.",
    en:"Procedural visual QA build using protected game-specific rules and text.",
  },
  terms:{
    vi:{seat:"GHẾ",card:"THẺ",center:"TRUNG TÂM",outer:"VÀNH NGOÀI",win:"CHIẾN THẮNG"},
    en:{seat:"SEAT",card:"CARD",center:"CENTER",outer:"OUTER",win:"WINS"},
  },
  locales:Object.freeze(["vi","en"]),
  assets:Object.freeze({
    logo:"visual-packs/geometric-qa/seal.svg",
    cover:"visual-packs/geometric-qa/cover.svg",
    board:"visual-packs/geometric-qa/board.svg",
    guide:"visual-packs/geometric-qa/guide.html",
  }),
  gameplayContentManifest:"game-content/private-s6/manifest.json",
  visualAssetManifest:"visual-packs/geometric-qa/manifest.json",
  visualAssetManifestSchema:2,
  typography:Object.freeze({
    strategy:"system-font-stack-no-new-font-asset",
    stack:"system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
  }),
  sound:Object.freeze({strategy:"procedural-synthesis-only",filesIncluded:0}),
  build:Object.freeze({
    profile:"private-geometric-only",
    gameSpecificMechanicsAndCardTextStillProtected:true,
    sourcePrintedArtIncluded:false,
    rightsCleared:false,
    SteamUploadAuthorized:false,
    distribution:"PRIVATE_QA_ONLY",
  }),
  steam:Object.freeze({
    appId:null,depotIds:Object.freeze([]),capsule:null,
    storeTitle:null,uploadAllowed:false,approvalEvidence:null,
  }),
});
export function contentProfile(pack){
  return pack===QA_CONTENT_ID?QA_CONTENT_PROFILE:null;
}
export function neutralSeatLabel(state,playerId,{language="vi",pack=null}={}){
  const index=state?.players?.findIndex(player=>player.id===playerId)??-1;
  if(pack===QA_CONTENT_ID&&index>=0&&index<6){
    const t=QA_CONTENT_PROFILE.terms[language==="en"?"en":"vi"];
    return t.seat+" "+String(index+1).padStart(2,"0");
  }
  return state?.players?.find(p=>p.id===playerId)?.name??playerId;
}
export function neutralCardLabel(index,{language="vi",pack=null}={}){
  if(pack!==QA_CONTENT_ID||!Number.isInteger(index)||index<1||index>98)return null;
  const t=QA_CONTENT_PROFILE.terms[language==="en"?"en":"vi"];
  return t.card+" "+String(index).padStart(3,"0");
}
/** Presentation-only notification redaction. Logs and S6 actor IDs remain
 * untouched; the private QA skin must not flash character brand names in
 * transient HUD feedback after anonymizing the stable roster labels.
 */
export function neutralFeedbackEvent(event,state,{pack=null,language="vi"}={}){
  if(pack!==QA_CONTENT_ID||!event)return event;
  const substitutions=(state?.players??[])
    .filter(player=>typeof player?.name==="string"&&player.name.length)
    .sort((a,b)=>b.name.length-a.name.length)
    .map(player=>[player.name,neutralSeatLabel(state,player.id,{pack,language})]);
  function replace(value){
    if(typeof value!=="string")return value;
    let text=value;
    for(const [name,replacement] of substitutions){
      const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
      text=text.replace(new RegExp(escaped,"gi"),replacement);
    }
    return text;
  }
  return {...event,title:replace(event.title),detail:replace(event.detail)};
}
export function contentReleaseStatus(profile){
  return Boolean(profile&&profile.build?.rightsCleared===true&&
    profile.build?.SteamUploadAuthorized===true&&
    profile.steam?.uploadAllowed===true&&
    profile.steam?.appId&&profile.steam?.approvalEvidence);
}
