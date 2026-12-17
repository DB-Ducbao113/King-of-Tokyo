/**
 * S7 WebGL presentation of the authoritative S6Game, not an S4 simulation.
 *
 * Borrowed physical rendering primitives stay in S4 without modifications:
 *  - Three.js 0.187 MIT vendor
 *  - printed board / standees / resource counters from physical-table
 *  - rounded wooden dice and their face-aware motion
 *
 * Only cardView supplies card art and identity. A Roll can have 0..8 real
 * dice, of which positions 6 and 7 are the black Dice Token extras. The
 * HUD owns all HTML actions/choices/inspector, this file owns 3D and picking.
 */
import * as THREE from "../../s4/ui-directions/3d/vendor/three.module.js";
import {createPhysicalTable} from "../../s4/ui-directions/3d/physical-table.mjs";
import {visualPackFromQuery,resolveVisualAssetPath,qaCardVisualPath,QA_PACK_ID} from "../../../visual-packs/selector.mjs";
import {neutralSeatLabel,neutralCardLabel} from "../../../content-packs/registry.mjs";
import {applyVisualIdentity} from "../../../visual-packs/branding.mjs";
import {
  FACE_ORDER,makeDiceGeometry,faceUp,settleDie,startRoll,animateDie,TABLE_SURFACE,
} from "../../s4/ui-directions/3d/dice-motion.mjs";
import {createSession,cardView,CARD_VIEWS} from "../session.mjs";
import {createHud} from "./hud.mjs";
import {
  initializeLanguage,loadCardTranslations,updateCardLookup,
  bindLanguageControls,localizeDocument,getLanguage,cardTranslationCount,
  printedVietnameseCardPath,
} from "./i18n/locale.mjs";
import {
  autoAssignStartingEvolution,autoResolveFirstPlayerContest,advanceRoutineChoices,
} from "./auto-setup.mjs";
import {createArtDirection} from "./art-direction.mjs";
import {mapPresentationEvents,catEyesSpinIndices} from "./presentation/events.mjs";
import {createFxDirector} from "./presentation/vfx/fx-director.mjs";
import {createAudioDirector} from "./presentation/audio/audio-director.mjs";
import {createTableRulebook} from "./presentation/props/table-rulebook.mjs";
import {createAssetPreflight} from "./asset-preflight.mjs";
import {connectOnlineRoom,pendingRecoveryForDisplay,clearPendingRecovery} from "./online-client.mjs";
import {onlineLobbyUrl} from "./online-navigation.mjs";
import {originalCardPrint,missingCardCanvas} from "./card-asset-fallback.mjs";
import {
  SESSION_KEY,MAX_SAVE_LENGTH,readSave,writeSave,removeSave,decodeSave,
  encodeSave,newSessionId,StaleSessionError,
} from "./session-store.mjs";
import {
  createPhysicalCard,createCardBackTexture,
  CARD_MODEL_VERSION,
} from "./presentation/cards/physical-card.mjs";
import {
  createShotDirector,classifyShotEvent,planShot,effectiveCameraBounds,
  planDirectInspectShot,
} from "./camera-director.mjs";

const ASSET_ROOT="../../../";
const FACES=Object.freeze(["1","2","3","energy","claw","heart"]);
const STYLE=Object.freeze({
  table:{
    ground:0x514b38,trim:0xae9866,sky:0x242b22,accent:0xd1b97d,
    key:0xffe0ac,fill:0xa6b7a0,
    azimuth:.53,elevation:.77,distance:31.4,targetX:.4,
  },
  noir:{
    ground:0xcabca4,trim:0x914f40,sky:0xd8c9b3,accent:0xa65749,
    key:0xffecd7,fill:0xd0bca8,
    azimuth:-.31,elevation:.51,distance:29.2,targetX:.2,
  },
  duel:{
    ground:0x344247,trim:0xb69c79,sky:0x1b2b33,accent:0xc8ab88,
    key:0xf4ddc3,fill:0x849ea0,
    azimuth:.07,elevation:.48,distance:29.4,targetX:1.0,
  },
});

const isSlot=n=>Number.isInteger(n)&&n>=0&&n<3;
const cardMeta=id=>id?cardView(id):null;
const safePlayers=n=>Number.isInteger(n)&&n>=2&&n<=6?n:3;
const material=(color,roughness=.9,metalness=0)=>new THREE.MeshStandardMaterial({
  color,roughness,metalness,
});
const CARD_TEXTURE_IDLE_LIMIT=4;
const seeded=(seed=2026)=>{
  let x=seed|0;
  return ()=>((x=Math.imul(x,1664525)+1013904223|0)>>>0)/4294967296;
};

let activeBoot=null;

function showLabFallback(message){
  const target=document.querySelector("#fallback");
  if(!target)return;
  target.replaceChildren(document.createTextNode(String(message)+" "));
  const link=document.createElement("a");
  const visualOnly=document.querySelector('meta[name="qa-visual-only"][content="geometric-qa"]');
  link.href=new URL(visualOnly?
    "../../../visual-packs/geometric-qa/guide.html":
    "../../s5/lab.html?catalog=expanded",import.meta.url).href;
  link.textContent=visualOnly?"Mở hướng dẫn thao tác QA":"Mở S6 lab";
  target.append(link);
  const home=document.createElement("a");
  home.href=new URL("../../../index.html",import.meta.url).href;
  home.textContent="Về trang chủ";
  target.append(document.createTextNode(" · "),home);
  target.hidden=false;
}

/**
 * Creates a single live S7 scene. A second call reuses the running scene.
 * Explicit input is useful for test harnesses; normal page usage auto-boots
 * when #canvasRoot is present. No gameplay is run in this module.
 */
export function bootScene({root=null,playerCount=null,scenario=null}={}){
  if(activeBoot)return activeBoot;
  activeBoot=initializeScene({root,playerCount,scenario}).catch(error=>{
    activeBoot=null;
    const onlineBoot=new URL(window.location.href).searchParams.has("online");
    // Never print the private room code, invitation URL, seat bearer or
    // the upstream HTTPS connection string into renderer error logs.
    if(onlineBoot)console.warn("S7 online boot unavailable",error?.status??"transport");
    else console.error("S7 3D scene initialization:",error);
    const loading=document.querySelector("#loading");
    const resources=window.__s7AssetPreflight;
    if(loading&&(resources?.failed?.length||onlineBoot)){
      // Keep actionable offline/missing-file recovery above the broken scene.
      const message=document.querySelector("#loadingMessage");
      const unauthorized=onlineBoot&&([401,403,404,410].includes(error?.status)||
        String(error?.message??"").includes("Không có quyền ghế"));
      if(message)message.textContent=onlineBoot?
        unauthorized?"KHÔNG CÒN QUYỀN TRUY CẬP PHÒNG":"MẤT KẾT NỐI PHÒNG":
        "KHÔNG NẠP ĐƯỢC TÀI NGUYÊN";
      const recovery=document.querySelector("#loadingRecovery");
      if(recovery){
        recovery.hidden=false;
        recovery.setAttribute("role","alert");
        if(onlineBoot){
          document.body.dataset.onlineBootFailure=unauthorized?"revoked":"offline";
          const summary=recovery.querySelector("p");
          if(summary)summary.textContent=unauthorized?
            "Token ghế đã hết hạn hoặc không hợp lệ. Chỉ mã dự phòng bí mật đã cấp trước đó mới khôi phục quyền; mã mời và tên không đủ.":
            "Backend phòng hiện không kết nối. Bản lưu trên máy và quyền ghế chưa bị xóa. Thử kết nối lại sau khi server hoạt động.";
          // A flat-figure retry or unrelated S5 2D mode would abandon the
          // room without a valid S6 authority. Avoid misleading recovery.
          for(const link of recovery.querySelectorAll('a')){
            if(!link.getAttribute("href")?.includes("../../../index.html"))link.hidden=true;
          }
          if(unauthorized&&!recovery.querySelector("#onlineBootRecoverLink")){
            const link=document.createElement("a");
            link.id="onlineBootRecoverLink";
            link.textContent="KHÔI PHỤC GHẾ BẰNG MÃ DỰ PHÒNG";
            try{
              link.href=onlineLobbyUrl(window.location.href,{
                mode:"recover",code:new URL(window.location.href).searchParams.get("online"),
              }).href;
              recovery.prepend(link);
            }catch{/* Invalid room does not become a recovery URL. */}
          }
        }
        if(!unauthorized&&!recovery.querySelector("#retryBootButton")){
          const retry=document.createElement("button");
          retry.type="button";
          retry.id="retryBootButton";
          retry.textContent=onlineBoot?"THỬ KẾT NỐI PHÒNG LẠI":"THỬ TẢI LẠI";
          retry.addEventListener("click",()=>window.location.reload());
          recovery.prepend(retry);
        }
      }
    }else{
      showLabFallback("Không khởi tạo được bàn chơi 3D: "+error.message);
      if(loading)loading.remove();
    }
    throw error;
  });
  return activeBoot;
}

async function initializeScene({root,playerCount,scenario}){
  if(typeof window==="undefined"||typeof document==="undefined")
    throw new Error("S7 3D requires a browser");
  const canvasRoot=typeof root==="string"?document.querySelector(root):
    (root??document.querySelector("#canvasRoot"));
  if(!canvasRoot)throw new Error("S7 3D canvas root is absent");
  const visualOnly=document.querySelector('meta[name="qa-visual-only"][content="geometric-qa"]')!==null;
  const visualPack=visualOnly?"geometric-qa":
    visualPackFromQuery(new URL(window.location.href).searchParams.get("visualPack"));
  if(visualPack)document.body.dataset.visualPack=visualPack;
  if(visualPack)applyVisualIdentity(document,visualPack,{context:'table'});
  const preflight=createAssetPreflight({visualPack});
  await preflight.verify();
  // Three.js reports actual completion of image/model requests, not a fake
  // timer. This is an incremental decode count; 4K card art remains lazy.
  const textureProgress={completed:0,total:0,failed:[]};
  const manager=THREE.DefaultLoadingManager;
  manager.onStart=(_url,_completed,total)=>{
    textureProgress.total=Math.max(textureProgress.total,total);
    if(document.body.dataset.webglReady!=="true")
      preflight.setStage("NẠP TEXTURE",70,"Bắt đầu nạp hình in lên bàn 3D");
  };
  manager.onProgress=(_url,completed,total)=>{
    textureProgress.completed=completed;
    textureProgress.total=Math.max(textureProgress.total,total);
    if(document.body.dataset.webglReady!=="true")
      preflight.setStage("NẠP TEXTURE",70+Math.min(25,Math.round(completed/Math.max(1,total)*25)),
        `${completed}/${total} texture đã xử lý`);
  };
  manager.onError=url=>{
    const path=new URL(url,window.location.href).pathname;
    textureProgress.failed.push(path);
    if(path.endsWith("/board/tokyo-physical-board-2048.webp")||
       path.endsWith("/visual-packs/geometric-qa/board.svg")){
      const recover=document.querySelector("#runtimeAssetRecovery");
      if(recover)recover.hidden=false;
    }
  };
  document.querySelector("#retryBoardAsset")?.addEventListener("click",()=>window.location.reload());
  preflight.setStage("NẠP BẢN DỊCH",55,"Nạp ngôn ngữ và dữ liệu thẻ cho engine");
  initializeLanguage();
  // Do not let a stalled Safari localization request permanently block the
  // game before the FIRST WebGL canvas has even been created. The engine has
  // authoritative English text and the VI layer can arrive afterward.
  const translationLoading=loadCardTranslations();
  let translationDeadline;
  await Promise.race([
    translationLoading,
    new Promise(resolve=>{
      translationDeadline=window.setTimeout(resolve,5500);
    }),
  ]);
  window.clearTimeout(translationDeadline);
  updateCardLookup(Object.values(CARD_VIEWS));
  preflight.setStage("DỰNG BÀN 3D",65,"Tạo vật liệu bàn, quái vật và xúc xắc");
  void translationLoading.then(()=>{
    // If translation finished normally, this is already up to date. If it
    // arrived after our boot deadline, refresh visual labels only; never
    // dispatch a gameplay action or change the authoritative S6 snapshot.
    if(document.body.dataset.webglReady!=="true")return;
    updateCardLookup(Object.values(CARD_VIEWS));
    hud?.render(session.snapshot);
    invalidate();
  });
  const params=new URL(window.location.href).searchParams;
  const onlineEnabled=params.has("online");
  if(onlineEnabled&&params.get("qa")==="1")
    throw new Error("QA seed không được dùng trong phòng trực tuyến");
  const persistEnabled=params.get("qa")!=="1"&&!onlineEnabled;
  const online=onlineEnabled?await connectOnlineRoom(params.get("online")):null;
  if(online)window.__s7OnlineClient=online;
  let storage=null;
  try{storage=window.localStorage;}catch{ /* Private browsing may forbid storage. */ }
  const explicitResume=persistEnabled&&params.get("resume")==="1";
  const forceNew=persistEnabled&&params.get("new")==="1";
  let restoredSave=null;
  if(persistEnabled&&!forceNew){
    let candidate;
    try{candidate=readSave(storage);}
    catch(error){throw new Error("Bản lưu không hợp lệ: "+error.message);}
    if(explicitResume&&!candidate)
      throw new Error("Không tìm thấy ván đã lưu. Quay về trang chủ tạo ván mới.");
    // A browser reload or recovered tab resumes the exact matching match.
    // The landing's explicit new=1 is required to replace this save.
    const matches=candidate&&
      (!params.has("players")||Number(params.get("players"))===candidate.summary.players)&&
      (!params.has("rules")||params.get("rules")===candidate.summary.rules)&&
      (!params.has("tokyo2p")||
        (params.get("tokyo2p")==="energy")===candidate.snapshot.twoPlayerTokyoEnergy);
    if(candidate&&!explicitResume&&!matches){
      throw new Error("Có ván đã lưu với cấu hình khác. Về trang chủ chọn Tiếp tục ván hoặc chủ động tạo ván mới.");
    }
    restoredSave=explicitResume||matches?candidate:null;
  }
  if(restoredSave){
    const currentUrl=new URL(window.location.href);
    currentUrl.searchParams.set("players",String(restoredSave.snapshot.players.length));
    currentUrl.searchParams.set("rules",restoredSave.snapshot.healthCap===10?"official":"house");
    if(restoredSave.snapshot.players.length===2&&restoredSave.snapshot.twoPlayerTokyoEnergy)
      currentUrl.searchParams.set("tokyo2p","energy");
    else currentUrl.searchParams.delete("tokyo2p");
    window.history.replaceState(null,"",currentUrl);
  }
  // Normal hotseat starts without a demo resource advantage. Practice
  // and legacy seeded QA are deliberately opt-in.
  const mode=params.get("mode");
  scenario=online?.snapshot?.scenario??restoredSave?.snapshot.scenario??(
    params.get("qa")==="1" ? (mode==="standard"?"standard":"guided") : "standard");
  const requestedPlayers=playerCount===null?Number(params.get("players")||3):Number(playerCount);
  const seats=online?.room?.playerCount??restoredSave?.snapshot.players.length??safePlayers(requestedPlayers);
  // A separate reproducible S6 source is opt-in for UI QA only. Never
  // replace the actual game engine or inject a fabricated snapshot.
  const seedText=params.get("qa")==="1"?params.get("seed"):null;
  const qaSeed=seedText!==null&&Number.isSafeInteger(Number(seedText))
    ?Number(seedText):null;
  const officialRules=online?online.room.healthCap===10:restoredSave?restoredSave.snapshot.healthCap===10:
    params.get("rules")==="official";
  const sessionOptions={
    playerCount:seats,scenario,healthCap:officialRules?10:12,
    firstPlayerMode:online?.snapshot?.firstPlayerMode??restoredSave?.snapshot.firstPlayerMode??"smash_contest",
    twoPlayerTokyoEnergy:online?.snapshot?.twoPlayerTokyoEnergy??restoredSave?.snapshot.twoPlayerTokyoEnergy??
      (seats===2&&params.get("tokyo2p")==="energy"),
  };
  let session;
  try{
    session=online?{
      get snapshot(){return online.snapshot;},
      get activeId(){return online.snapshot.players[online.snapshot.activeIndex].id;},
      dispatch(){throw new Error("Online actions must be sent to the server");},
      reset(){throw new Error("Online rooms cannot reset a server game");},
    }:createSession({
      ...sessionOptions,
      ...(restoredSave?{snapshot:restoredSave.snapshot}:{}),
      ...(qaSeed===null?{}:{random:seeded(qaSeed)}),
    });
  }catch(error){
    if(restoredSave)throw new Error("Engine S6 từ chối bản lưu: "+error.message);
    throw error;
  }
  if(!restoredSave&&!online){
    if(!officialRules)autoAssignStartingEvolution(session);
    autoResolveFirstPlayerContest(session);
    advanceRoutineChoices(session,{autoDiceGroups:!officialRules});
  }
  let saveId=restoredSave?.id??newSessionId();
  let saveRevision=restoredSave?.revision??0;
  let saveConflict=false,saveDisabled=!persistEnabled||!storage;
  function saveStatus(message,state="ready"){
    const host=document.querySelector("#saveStatus");
    if(host){host.textContent=message;host.dataset.state=state;}
    document.body.dataset.saveState=state;
  }
  function verifySaveOwner(){
    if(saveDisabled)return;
    if(saveConflict)throw new StaleSessionError();
    const current=readSave(storage);
    if(!current||current.id!==saveId||current.revision!==saveRevision){
      saveConflict=true;throw new StaleSessionError();
    }
  }
  function persistSession({replace=false}={}){
    if(saveDisabled)return false;
    try{
      const saved=writeSave(storage,session.snapshot,
        {id:saveId,revision:saveRevision,replace});
      saveRevision=saved.revision;
      saveConflict=false;
      saveStatus(`Đã lưu trên máy · Lượt ${saved.summary.turn}`,"ready");
      return true;
    }catch(error){
      if(error instanceof StaleSessionError)saveConflict=true;
      else saveDisabled=true;
      saveStatus("Chưa lưu: "+error.message,"error");
      showNotice?.("Không lưu được phiên: "+error.message);
      return false;
    }
  }
  const motionPreference=window.matchMedia("(prefers-reduced-motion: reduce)");
  let reduced=motionPreference.matches;
  const audio=createAudioDirector();
  const rng=seeded();
  // Board/standees/dice are permanent physical materials. Only on-screen
  // card previews use the independently bounded, ref-counted LRU below.
  const pinnedTextureCache=new Map();
  // The new printed book pages are each 4096px. Pinning all 16 language/page
  // combinations would consume >1GB of texture memory. Keep only the two
  // currently visible pages; they are reloaded as the physical book flips.
  const bookTextureCache=new Map();
  const cardTextureCache=new Map();
  const cardBackTextures=new Map();
  let cardTextureTick=0,cardTextureEvictions=0,cardTextureDisposals=0;
  let bookTextureEvictions=0;
  let frameHandle=0,frameDirty=true,renderReady=false,contextLost=false;
  let renderedFrames=0,lastRenderTime=null,lastRenderCalls=0;
  function invalidate(){
    frameDirty=true;
    if(renderReady&&!contextLost&&!document.hidden&&!frameHandle&&canvasRoot.isConnected){
      frameHandle=window.requestAnimationFrame(renderFrame);
    }
  }
  const model=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(42,1,.1,150);
  const renderer=new THREE.WebGLRenderer({
    antialias:true,alpha:false,powerPreference:"high-performance",
  });
  const highQuality=params.get("quality")==="4k";
  renderer.setPixelRatio(highQuality
    ?Math.min(window.devicePixelRatio||1,2)
    :Math.min(window.devicePixelRatio||1,window.innerWidth<760?1.25:1.75));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.18;
  renderer.shadowMap.enabled=window.innerWidth>760;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute("aria-label","S7: bàn King of Tokyo Godzilla 3D");
  renderer.domElement.tabIndex=0;
  canvasRoot.append(renderer.domElement);
  renderer.domElement.addEventListener("webglcontextlost",event=>{
    // Prevent permanent loss where the implementation supports restoration;
    // stop all WebGL calls until the renderer announces context restoration.
    event.preventDefault();
    contextLost=true;
    if(frameHandle)window.cancelAnimationFrame(frameHandle);
    frameHandle=0;
    canvasRoot.dataset.contextLost="true";
    showLabFallback("Mất kết nối WebGL. Trình duyệt không thể tiếp tục bàn 3D.");
  },false);
  renderer.domElement.addEventListener("webglcontextrestored",()=>{
    contextLost=false;
    delete canvasRoot.dataset.contextLost;
    // Three restores GPU resources itself; refreshing source textures also
    // covers assets that finished loading while the context was unavailable.
    for(const texture of [
      ...pinnedTextureCache.values(),
      ...[...bookTextureCache.values()].map(entry=>entry.texture),
      ...[...cardTextureCache.values()].map(entry=>entry.texture),
      ...cardBackTextures.values(),
    ])if(texture?.image)texture.needsUpdate=true;
    const fallback=document.querySelector("#fallback");
    if(fallback)fallback.hidden=true;
    invalidate();
  },false);

  let style="noir";
  let palette=STYLE[style],cameraView="table";
  model.background=new THREE.Color(palette.sky);
  model.fog=new THREE.FogExp2(palette.sky,.01);
  const ambient=new THREE.HemisphereLight(0xd5c9a7,0x415156,2.3);
  model.add(ambient);
  const key=new THREE.DirectionalLight(palette.key,3);
  key.position.set(-6,17,14);
  key.castShadow=renderer.shadowMap.enabled;
  key.shadow.mapSize.set(1024,1024);
  key.shadow.camera.left=-19;key.shadow.camera.right=19;
  key.shadow.camera.top=16;key.shadow.camera.bottom=-16;
  key.shadow.normalBias=.02;
  model.add(key);
  const fill=new THREE.DirectionalLight(palette.fill,.78);
  fill.position.set(12,8,-8);
  model.add(fill);

  const href=path=>new URL(ASSET_ROOT+resolveVisualAssetPath(path,visualPack),import.meta.url).href;
  const showNotice=message=>{
    const target=document.querySelector("#notice");
    if(target){
      target.textContent=String(message);
      target.hidden=false;
      window.clearTimeout(target._s7Timer);
      target._s7Timer=window.setTimeout(()=>{target.hidden=true;},4200);
    }else console.warn("S7 3D:",message);
  };
  function assetTexture(path){
    if(pinnedTextureCache.has(path))return pinnedTextureCache.get(path);
    const texture=new THREE.TextureLoader().load(href(path),()=>invalidate(),undefined,
      ()=>console.warn("S7 missing optional physical texture:",path));
    texture.colorSpace=THREE.SRGBColorSpace;
    texture.anisotropy=8;
    pinnedTextureCache.set(path,texture);
    return texture;
  }
  function bookAssetTexture(path){
    if(bookTextureCache.has(path)){
      const existing=bookTextureCache.get(path);
      bookTextureCache.delete(path);
      bookTextureCache.set(path,existing);
      return existing.texture;
    }
    const entry={path,texture:null,loading:true,evicted:false};
    bookTextureCache.set(path,entry);
    const finish=image=>{
      entry.loading=false;
      if(entry.evicted||bookTextureCache.get(path)!==entry){
        entry.texture?.dispose();return;
      }
      if(image&&entry.texture){entry.texture.image=image;entry.texture.needsUpdate=true;}
      invalidate();
    };
    const texture=new THREE.TextureLoader().load(href(path),()=>finish(),undefined,()=>{
      const translated=path.match(/^assets\/rulebook-model\/s7\/vi\/(page-\d\d\.webp)$/);
      if(!translated){
        showNotice("Không thể nạp trang sách " + path.split("/").pop());
        finish();return;
      }
      const original=new Image();
      original.onload=()=>finish(original);
      original.onerror=()=>{
        showNotice("Thiếu cả hai bản in trang sách " + translated[1]);
        finish();
      };
      original.src=href("assets/rulebook-model/s7/"+translated[1]);
    });
    texture.colorSpace=THREE.SRGBColorSpace;
    texture.anisotropy=8;
    entry.texture=texture;
    while(bookTextureCache.size>2){
      const [stalePath,stale]=bookTextureCache.entries().next().value;
      bookTextureCache.delete(stalePath);
      stale.evicted=true;
      bookTextureEvictions++;
      if(!stale.loading)stale.texture?.dispose();
    }
    return texture;
  }
  function disposeCardTexture(entry){
    if(entry.disposed)return;
    entry.disposed=true;
    if(entry.texture)entry.texture.dispose();
    cardTextureDisposals++;
  }
  function evictCardTexture(entry){
    if(entry.refs!==0||cardTextureCache.get(entry.path)!==entry)return;
    cardTextureCache.delete(entry.path);
    entry.evicted=true;
    cardTextureEvictions++;
    // A still-loading image must not be destroyed before its callback. The
    // late callback disposes it without re-inserting stale cache entries.
    if(!entry.loading)disposeCardTexture(entry);
  }
  function trimCardTextures(){
    // A decoded 4032px scan may occupy 45–65 MB including mipmaps on GPU.
    // Never retain an unused 4K texture just for the idle LRU. The currently
    // selected card retains its reference until it is deselected.
    for(const entry of [...cardTextureCache.values()])
      if(entry.refs===0&&entry.path.includes("/4k/"))
        evictCardTexture(entry);
    const idle=[...cardTextureCache.values()].filter(e=>e.refs===0)
      .sort((a,b)=>a.touched-b.touched);
    while(idle.length>CARD_TEXTURE_IDLE_LIMIT)evictCardTexture(idle.shift());
  }
  const failedCardArt=new Set();
  function restoreMissingCardArt(entry){
    failedCardArt.add(entry.path);
    if(entry.evicted){disposeCardTexture(entry);return;}
    const id=entry.path.match(/\/([a-z0-9-]+)\.(?:webp|png)$/i)?.[1]??"card";
    const applyImage=image=>{
      entry.loading=false;
      if(entry.evicted||cardTextureCache.get(entry.path)!==entry){
        disposeCardTexture(entry);return;
      }
      entry.texture.image=image;
      entry.texture.needsUpdate=true;
      trimCardTextures();invalidate();
    };
    const original=originalCardPrint(entry.path);
    if(!original){applyImage(missingCardCanvas(id));return;}
    const image=new Image();
    image.onload=()=>applyImage(image);
    image.onerror=()=>applyImage(missingCardCanvas(id));
    image.src=href(original);
    if(failedCardArt.size===1)showNotice("Thiếu bản in dịch. Đang dùng hình gốc tiếng Anh cho thẻ bị lỗi.");
  }
  function acquireCardTexture(path){
    const reused=cardTextureCache.get(path);
    if(reused){
      reused.refs++;
      reused.touched=++cardTextureTick;
      return reused.texture;
    }
    const entry={
      path,texture:null,refs:1,touched:++cardTextureTick,
      loading:true,evicted:false,disposed:false,
    };
    // Insert first so cached/synchronously fulfilled loads cannot race the
    // live owner. Each onload checks identity before invalidating the scene.
    cardTextureCache.set(path,entry);
    const texture=new THREE.TextureLoader().load(href(path),loaded=>{
      entry.texture??=loaded;
      entry.loading=false;
      if(entry.evicted||cardTextureCache.get(path)!==entry){
        disposeCardTexture(entry);
        return;
      }
      trimCardTextures();
      invalidate();
    },undefined,()=>{
      console.warn("S7 missing card print; falling back to original:",path);
      restoreMissingCardArt(entry);
    });
    texture.colorSpace=THREE.SRGBColorSpace;
    texture.anisotropy=8;
    entry.texture=texture;
    return texture;
  }
  function releaseCardTexture(path){
    const entry=cardTextureCache.get(path);
    if(!entry||entry.refs<1)throw new Error("Invalid card preview texture ownership");
    entry.refs--;
    entry.touched=++cardTextureTick;
    trimCardTextures();
  }
  function woodTexture(){
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=512;
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="#b19a78";
    ctx.fillRect(0,0,512,512);
    for(let i=0;i<1700;i++){
      const x=rng()*512,y=rng()*512;
      ctx.globalAlpha=.02+rng()*.08;
      ctx.fillStyle=i%3?"#4b3b2e":"#f6dec1";
      ctx.fillRect(x,y,8+rng()*160,.3+rng()*1.5);
    }
    ctx.globalAlpha=1;
    const tex=new THREE.CanvasTexture(canvas);
    tex.colorSpace=THREE.SRGBColorSpace;
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
    tex.repeat.set(2.8,2);
    return tex;
  }

  const table=createPhysicalTable({
    scene:model,palette,assetTexture,random:rng,
    playerIds:session.snapshot.players.map(p=>p.id),
    // Procedural QA images must not inherit scanned printed die-cut contours.
    figureStyle:visualPack===QA_PACK_ID||params.get("figures")==="flat"?"standee":"diecut",
    onModelReady:invalidate,
  });
  // An eight-page printed book is read by moving the SAME table camera.
  const tableRulebook=createTableRulebook({
    scene:model,assetTexture:bookAssetTexture,language:getLanguage(),
  });
  // A small physical brass ring marks whose turn it is on the tabletop.
  // It follows the real standee as it moves between outside, City and Bay.
  const actorMarker=new THREE.Mesh(
    new THREE.TorusGeometry(.88,.045,6,44),
    new THREE.MeshBasicMaterial({
      color:0xe7bc7d,transparent:true,opacity:.90,
      side:THREE.DoubleSide,depthWrite:false,
    }),
  );
  actorMarker.name="active-monster-table-marker";
  actorMarker.rotation.x=-Math.PI/2;
  actorMarker.position.y=.065;
  actorMarker.renderOrder=2;
  function syncActorMarker(){
    const standee=table.standees.find(item=>
      item.userData.monsterId===session.activeId&&item.visible);
    actorMarker.visible=Boolean(standee);
    if(standee&&actorMarker.parent!==standee)standee.add(actorMarker);
  }
  document.querySelector("#openRulebookButton")?.addEventListener("click",()=>{
    focusPhysicalAsset("book",null,{pageNumber:1});
  });
  document.addEventListener("keydown",event=>{
    if(event.key.toLowerCase()!=="h"||event.repeat||event.altKey||
       event.ctrlKey||event.metaKey||event.shiftKey||
       event.target?.closest?.("input,textarea,select,[contenteditable=true]")||
       document.querySelector("dialog[open]:not(#decisionDialog)"))return;
    event.preventDefault();
    focusPhysicalAsset("book",null,{pageNumber:1});
  });
  table.ground.material.map=woodTexture();
  table.ground.material.needsUpdate=true;
  const art=createArtDirection({
    scene:model,table,renderer,ambient,key,fill,palette,style,
  });
  const fx=createFxDirector({
    THREE,scene:model,invalidate,reducedMotion:reduced,
    locateActor:id=>{
      const standee=table.standees.find(item=>item.userData.monsterId===id);
      // Standee location is a visual effect anchor, never a gameplay target.
      return standee?.userData.target??standee?.position??null;
    },
  });
  function updateVictory(state){
    const overlay=document.querySelector("#victoryOverlay");
    if(!overlay)return;
    const finished=state.phase==="finished";
    overlay.hidden=!finished;
    if(!finished)return;
    const who=state.players.find(player=>player.id===state.winnerId);
    const label=document.querySelector("#victoryName");
    const detail=document.querySelector("#victoryReason");
    if(label)label.textContent=who?neutralSeatLabel(state,who.id,{
      pack:visualPack,language:getLanguage()}).toUpperCase()+" CHIẾN THẮNG":"TRẬN HÒA";
    if(detail)detail.textContent=state.endReason==="last_survivor"
      ?"QUÁI VẬT CUỐI CÙNG SỐNG SÓT":
      /vp|point|victory/i.test(String(state.endReason??""))
        ?"ĐẠT 20 ĐIỂM CHIẾN THẮNG":"VÁN ĐÃ KẾT THÚC";
  }

  const dice=[];
  const dicePickables=[];
  const faceTextures=Object.fromEntries(["wood","black"].map(kind=>[
    kind,Object.fromEntries(FACES.map(face=>[
      face,assetTexture("assets/dice/godzilla-2026/"+kind+"-"+face+".webp"),
    ])),
  ]));
  const diceGeometry=makeDiceGeometry();
  const dieHomes=Array.from({length:8},(_,i)=>new THREE.Vector3(
    -8.25+i*1.32,TABLE_SURFACE+.44,seats>3?7.7:6.06,
  ));
  for(let index=0;index<8;index++){
    const black=index>=6;
    const tex=faceTextures[black?"black":"wood"];
    const sides=FACE_ORDER.map(face=>new THREE.MeshStandardMaterial({
      map:tex[face],roughness:black?.64:.85,metalness:black?.12:.015,
      transparent:true,opacity:1,depthWrite:true,
    }));
    const die=new THREE.Mesh(diceGeometry,sides);
    die.castShadow=true;die.receiveShadow=true;
    die.position.copy(dieHomes[index]);
    die.userData={
      dieIndex:index,black,active:false,face:null,held:false,
      home:dieHomes[index],finalQuat:faceUp("1"),motion:null,
      pickable:false,rollReady:false,
    };
    const marker=new THREE.Mesh(new THREE.RingGeometry(.54,.63,48),
      new THREE.MeshBasicMaterial({
        color:palette.accent,side:THREE.DoubleSide,transparent:true,opacity:.95,
      }));
    marker.rotation.x=-Math.PI/2;
    marker.position.set(dieHomes[index].x,TABLE_SURFACE+.013,dieHomes[index].z);
    marker.visible=false;
    model.add(marker);
    die.userData.marker=marker;
    model.add(die);
    dice.push(die);
    dicePickables.push(die);
  }

  // A single physical ID is moved between market and owner zones. Native
  // scans are for in-scene cards; derived4k is reserved for HUD inspection.
  const cards=new Map();
  const qaCardNumbers=new Map(Object.keys(CARD_VIEWS).sort().map((id,i)=>[id,i+1]));
  const cardPickables=[];
  let marketCards=[];
  let ownedCards=[];
  let cardSignature="";
  let selectedSlot=null;
  let selectedCardId=null;
  const cardDimensions=meta=>{
    const height=meta.type==="event"?1.89:meta.deck==="evolution"?2.20:3.04;
    return {width:height*meta.ratio,height};
  };
  const enable4kCards=renderer.capabilities.maxTextureSize>=4096&&
    (highQuality||window.innerWidth>=1024);
  const cardTexturePath=(meta,id)=>{
    if(visualPack===QA_PACK_ID){
      // Only the opt-in art skin changes. The reducer, card references,
      // choices and translated rule strings still use the exact S6 IDs.
      return qaCardVisualPath(qaCardNumbers.get(id));
    }
    const quality=enable4kCards&&id===selectedCardId?"4k":"preview";
    if(getLanguage()==="vi")return printedVietnameseCardPath(id,quality);
    return quality==="4k"&&meta.derived4k?meta.derived4k:meta.preview;
  };
  function cardBackTexture(meta){
    const kind=meta.deck==="evolution"?"evolution":meta.type==="event"?"event":"keep";
    let texture=cardBackTextures.get(kind);
    if(!texture){
      texture=createCardBackTexture(THREE,document.createElement("canvas"),kind);
      cardBackTextures.set(kind,texture);
    }
    return texture;
  }
  function updateCardTexture(group){
    const u=group.userData;
    const next=cardTexturePath(u.meta,u.cardId);
    if(next===u.texturePath)return;
    const texture=acquireCardTexture(next);
    u.front.material.map=texture;
    u.front.material.bumpMap=texture;
    u.front.material.needsUpdate=true;
    releaseCardTexture(u.texturePath);
    u.texturePath=next;
    invalidate();
  }
  function createCard(id){
    const meta=cardMeta(id);
    if(!meta)throw new Error("Unknown physical card: "+id);
    const {width,height}=cardDimensions(meta);
    const texturePath=cardTexturePath(meta,id);
    const card=createPhysicalCard(THREE,{
      id,kind:meta.deck==="evolution"?"evolution":meta.type==="event"?"event":"keep",
      width,height,texture:acquireCardTexture(texturePath),
      backTexture:cardBackTexture(meta),detail:true,
    });
    const {group,mesh,front,frame}=card;
    group.userData={
      cardId:id,meta,mesh,front,back:card.back,frame,width,height,
      texturePath,
      flipped:false,
      slot:null,owner:null,zone:null,index:0,
      targetPosition:new THREE.Vector3(),targetRotation:new THREE.Euler(),
      targetScale:1,travel:null,
    };
    mesh.userData.cardId=id;
    model.add(group);
    cards.set(id,group);
    cardPickables.push(mesh);
    return group;
  }
  function removeCard(id){
    const group=cards.get(id);
    if(!group)return;
    releaseCardTexture(group.userData.texturePath);
    group.traverse(object=>{
      object.geometry?.dispose();
      if(object.material){
        for(const mat of Array.isArray(object.material)?object.material:[object.material]){
          // Texture maps are cached and reused, never disposed per card.
          mat.dispose();
        }
      }
    });
    model.remove(group);
    cards.delete(id);
    const index=cardPickables.indexOf(group.userData.mesh);
    if(index>=0)cardPickables.splice(index,1);
    invalidate();
  }
  function marketX(slot){return [5.45,8.35,11.25][slot];}
  function layoutCards(immediate=false){
    for(const group of marketCards){
      const u=group.userData;
      const z=(style==="noir"?-3.1:-2.9)+(style==="duel"?Math.abs(u.slot-1)*.23:0);
      const lift=selectedCardId===u.cardId?.12:0;
      u.targetPosition.set(marketX(u.slot),TABLE_SURFACE+.025+lift,z);
      u.targetRotation.set(u.flipped?Math.PI/2:-Math.PI/2,0,
        style==="duel"?(u.slot-1)*-.075:0);
      u.targetScale=1;
    }
    const grouped=new Map();
    for(const group of ownedCards){
      const u=group.userData;
      const board=table.playerBoards.find(p=>p.id===u.owner);
      if(!board)continue;
      const key=u.owner+":"+u.zone;
      const index=grouped.get(key)??0;
      grouped.set(key,index+1);
      const evo=u.zone==="active";
      const baseX=board.extended?board.x+1.65:board.x+1.7;
      const baseZ=board.z+(evo?-.75:.72);
      u.targetPosition.set(baseX+index*.21,
        TABLE_SURFACE+.032+index*.029+(evo?.08:0),
        baseZ-index*.14);
      u.targetRotation.set(u.flipped?Math.PI/2:-Math.PI/2,0,
        (evo?-.11:.055)+index*.035);
      u.targetScale=evo?.60:.50;
    }
    if(immediate||reduced){
      for(const group of cards.values()){
        const u=group.userData;
        group.position.copy(u.targetPosition);
        group.rotation.copy(u.targetRotation);
        group.scale.setScalar(u.targetScale);
        u.travel=null;
      }
    }
  }
  function updateCards(force=false){
    const state=session.snapshot;
    const market=state.market.map((id,slot)=>id?{id,slot}:null).filter(Boolean);
    const owned=state.players.flatMap(p=>[
      ...p.keeps.map((id,index)=>({id,owner:p.id,zone:"keep",index})),
      ...p.evolution.active.map((id,index)=>({id,owner:p.id,zone:"active",index})),
    ]);
    const signature=JSON.stringify([market,owned]);
    if(!force&&signature===cardSignature)return;
    const previous=new Map([...cards.entries()].map(([id,g])=>[
      id,{position:g.position.clone(),rotation:g.rotation.clone(),scale:g.scale.x,
        previousOwner:g.userData.owner},
    ]));
    const newlyCreated=new Set();
    const current=new Set([...market,...owned].map(entry=>entry.id));
    for(const id of [...cards.keys()])if(!current.has(id))removeCard(id);
    marketCards=market.map(({id,slot})=>{
      const existing=cards.get(id);
      if(!existing)newlyCreated.add(id);
      const g=existing??createCard(id);
      Object.assign(g.userData,{slot,owner:null,zone:"market",index:slot});
      return g;
    });
    ownedCards=owned.map(({id,owner,zone,index})=>{
      const existing=cards.get(id);
      if(!existing)newlyCreated.add(id);
      const g=existing??createCard(id);
      Object.assign(g.userData,{slot:null,owner,zone,index});
      return g;
    });
    cardSignature=signature;
    if(selectedSlot!==null&&isSlot(selectedSlot)){
      selectedCardId=state.market[selectedSlot]??null;
    }else if(selectedCardId&&!current.has(selectedCardId)){
      selectedCardId=null;
    }
    if(!selectedCardId){
      const first=state.market.findIndex(Boolean);
      selectedSlot=first>=0?first:null;
      selectedCardId=first>=0?state.market[first]:null;
    }
    layoutCards(force||previous.size===0);
    // Newly acquired Evolution from hand, or a freshly revealed market
    // card, appears in its physical zone instead of flying from world origin.
    // A card already present in the market CAN travel to its owner's board.
    for(const id of newlyCreated){
      const group=cards.get(id),u=group.userData;
      group.position.copy(u.targetPosition);
      group.rotation.copy(u.targetRotation);
      group.scale.setScalar(u.targetScale);
    }
    if(!force&&!reduced){
      for(const group of ownedCards){
        const last=previous.get(group.userData.cardId);
        if(last&&last.previousOwner!==group.userData.owner){
          group.userData.travel={
            start:elapsed,from:last.position,rotation:last.rotation,scale:last.scale,
          };
        }
      }
    }
    highlightSelection();
    invalidate();
  }
  function highlightSelection(){
    for(const group of cards.values()){
      group.userData.frame.material.color.setHex(
        group.userData.cardId===selectedCardId?palette.accent:
          group.userData.meta.deck==="evolution"?0x9cbabe:
          group.userData.meta.type==="event"?0xc88c65:0xd5b277);
      updateCardTexture(group);
    }
    layoutCards();
    invalidate();
  }

  let hud=null;
  function selectCard(id=null,slot=null){
    const snapshot=session.snapshot;
    if(isSlot(slot)){
      selectedSlot=slot;
      selectedCardId=snapshot.market[slot]??null;
    }else if(id){
      const marketSlot=snapshot.market.indexOf(id);
      if(marketSlot>=0){
        selectedSlot=marketSlot;selectedCardId=id;
      }else if(ownedCards.some(g=>g.userData.cardId===id)){
        selectedSlot=null;selectedCardId=id;
      }
    }else{
      selectedSlot=null;selectedCardId=null;
    }
    // Never leave other players' market cards face-down after examining
    // their reverse. This is a visual state, not a game card rule.
    for(const group of cards.values())
      if(group.userData.cardId!==selectedCardId)group.userData.flipped=false;
    highlightSelection();
    if(selectedCardId&&cards.has(selectedCardId))
      focusPhysicalAsset("card",selectedCardId);
    else{
      focusedSubject=null;
      syncFocusControls();
    }
    hud?.render(snapshot);
    syncFocusControls();
    invalidate();
    return {id:selectedCardId,slot:selectedSlot};
  }
  function flipSelectedCard(mode=null){
    const selected=cards.get(selectedCardId);
    if(mode==="read")return Boolean(selected?.userData.flipped);
    if(!selected)return false;
    selected.userData.flipped=!selected.userData.flipped;
    layoutCards(reduced);
    invalidate();
    return selected.userData.flipped;
  }
  const getSelection=()=>({id:selectedCardId,slot:selectedSlot});

  function diceCanHold(state,index){
    return index>=0&&index<state.dice.length&&
      state.phase==="roll"&&!state.pendingChoice&&state.rollCount>0&&
      state.rollCount<state.maxRolls&&state.dice[index]!==null;
  }
  function updateDice(state,spinning=[]){
    const rolled=new Set(spinning);
    for(let index=0;index<dice.length;index++){
      const die=dice[index],u=die.userData;
      const active=index<state.dice.length;
      const face=active?state.dice[index]:null;
      u.active=active;
      u.face=face;
      u.black=index>=6;
      u.held=active&&!!state.held[index];
      u.rollReady=active&&face!==null;
      u.pickable=diceCanHold(state,index);
      u.finalQuat=faceUp(face??(u.black?"claw":"1"),index%2?.12:-.12);
      u.marker.visible=u.active&&u.held;
      u.marker.material.color.setHex(palette.accent);
      for(const side of die.material){
        side.opacity=active?1:(u.black?.48:.30);
        side.depthWrite=active;
      }
      if(active&&rolled.has(index)&&!u.held&&!reduced){
        startRoll(die,index,elapsed);
      }else if(!u.motion||!rolled.has(index))settleDie(die);
    }
    invalidate();
  }

  let azimuth=palette.azimuth,elevation=palette.elevation,
    distance=palette.distance;
  let targetAzimuth=azimuth,targetElevation=elevation,targetDistance=distance;
  let targetCenter=new THREE.Vector3(palette.targetX,.5,-.1);
  let center=targetCenter.clone();
  let targetFov=camera.fov;
  const director=createShotDirector();
  let userOrbit=false;
  let manualGesture=false;
  let lastFramedEvent=null;
  let focusedSubject=null;
  let shotHistory=[];
  const activeBoard=()=>table.playerBoards.find(b=>b.id===session.activeId);
  const shotView=kind=>({
    establish:"table",roll:"dice","dice-result":"dice",
    market:"cards","tokyo-entry":"player",damage:"player",
    "multi-impact":"table",winner:"player",player:"player",manual:"table",
    "inspect-card":"cards","inspect-monster":"player","inspect-book":"book",
  })[kind]??"table";
  const cameraPose=()=>({
    azimuth,elevation,distance,center:center.toArray(),fov:camera.fov,
  });
  function updateViewLabel(view){
    cameraView=view;
    document.body.dataset.cameraView=view;
    for(const button of document.querySelectorAll("[data-camera-view]")){
      button.setAttribute("aria-pressed",String(button.dataset.cameraView===view));
    }
  }
  function lookPosition(pose){
    const [x,y,z]=pose.center;
    return new THREE.Vector3(
      x+Math.sin(pose.azimuth)*Math.cos(pose.elevation)*pose.distance,
      y+Math.sin(pose.elevation)*pose.distance,
      z+Math.cos(pose.azimuth)*Math.cos(pose.elevation)*pose.distance,
    );
  }
  function applyCameraPose(pose,immediate=false){
    targetAzimuth=pose.azimuth;
    targetElevation=pose.elevation;
    targetDistance=pose.distance;
    targetFov=pose.fov;
    targetCenter.fromArray(pose.center);
    if(immediate||reduced){
      azimuth=targetAzimuth;elevation=targetElevation;distance=targetDistance;
      center.copy(targetCenter);
      camera.fov=targetFov;
      camera.updateProjectionMatrix();
      camera.position.copy(lookPosition(pose));
      camera.lookAt(center);
    }
    invalidate();
  }
  function objectsBounds(objects){
    const result=new THREE.Box3();
    let valid=false;
    for(const object of objects){
      if(!object||!object.visible)continue;
      object.updateWorldMatrix(true,true);
      const box=new THREE.Box3().setFromObject(object,true);
      if(box.isEmpty())continue;
      result.union(box);valid=true;
    }
    if(!valid)return null;
    return effectiveCameraBounds(result.min.toArray(),result.max.toArray());
  }
  function cardTargetBounds(group){
    const u=group?.userData;
    if(!u)return null;
    const x=u.targetPosition.x,y=u.targetPosition.y,z=u.targetPosition.z;
    const halfW=u.width*u.targetScale*.52;
    const halfH=u.height*u.targetScale*.52;
    return effectiveCameraBounds(
      [x-halfW,y-.20,z-halfH],[x+halfW,y+.30,z+halfH]);
  }
  function standeeTargetBounds(id){
    const standee=table.standees.find(m=>m.userData.monsterId===id&&m.visible);
    if(!standee)return null;
    // The physical standee may still be moving to Tokyo after this commit.
    // Frame its actual target rather than following a lagging animation.
    const target=standee.userData.target??standee.position;
    const visual=objectsBounds([standee]);
    const height=visual?Math.max(2.5,visual.max[1]-visual.min[1]):3.3;
    return effectiveCameraBounds(
      [target.x-1.9,target.y-.4,target.z-1.9],
      [target.x+1.9,target.y+height+.75,target.z+1.9]);
  }
  function standeeFaceBounds(id){
    const standee=table.standees.find(item=>
      item.userData.monsterId===id&&item.visible);
    if(!standee)return null;
    const target=standee.userData.target??standee.position;
    const w=standee.userData.modelWidth??3;
    const h=standee.userData.modelHeight??3;
    // The standee is an upright printed sheet (XY plane), with its
    // illustrated front facing +Z. Exclude the surrounding Tokyo table.
    return effectiveCameraBounds(
      [target.x-w*.52,target.y+.10,target.z-.18],
      [target.x+w*.52,target.y+.24+h,target.z+.18]);
  }
  function mergeBounds(...bounds){
    const boxes=bounds.filter(Boolean);
    if(!boxes.length)return null;
    return effectiveCameraBounds(
      [0,1,2].map(i=>Math.min(...boxes.map(b=>b.min[i]))),
      [0,1,2].map(i=>Math.max(...boxes.map(b=>b.max[i]))),
    );
  }
  function boundsForShot(kind,event={}){
    const activeDice=dice.slice(0,Math.max(1,session.snapshot.dice.length));
    const diceBounds=()=>objectsBounds(activeDice);
    const marketBounds=()=>objectsBounds(marketCards);
    const fullTable=()=>objectsBounds([table.ground]);
    const coreTable=()=>objectsBounds([
      table.boardPrint,...activeDice,
      ...table.standees.filter(m=>m.visible),
    ]);
    if(kind==="inspect-card")
      return cardTargetBounds(cards.get(event.cardId))??marketBounds()??fullTable();
    if(kind==="inspect-monster")
      return standeeFaceBounds(event.playerId)??fullTable();
    if(kind==="inspect-book"){
      const page=event.bookView==="left"?tableRulebook.pages[0]:
        event.bookView==="right"?tableRulebook.pages[1]:null;
      return objectsBounds(page?[page]:[tableRulebook.group])??fullTable();
    }
    if(kind==="establish"){
      // Portrait composes the printed Tokyo board AND physical dice as its
      // scale reference. Peripheral inactive standees and the market live in
      // their own focused shots; including the whole 27-unit table here
      // would force the old distant, mostly empty mobile composition.
      return camera.aspect<.82?mergeBounds(
        objectsBounds([table.boardPrint]),diceBounds(),
      )??fullTable():fullTable();
    }
    if(kind==="roll"||kind==="dice-result")return diceBounds()??coreTable();
    if(kind==="multi-impact"){
      const targets=(event.targetIds??[]).map(standeeTargetBounds).filter(Boolean);
      // Frame all affected standees in one shot so Event damage remains
      // legible on narrow mobile screens instead of cutting to one victim.
      return mergeBounds(...targets)??coreTable();
    }
    if(kind==="market"){
      // The Cards preset frames all three market slots. A deliberate
      // selection or acquired-card event is the only single-card close-up.
      const requested=event.cardId??null;
      const card=cards.get(requested);
      return cardTargetBounds(card)??marketBounds()??fullTable();
    }
    if(kind==="tokyo-entry"||kind==="damage"||kind==="winner"){
      return standeeTargetBounds(event.playerId)??fullTable();
    }
    if(kind==="player"){
      const board=activeBoard();
      // The physical monster board is returned as {edge,front,counters},
      // not a THREE.Object3D. Passing that wrapper silently fell back to
      // the entire table and made the Player preset a distant overview.
      const parts=board?.mesh;
      const counters=Object.values(parts?.counters??{});
      return objectsBounds([
        parts?.edge,parts?.front,
        ...counters.flatMap(counter=>[counter.base,counter.top]),
      ])??fullTable();
    }
    return fullTable();
  }
  function planFor(kind,event={}){
    if(kind.startsWith("inspect-")){
      const type=kind.slice("inspect-".length);
      const face=type==="monster"?table.standees.find(item=>
        item.userData.monsterId===event.playerId)?.userData.faceAngle??0:0;
      return planDirectInspectShot(type,boundsForShot(kind,event),{
        aspect:camera.aspect,faceAngle:face,
      });
    }
    return planShot(kind,boundsForShot(kind,event),{aspect:camera.aspect});
  }
  function startCinematic(event,{immediate=false}={}){
    if(!event)return;
    const kind=event.kind;
    let end=planFor(kind,event);
    if(!end)return;
    userOrbit=false;
    manualGesture=false;
    lastFramedEvent={...event};
    const from=cameraPose();
    const reducedShot=immediate||reduced;
    let sequence;
    if(kind==="roll"){
      // Two motivated movements. Dolly down the row while dice tumble,
      // then arc up to a legible, physical result, with all eight when active.
      const legible=planFor("dice-result",event);
      sequence=[
        {kind:"roll-arc",from,to:end,duration:1.02,hold:.10},
        {kind:"dice-result",from:end,to:legible,duration:.78,hold:0},
      ];
      end=legible;
    }else{
      const duration=({
        establish:1.20,market:.82,"tokyo-entry":1.05,
        damage:.64,"multi-impact":.90,winner:1.55,"dice-result":.68,player:.75,
        "inspect-card":.78,"inspect-monster":.83,"inspect-book":.74,
      })[kind]??.82;
      // A wide reveal starts WITH an identifiable table, not offscreen.
      const entry=kind==="establish"&&shotHistory.length===0
        ?{...end,azimuth:end.azimuth-.24,distance:end.distance*1.10}
        :from;
      sequence=[{kind,from:entry,to:end,duration,hold:0}];
      if(kind==="establish"&&shotHistory.length===0){
        applyCameraPose(entry,true);
      }
    }
    director.start(sequence,{
      kind,subject:event.cardId??event.playerId??null,
      reducedMotion:reducedShot,
    });
    if(reducedShot)applyCameraPose(end,true);
    updateViewLabel(shotView(kind));
    shotHistory.push({kind,subjectId:event.cardId??event.playerId??null});
    if(shotHistory.length>16)shotHistory.shift();
    invalidate();
  }
  function syncFocusControls(){
    const box=document.querySelector("#focusControls");
    if(!box)return;
    const kind=focusedSubject?.kind??null;
    box.hidden=!kind;
    if(kind)document.body.dataset.inspectFocus=kind;
    else delete document.body.dataset.inspectFocus;
    const subjectLabel=document.querySelector("#focusSubjectLabel");
    if(subjectLabel){
      const subject=kind==="card"?
        neutralCardLabel(qaCardNumbers.get(focusedSubject.id),{
          pack:visualPack,language:getLanguage()})??cardMeta(focusedSubject.id)?.name:
        kind==="monster"?neutralSeatLabel(session.snapshot,focusedSubject.id,{
          pack:visualPack,language:getLanguage()}):null;
      subjectLabel.hidden=!subject;
      subjectLabel.textContent=subject?(kind==="card"?
        (getLanguage()==="vi"?"THẺ · ":"CARD · "):"MONSTER · ")+subject:"";
      subjectLabel.title=subject??"";
    }
    const cardFocused=kind==="card";
    const card=cardFocused?cards.get(focusedSubject.id):null;
    const flip=document.querySelector("#focusFlipButton");
    if(flip){
      flip.hidden=!cardFocused;
      flip.textContent=card?.userData.flipped?"MẶT TRƯỚC":"LẬT · F";
    }
    const buy=document.querySelector("#focusBuyButton");
    if(buy){
      buy.hidden=!cardFocused||session.snapshot.phase!=="buy"||selectedSlot===null;
      buy.disabled=!card||Boolean(document.querySelector("#buySelected")?.disabled);
    }
    const pageNumber=focusedSubject?.pageNumber??1;
    const pageLabel=document.querySelector("#focusBookPageLabel");
    if(pageLabel){
      pageLabel.hidden=kind!=="book";
      pageLabel.textContent=(getLanguage()==="en"?"PAGE ":"TRANG ")+pageNumber+" / 8";
    }
    for(const [id,disabled] of [
      ["focusBookPrevButton",pageNumber<=1],
      ["focusBookNextButton",pageNumber>=8],
    ]){
      const button=document.getElementById(id);
      if(button){button.hidden=kind!=="book";button.disabled=disabled;}
    }
    for(const id of ["focusBookZoomOutButton","focusBookZoomInButton"]){
      const button=document.getElementById(id);
      if(button)button.hidden=kind!=="book";
    }
  }
  function focusPhysicalAsset(kind,id=null,{pageNumber=1}={}){
    // A physical click only changes the camera. Never create a window,
    // block the match, dispatch gameplay, or replace the original artwork.
    let event;
    if(kind==="card"&&id&&cards.has(id)){
      event={kind:"inspect-card",cardId:id};
    }else if(kind==="monster"&&table.standees.some(item=>
      item.userData.monsterId===id&&item.visible)){
      event={kind:"inspect-monster",playerId:id};
    }else if(kind==="book"){
      if(!Number.isInteger(pageNumber)||pageNumber<1||pageNumber>8)return false;
      // The real page mesh changes texture, then the existing camera moves
      // square-on to that single printed page. No nested viewer is created.
      tableRulebook.showPage(pageNumber);
      event={kind:"inspect-book",bookView:pageNumber%2===1?"left":"right"};
    }else return false;
    focusedSubject={kind,id,...(kind==="book"?
      {bookView:event.bookView,pageNumber}:{})};
    startCinematic(event);
    syncFocusControls();
    return true;
  }
  function setCameraView(view="table",immediate=false,manual=true){
    if(!["table","dice","cards","player"].includes(view))return;
    focusedSubject=null;
    syncFocusControls();
    if(manual){
      director.cancel("manual-view");
      userOrbit=true;
      manualGesture=false;
      lastFramedEvent=null;
    }
    const kind={table:"establish",dice:"dice-result",
      cards:"market",player:"player"}[view];
    const target=planFor(kind);
    applyCameraPose(target,immediate);
    updateViewLabel(view);
  }
  function setStyle(next="table",immediate=false){
    if(!Object.hasOwn(STYLE,next))return;
    style=next;palette=STYLE[next];
    document.body.dataset.style=style;
    model.background=new THREE.Color(palette.sky);
    model.fog=new THREE.FogExp2(palette.sky,style==="noir"?.007:.01);
    table.setLightingStyle(next,palette);
    art.setStyle(next,palette);
    ambient.color.setHex(next==="noir"?0xffe5d2:0xb6c6c1);
    key.color.setHex(palette.key);
    fill.color.setHex(palette.fill);
    for(const die of dice)die.userData.marker.material.color.setHex(palette.accent);
    for(const button of document.querySelectorAll("[data-style-select]")){
      button.setAttribute("aria-pressed",String(button.dataset.styleSelect===style));
    }
    // Appearance changes must not replay an already committed game event.
    // Keep a user-adjusted view intact; reframe only scripted/preset views.
    if(!manualGesture){
      const event=lastFramedEvent;
      const kind=event?.kind==="roll"?"dice-result":event?.kind;
      if(kind){
        director.cancel("style-change");
        applyCameraPose(planFor(kind,event),true);
      }else setCameraView(cameraView,immediate,false);
    }
    highlightSelection();
    invalidate();
  }

  function syncGame({before=null,action=null,presentationLive=true}={}){
    const state=session.snapshot;
    focusedSubject=null;
    syncFocusControls();
    // A saved match/reconnected authority must render the current state
    // and complete public history, but never replay previous one-shot
    // card/defense VFX, victory sounds or old dice spin on cold attach.
    const playTransient=Boolean(before&&(!online||presentationLive));
    const events=playTransient?mapPresentationEvents(before,state,action):[];
    updateCards();
    table.updatePlayers(state.players);
    syncActorMarker();
    art.sync(state,before,action);
    fx.handle(events);
    audio.handle(events);
    if(playTransient)audio.handleAction(action);
    const spin=[];
    if(playTransient&&action?.type==="roll"){
      for(let i=0;i<state.dice.length;i++){
        if(!before||before.rollCount===0||!before.held[i])spin.push(i);
      }
    }else if(playTransient&&action?.type==="specialReroll"){
      for(const index of action.indices??[])if(Number.isInteger(index))spin.push(index);
    }else if(playTransient&&action?.type==="choose"){
      spin.push(...catEyesSpinIndices(before,state,action));
    }
    updateDice(state,spin);
    const event=classifyShotEvent(before,state,action);
    if(event)startCinematic(event);
    if(!before||(online&&!presentationLive&&
      before?.publicTimeline?.lastSeq!==state.publicTimeline?.lastSeq)){
      // Initial hotseat save rehydration / first room attachment: the
      // authoritative S6 log already contains prior purchases, HP/VP
      // changes and Tokyo events. Populate the on-demand history without
      // replaying stale transient animations or committing any action.
      const recovered=hud?.restoreFeedback(state)??0;
      if(!recovered)hud?.pushFeedback(null,state);
    }else if(!online||presentationLive)hud?.pushFeedback(before,state);
    hud?.render(state);
    updateVictory(state);
    invalidate();
    return state;
  }
  function doAction(action){
    const previous=session.snapshot;
    if(online){
      if(!online.canAct(action)){
        showNotice("Chưa đến lượt ghế này, đang chờ hoặc mất kết nối");
        return Promise.reject(new Error("Hành động chưa được phép cho ghế này"));
      }
      return online.send(action).catch(error=>{
        showNotice("Máy chủ từ chối: "+error.message);
        hud?.render(session.snapshot);
        throw error;
      });
    }
    try{
      verifySaveOwner();
      session.dispatch(action);
      // In official mode, each starting Evolution is chosen by its owner.
      // The final choice opens the first-player contest on this same action.
      autoResolveFirstPlayerContest(session);
      advanceRoutineChoices(session,{autoDiceGroups:!officialRules});
      const next=syncGame({before:previous,action});
      persistSession();
      return next;
    }catch(error){
      showNotice(error.message);
      hud?.render(session.snapshot);
      throw error;
    }
  }
  function resetSession(nextCount=seats){
    if(online){
      showNotice("Phòng online được lưu tại máy chủ. Về menu tạo phòng mới để bắt đầu trận khác.");
      return session.snapshot;
    }
    // Standee/board geometry is built for the selected roster. A new roster
    // requires recreating that geometry instead of reusing S4's old seats.
    if(safePlayers(Number(nextCount))!==seats){
      const url=new URL(window.location.href);
      url.searchParams.set("players",String(safePlayers(Number(nextCount))));
      url.searchParams.delete("resume");
      url.searchParams.set("new","1");
      window.location.assign(url);
      return null;
    }
    // Re-create the seeded session for repeatable QA fixtures; normal play
    // continues to use the session's own authoritative reset method.
    qaSeed===null?session.reset():
      (session=createSession({...sessionOptions,random:seeded(qaSeed)})).snapshot;
    if(!officialRules)autoAssignStartingEvolution(session);
    autoResolveFirstPlayerContest(session);
    advanceRoutineChoices(session,{autoDiceGroups:!officialRules});
    const ready=session.snapshot;
    fx.reset();
    audio.reset();
    focusedSubject=null;
    syncFocusControls();
    selectedSlot=null;selectedCardId=null;
    for(const group of cards.values())group.userData.flipped=false;
    updateCards(true);
    table.updatePlayers(ready.players);
    syncActorMarker();
    art.sync(ready);
    updateDice(ready);
    director.cancel("new-game");
    lastFramedEvent=null;
    userOrbit=false;
    manualGesture=false;
    setCameraView("table",true,false);
    hud?.resetFeedback();
    hud?.pushFeedback(null,ready);
    hud?.render(ready);
    updateVictory(ready);
    invalidate();
    // A deliberate new match always gets a new local identity.
    saveId=newSessionId();saveRevision=0;saveConflict=false;
    if(persistEnabled)saveDisabled=false;
    persistSession({replace:true});
    return ready;
  }

  const clock=new THREE.Clock();
  const pointer=new THREE.Vector2();
  const raycaster=new THREE.Raycaster();
  let elapsed=0;
  let dragStart=null,dragging=false;
  function cancelForGesture(reason){
    director.cancel(reason);
    lastFramedEvent=null;
    userOrbit=true;
    manualGesture=true;
    // A physical gesture begins at the current rendered pose, not the
    // destination of a still-running scripted shot.
    targetAzimuth=azimuth;
    targetElevation=elevation;
    targetDistance=distance;
    targetCenter.copy(center);
    targetFov=camera.fov;
  }
  function adjustCamera(action){
    if(action==="reset"){setCameraView("table",reduced);return true;}
    const moves=["pan-left","pan-right","pan-up","pan-down",
      "orbit-left","orbit-right","orbit-up","orbit-down","zoom-in","zoom-out"];
    if(!moves.includes(action))return false;
    if(!manualGesture||director.active)cancelForGesture("manual-controls");
    const horizontal=new THREE.Vector3(
      Math.cos(targetAzimuth),0,-Math.sin(targetAzimuth));
    const vertical=new THREE.Vector3(
      -Math.sin(targetAzimuth)*Math.sin(targetElevation),
      Math.cos(targetElevation),
      -Math.cos(targetAzimuth)*Math.sin(targetElevation));
    const step=THREE.MathUtils.clamp(
      2*targetDistance*Math.tan(targetFov*Math.PI/360)*.12,.6,4.8);
    switch(action){
      case "pan-left":targetCenter.addScaledVector(horizontal,-step);break;
      case "pan-right":targetCenter.addScaledVector(horizontal,step);break;
      case "pan-up":targetCenter.addScaledVector(vertical,step);break;
      case "pan-down":targetCenter.addScaledVector(vertical,-step);break;
      case "orbit-left":targetAzimuth-=.16;break;
      case "orbit-right":targetAzimuth+=.16;break;
      case "orbit-up":
        targetElevation=THREE.MathUtils.clamp(targetElevation+.13,.24,1.3);break;
      case "orbit-down":
        targetElevation=THREE.MathUtils.clamp(targetElevation-.13,.24,1.3);break;
      case "zoom-in":targetDistance=THREE.MathUtils.clamp(
        targetDistance*(focusedSubject?.kind==="book"?.73:.86),
        focusedSubject?.kind==="book"?.55:
          cameraView==="table"?11:5.7,
        cameraView==="table"?100:52);break;
      case "zoom-out":targetDistance=THREE.MathUtils.clamp(
        targetDistance*(focusedSubject?.kind==="book"?1.37:1.16),
        focusedSubject?.kind==="book"?.55:
          cameraView==="table"?11:5.7,
        cameraView==="table"?100:52);break;
    }
    invalidate();
    return true;
  }
  const hoverHint=document.querySelector("#tabletopHoverHint");
  function actionableHits(event){
    const rect=renderer.domElement.getBoundingClientRect();
    if(rect.width<=0||rect.height<=0)return [];
    pointer.x=(event.clientX-rect.left)/rect.width*2-1;
    pointer.y=-(event.clientY-rect.top)/rect.height*2+1;
    raycaster.setFromCamera(pointer,camera);
    // All eight meshes are present, but only those backed by the active
    // S6 dice array and a legal 'hold' window may dispatch an action.
    const visibleStandees=table.standees.flatMap(standee=>
      standee.children.filter(child=>child.visible));
    return raycaster.intersectObjects(
      [...dicePickables,...cardPickables,
        ...tableRulebook.pickables,...visibleStandees],true);
  }
  function hideHover(){
    if(hoverHint)hoverHint.hidden=true;
    renderer.domElement.classList.remove("is-actionable");
  }
  function hoverKind(mesh){
    if(tableRulebook.pickables.includes(mesh))return "book";
    let parent=mesh;
    while(parent&&!parent.userData?.monsterId)parent=parent.parent;
    if(parent?.userData?.monsterId)return "monster";
    if(mesh.userData.dieIndex!==undefined&&mesh.userData.pickable)return "die";
    if(mesh.userData.cardId&&cards.has(mesh.userData.cardId))return "card";
    return null;
  }
  function updateHover(event){
    if(event.pointerType!=="mouse"||event.buttons||focusedSubject||
       document.querySelector("dialog[open]")){
      hideHover();return;
    }
    const kind=actionableHits(event).map(hit=>hoverKind(hit.object)).find(Boolean);
    if(!kind){hideHover();return;}
    renderer.domElement.classList.add("is-actionable");
    if(!hoverHint)return;
    const labels=getLanguage()==="vi"?{
      book:"NHẤP · ĐỌC SÁCH",monster:"NHẤP · XEM MONSTER",
      card:"NHẤP · XEM THẺ",die:"NHẤP · GIỮ XÚC XẮC",
    }:{
      book:"CLICK · READ RULES",monster:"CLICK · INSPECT MONSTER",
      card:"CLICK · INSPECT CARD",die:"CLICK · HOLD DIE",
    };
    hoverHint.textContent=labels[kind];
    hoverHint.style.left=Math.max(88,Math.min(window.innerWidth-88,event.clientX))+"px";
    hoverHint.style.top=Math.max(42,event.clientY-14)+"px";
    hoverHint.hidden=false;
  }
  function pick(event){
    hideHover();
    const intersections=actionableHits(event);
    for(const hit of intersections){
      const mesh=hit.object;
      if(tableRulebook.pickables.includes(mesh)){
        focusPhysicalAsset("book",null,{
          pageNumber:mesh.userData.pageNumber??1,
        });
        return;
      }
      let monsterTarget=mesh;
      while(monsterTarget&&!monsterTarget.userData?.monsterId)
        monsterTarget=monsterTarget.parent;
      if(monsterTarget?.userData?.monsterId){
        focusPhysicalAsset("monster",monsterTarget.userData.monsterId);
        return;
      }
      if(mesh.userData.dieIndex!==undefined){
        const index=mesh.userData.dieIndex;
        if(!mesh.userData.pickable)return;
        // Physical dice use the same 350ms guard and legality check as HUD.
        hud?.invoke({type:"hold",actorId:session.activeId,index});
        return;
      }
      const id=mesh.userData.cardId;
      if(!id||!cards.has(id))continue;
      const group=cards.get(id);
      selectCard(id,group.userData.slot);
      hud?.showSelection();
      return;
    }
  }
  function bindPicking(){
    const dom=renderer.domElement;
    dom.style.touchAction="none";
    dom.addEventListener("contextmenu",event=>event.preventDefault());
    dom.addEventListener("pointerdown",event=>{
      if(![0,1,2].includes(event.button))return;
      hideHover();
      dragStart={x:event.clientX,y:event.clientY,
        az:azimuth,el:elevation,origin:center.clone(),
        button:event.button};
      dragging=false;
      try{dom.setPointerCapture(event.pointerId);}catch{/* obsolete pointer */}
    });
    dom.addEventListener("pointermove",event=>{
      if(!dragStart){updateHover(event);return;}
      let dx=event.clientX-dragStart.x,dy=event.clientY-dragStart.y;
      if(!dragging&&Math.abs(dx)+Math.abs(dy)>7){
        dragging=true;
        cancelForGesture(dragStart.button===0&&focusedSubject?.kind!=="book"
          ?"manual-orbit":"manual-pan");
        // Rebase the first movement to eliminate the jump at the threshold.
        dragStart={...dragStart,x:event.clientX,y:event.clientY,
          az:azimuth,el:elevation,origin:center.clone()};
        dx=0;dy=0;
      }
      if(dragging){
        // One-finger drag should SLIDE the enlarged printed paper while
        // reading. Rotating a nearly top-down book makes text unreadable.
        // Ordinary tabletop/card gestures retain their original orbit.
        if(dragStart.button===0&&focusedSubject?.kind!=="book"){
          targetAzimuth=dragStart.az-dx*.0049;
          targetElevation=THREE.MathUtils.clamp(dragStart.el+dy*.0039,.24,1.3);
        }else{
          const worldPerPx=2*distance*Math.tan(camera.fov*Math.PI/360)/
            Math.max(1,dom.getBoundingClientRect().height);
          const right=new THREE.Vector3(Math.cos(azimuth),0,-Math.sin(azimuth));
          const up=new THREE.Vector3(
            -Math.sin(azimuth)*Math.sin(elevation),Math.cos(elevation),
            -Math.cos(azimuth)*Math.sin(elevation));
          targetCenter.copy(dragStart.origin)
            .addScaledVector(right,-dx*worldPerPx)
            .addScaledVector(up,dy*worldPerPx);
        }
        dom.classList.add("is-dragging");
        invalidate();
      }
    });
    dom.addEventListener("pointerup",event=>{
      if(dragStart&&!dragging&&dragStart.button===0)pick(event);
      dom.classList.remove("is-dragging");
      dragStart=null;dragging=false;
    });
    dom.addEventListener("pointercancel",()=>{
      hideHover();
      dom.classList.remove("is-dragging");
      dragStart=null;dragging=false;
    });
    dom.addEventListener("pointerleave",hideHover);
    dom.addEventListener("wheel",event=>{
      event.preventDefault();
      if(!manualGesture||director.active)cancelForGesture("manual-zoom");
      const min=focusedSubject?.kind==="book"?.55:
        cameraView==="table"?11:5.7;
      const max=cameraView==="table"?100:52;
      targetDistance=THREE.MathUtils.clamp(
        targetDistance+event.deltaY*.016,min,max);
      invalidate();
    },{passive:false});
  }

  function resize(){
    const width=Math.max(1,canvasRoot.clientWidth);
    const height=Math.max(1,canvasRoot.clientHeight);
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
    renderer.setSize(width,height,false);
    if(!manualGesture){
      if(lastFramedEvent){
        // Resize reaches the current beat's final composition once; no
        // duplicate shot, no fresh game event, and no automatic camera jump.
        director.cancel("viewport-resize");
        const kind=lastFramedEvent.kind==="roll"
          ?"dice-result":lastFramedEvent.kind;
        applyCameraPose(planFor(kind,lastFramedEvent),true);
      }else setCameraView(cameraView,true,false);
    }
    invalidate();
  }
  const displaced=(a,b,epsilon=.0001)=>a.distanceToSquared(b)>epsilon;
  function animationPending(cameraDestination){
    if(reduced)return false;
    if(director.active||art.pending||fx.pending)return true;
    if(Math.abs(azimuth-targetAzimuth)>.001||
       Math.abs(elevation-targetElevation)>.001||
       Math.abs(distance-targetDistance)>.015||
       Math.abs(camera.fov-targetFov)>.04||
       displaced(center,targetCenter)||
       displaced(camera.position,cameraDestination))return true;
    for(const group of cards.values()){
      const u=group.userData;
      if(u.travel||displaced(group.position,u.targetPosition)||
         Math.abs(group.scale.x-u.targetScale)>.002||
         Math.abs(group.rotation.x-u.targetRotation.x)>.002||
         Math.abs(group.rotation.y-u.targetRotation.y)>.002||
         Math.abs(group.rotation.z-u.targetRotation.z)>.002)return true;
    }
    if(dice.some(die=>die.userData.motion))return true;
    if(table.standees.some(standee=>standee.userData.target&&
       displaced(standee.position,standee.userData.target)))return true;
    // Physical-table's visible Energy cubes move independently of the
    // standees and cards. The same renderer must finish those motions.
    if(table.tokens.some(token=>token.userData.target&&
       displaced(token.position,token.userData.target)))return true;
    return false;
  }
  function renderFrame(){
    frameHandle=0;
    if(!canvasRoot.isConnected||contextLost||document.hidden)return;
    frameDirty=false;
    // Match animation progress to actual slow frames without allowing a
    // backgrounded tab to advance by several seconds in one render.
    const dt=Math.min(clock.getDelta(),.085);
    elapsed+=dt;
    const scripted=director.sample(dt,{reducedMotion:reduced});
    const lerp=reduced?1:1-Math.exp(-7.2*dt);
    if(scripted){
      // Director supplies an exact eased orbit/dolly pose. Do not apply a
      // second exponential lag to it or the film's start/end frames drift.
      azimuth=targetAzimuth=scripted.azimuth;
      elevation=targetElevation=scripted.elevation;
      distance=targetDistance=scripted.distance;
      center.fromArray(scripted.center);
      targetCenter.copy(center);
      targetFov=scripted.fov;
    }else{
      azimuth=THREE.MathUtils.lerp(azimuth,targetAzimuth,lerp);
      elevation=THREE.MathUtils.lerp(elevation,targetElevation,lerp);
      distance=THREE.MathUtils.lerp(distance,targetDistance,lerp);
      center.lerp(targetCenter,lerp);
    }
    const nextFov=scripted?scripted.fov:
      THREE.MathUtils.lerp(camera.fov,targetFov,lerp);
    if(Math.abs(camera.fov-nextFov)>.0001){
      camera.fov=nextFov;
      camera.updateProjectionMatrix();
    }
    const target=new THREE.Vector3(
      center.x+Math.sin(azimuth)*Math.cos(elevation)*distance,
      center.y+Math.sin(elevation)*distance,
      center.z+Math.cos(azimuth)*Math.cos(elevation)*distance,
    );
    if(scripted)camera.position.copy(target);
    else camera.position.lerp(target,lerp);
    camera.lookAt(center);
    for(const group of cards.values()){
      const u=group.userData;
      const travel=u.travel;
      if(travel&&!reduced){
        const t=THREE.MathUtils.clamp((elapsed-travel.start)/.7,0,1);
        const ease=THREE.MathUtils.smoothstep(t,0,1);
        group.position.lerpVectors(travel.from,u.targetPosition,ease);
        group.position.y+=Math.sin(Math.PI*t)*.75;
        group.scale.setScalar(THREE.MathUtils.lerp(travel.scale,u.targetScale,ease));
        group.rotation.set(
          THREE.MathUtils.lerp(travel.rotation.x,u.targetRotation.x,ease),
          THREE.MathUtils.lerp(travel.rotation.y,u.targetRotation.y,ease),
          THREE.MathUtils.lerp(travel.rotation.z,u.targetRotation.z,ease),
        );
        if(t>=1)u.travel=null;
      }else{
        u.travel=null;
        const step=reduced?1:lerp*.9;
        group.position.lerp(u.targetPosition,step);
        group.rotation.x=THREE.MathUtils.lerp(group.rotation.x,u.targetRotation.x,step);
        group.rotation.y=THREE.MathUtils.lerp(group.rotation.y,u.targetRotation.y,step);
        group.rotation.z=THREE.MathUtils.lerp(group.rotation.z,u.targetRotation.z,step);
        group.scale.setScalar(THREE.MathUtils.lerp(group.scale.x,u.targetScale,step));
        // Raise the physical slab while flipping, so it never rotates
        // through the wooden table. The original position is restored.
        const lift=Math.max(0,Math.sin(group.rotation.x+Math.PI/2))*
          u.height*u.targetScale*.53;
        group.position.y=THREE.MathUtils.lerp(group.position.y,
          u.targetPosition.y+lift,step);
      }
    }
    for(const die of dice)if(die.userData.motion)animateDie(die,elapsed,reduced);
    table.tick(dt,reduced);
    art.tick(dt,reduced);
    fx.tick(dt);
    renderer.render(model,camera);
    renderedFrames++;
    lastRenderTime=performance.now();
    lastRenderCalls=renderer.info.render.calls;
    // No perpetual RAF when nothing changes. A new game action, camera
    // gesture, asynchronous image or visibility restore calls invalidate().
    if(animationPending(target))invalidate();
  }

  // HUD handles every DOM game action and modal; no duplicated gameplay
  // controls, S4 click listeners or custom engine decisions are registered.
  hud=createHud({
    getState:()=>session.snapshot,
    dispatch:action=>doAction(action),
    selectCard:(id,slot)=>selectCard(id,slot),
    getSelection,
    onFlipCard:mode=>flipSelectedCard(mode),
    onReset:count=>resetSession(count),
    onCamera:view=>setCameraView(view),
    onCameraAdjust:action=>adjustCamera(action),
    onStyle:next=>setStyle(next),
    onInspectMonster:id=>focusPhysicalAsset("monster",id),
    onFocusCard:id=>cards.has(id)&&selectCard(id).id===id,
  });
  if(!hud||typeof hud.bind!=="function"||typeof hud.render!=="function")
    throw new TypeError("S7 HUD must provide bind() and render(state)");
  document.body.dataset.players=String(seats);
  if(online){
    document.body.dataset.online="true";
    const bar=document.querySelector("#onlineRoomBar");
    if(bar){
      bar.hidden=false;
      const code=document.querySelector("#onlineRoomCode");
      if(code)code.textContent=online.code;
    }
    const save=document.querySelector("#sessionSaveSettings");
    if(save){
      save.querySelector(".session-save-actions")?.setAttribute("hidden","");
      const hint=save.querySelector(".s7-hint");
      if(hint)hint.textContent="Máy chủ tự lưu mỗi hành động hợp lệ. Phiên có thể tiếp tục từ máy khác nếu giữ token ghế; token không nằm trong link mời.";
    }
    document.querySelector("#newGameButton")?.setAttribute("hidden","");
    document.querySelector("#playerCountSelect")?.setAttribute("disabled","");
    document.querySelector("#gameRulesSelect")?.setAttribute("disabled","");
    document.querySelector("#twoPlayerTokyoSelect")?.setAttribute("disabled","");
  }
  document.body.dataset.expandedRoster=String(seats>3);
  hud.bind();
  document.querySelector("#focusReturnButton")?.addEventListener("click",()=>{
    setCameraView("table");
  });
  document.querySelector("#focusFlipButton")?.addEventListener("click",()=>{
    flipSelectedCard();
    hud?.render(session.snapshot);
    syncFocusControls();
  });
  document.querySelector("#focusBuyButton")?.addEventListener("click",()=>{
    const button=document.querySelector("#buySelected");
    if(button&&!button.disabled)button.click();
  });
  for(const [id,step] of [["focusBookPrevButton",-1],["focusBookNextButton",1]])
    document.getElementById(id)?.addEventListener("click",()=>{
      if(focusedSubject?.kind!=="book")return;
      const pageNumber=focusedSubject.pageNumber+step;
      if(pageNumber>=1&&pageNumber<=8)
        focusPhysicalAsset("book",null,{pageNumber});
    });
  document.querySelector("#focusBookZoomOutButton")?.addEventListener(
    "click",()=>{if(focusedSubject?.kind==="book")adjustCamera("zoom-out");});
  document.querySelector("#focusBookZoomInButton")?.addEventListener(
    "click",()=>{if(focusedSubject?.kind==="book")adjustCamera("zoom-in");});
  bindLanguageControls();
  window.addEventListener("s7:languagechange",()=>{
    tableRulebook.setLanguage(getLanguage());
    for(const group of cards.values())updateCardTexture(group);
    syncFocusControls();
    invalidate();
  });
  const soundToggle=document.querySelector("#soundToggle");
  if(soundToggle){
    soundToggle.addEventListener("click",async()=>{
      const enable=soundToggle.getAttribute("aria-pressed")!=="true";
      if(enable){
        if(!await audio.unlockFromGesture()){
          showNotice("Trình duyệt chưa cho phép phát âm thanh");
          return;
        }
        audio.setMuted(false);
        audio.play("hold");
      }else audio.setMuted(true);
      soundToggle.setAttribute("aria-pressed",String(enable));
      soundToggle.textContent=enable?"ÂM THANH: BẬT":"ÂM THANH: TẮT";
      localizeDocument();
    });
  }
  document.querySelector("#victoryNewGame")?.addEventListener("click",()=>{
    if(online){
      // Online authority owns the finished room: a local reset would not
      // create a new match. One click must return to lobby creation instead
      // of forcing players through an extra notice and menu interaction.
      const home=document.querySelector("#victoryHomeLink");
      window.location.assign(home?.href??new URL("../../../index.html",
        window.location.href).href);
      return;
    }
    resetSession(seats);
  });
  const saveNowButton=document.querySelector("#saveGameButton");
  saveNowButton?.addEventListener("click",()=>{
    if(!persistEnabled)return showNotice("Không lưu phiên trong chế độ kiểm thử QA");
    if(saveDisabled){
      saveId=newSessionId();saveRevision=0;saveConflict=false;saveDisabled=false;
      if(persistSession({replace:true}))showNotice("Đã bật lưu tự động trên máy");
      return;
    }
    if(saveConflict)return showNotice("Bản lưu đang được sử dụng ở tab khác");
    if(persistSession())showNotice("Đã lưu trạng thái hiện tại");
  });
  document.querySelector("#exportGameButton")?.addEventListener("click",()=>{
    try{
      const json=encodeSave(session.snapshot,{id:saveId,revision:Math.max(1,saveRevision)});
      const blob=new Blob([json],{type:"application/json;charset=utf-8"});
      const url=URL.createObjectURL(blob);
      const link=document.createElement("a");
      link.href=url;link.download=`kot-godzilla-turn-${session.snapshot.turn}.json`;
      document.body.append(link);link.click();link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      showNotice("Đã xuất bản lưu JSON");
    }catch(error){showNotice("Không thể xuất ván: "+error.message);}
  });
  const importFileInput=document.querySelector("#importGameInput");
  document.querySelector("#importGameButton")?.addEventListener("click",()=>{
    if(!persistEnabled)return showNotice("Không nhập bản lưu trong chế độ kiểm thử QA");
    importFileInput?.click();
  });
  importFileInput?.addEventListener("change",async()=>{
    const file=importFileInput.files?.[0];
    importFileInput.value="";
    if(!file)return;
    try{
      if(!persistEnabled)throw new Error("Chế độ QA không nhận bản lưu");
      if(file.size>MAX_SAVE_LENGTH)throw new Error("Tệp vượt quá giới hạn 3 MB");
      const parsed=decodeSave(await file.text());
      createSession({snapshot:parsed.snapshot}); // Full S6 runtime validation.
      if(!storage)throw new Error("Không có bộ nhớ trình duyệt");
      writeSave(storage,parsed.snapshot,{id:newSessionId(),replace:true});
      window.location.assign("./index.html?resume=1&lang="+getLanguage());
    }catch(error){showNotice("Không thể nhập ván: "+error.message);}
  });
  document.querySelector("#deleteGameButton")?.addEventListener("click",()=>{
    if(!persistEnabled)return;
    try{
      removeSave(storage,{id:saveId,revision:saveRevision});
      saveDisabled=true;
      const currentUrl=new URL(window.location.href);
      currentUrl.searchParams.delete("resume");
      window.history.replaceState(null,"",currentUrl);
      saveStatus("Đã xóa bản lưu · ván hiện tại chưa tự lưu","paused");
      showNotice("Bản lưu đã xóa. Ván hiện tại vẫn chơi được.");
    }catch(error){showNotice("Không thể xóa bản lưu: "+error.message);}
  });
  window.addEventListener("storage",event=>{
    if(event.key!==SESSION_KEY||saveDisabled)return;
    try{
      const remote=readSave(storage);
      if(!remote||remote.id!==saveId||remote.revision!==saveRevision){
        saveConflict=true;
        saveStatus("Ván đã thay đổi ở tab khác · về menu để tiếp tục","error");
      }
    }catch{
      saveConflict=true;
      saveStatus("Bản lưu đã thay đổi hoặc không hợp lệ","error");
    }
  });
  syncGame();
  if(online){
    function renderOnlineStatus(status,info){
      if(!info)return;
      const host=document.querySelector("#onlineRoomBar");
      if(!host)return;
      host.dataset.status=status??"offline";
      document.body.dataset.onlineLocked=String(status!=="playing");
      const me=info.snapshot?.players?.[info.seat];
      const onlineSeats=info.players.filter(player=>player.connected).length;
      const label=status==="waiting"?
        `Đang chờ ${info.playerCount-info.joined} ghế tham gia`:
        status==="offline"?"Mất kết nối · tự kết nối lại":
        status==="revoked"?"Quyền ghế đã bị thu hồi · quay lại menu":
        status==="expired"?"Phòng đã hết hạn hoặc đóng":
        status==="finished"?"Trận đấu đã kết thúc":
        `${me?neutralSeatLabel(info.snapshot,me.id,{
          pack:visualPack,language:getLanguage()}):"Ghế"} · ${onlineSeats}/${info.playerCount} đang kết nối`+
          (online.transport==="polling"?" · HTTP dự phòng (SSE gián đoạn)":"")+
          (info.activeSeatTimedOut?" · Lượt quá 2 phút (không tự bỏ lượt)":"");
      const text=document.querySelector("#onlineRoomStatus");
      if(text){
        text.textContent=label;text.title=label;
        text.dataset.transport=online.transport;
      }
      const seat=document.querySelector("#onlineSeatLabel");
      if(seat)seat.textContent=`GHẾ ${info.seat+1} / ${info.playerCount}`;
      const cancel=document.querySelector("#onlineCancelRoomButton");
      if(cancel)cancel.hidden=!(status==="waiting"&&info.seat===0);
      const recover=document.querySelector("#onlineRecoverSeatButton");
      if(recover)recover.hidden=status!=="revoked";
      const rotate=document.querySelector("#onlineRotateTokenButton");
      if(rotate)rotate.disabled=["revoked","expired","offline"].includes(status);
      const backup=document.querySelector("#onlineRecoveryBackupButton");
      if(backup)backup.disabled=["revoked","expired","offline"].includes(status);
      saveStatus("Máy chủ đã lưu · Revision "+info.revision,
        status==="offline"?"error":"ready");
    }
    online.onStatus=renderOnlineStatus;
    online.onUpdate=(info,before,action,meta)=>{
      if(info?.revision===undefined)return;
      syncGame({before,action,presentationLive:meta?.liveCommit===true});
      renderOnlineStatus(info.status,info);
    };
    document.querySelector("#onlineReconnectButton")?.addEventListener("click",()=>{
      online.refresh().catch(error=>showNotice("Chưa kết nối: "+error.message));
    });
    const navigateToLobby=(mode="resume")=>{
      const url=onlineLobbyUrl(window.location.href,{
        mode,code:online.code,seat:online.seat});
      window.location.assign(url.href);
    };
    document.querySelector("#onlineReturnToLobbyButton")?.addEventListener("click",()=>{
      navigateToLobby();
    });
    document.querySelector("#onlineRecoverSeatButton")?.addEventListener("click",()=>{
      navigateToLobby("recover");
    });
    document.querySelector("#onlineRotateTokenButton")?.addEventListener("click",async()=>{
      try{await online.rotateToken();showNotice("Đã đổi quyền ghế. Token cũ không còn hiệu lực.");}
      catch(error){showNotice("Không thể đổi khóa ghế: "+error.message);}
    });
    const backupButton=document.querySelector("#onlineRecoveryBackupButton");
    const backupDialog=document.querySelector("#onlineRecoveryDialog");
    const backupOutput=document.querySelector("#onlineRecoverySecret");
    const backupNotice=document.querySelector("#onlineRecoveryNotice");
    const backupPending=()=>pendingRecoveryForDisplay(online.code,window.sessionStorage);
    if(backupButton){
      if(backupPending())backupButton.textContent="LƯU MÃ KHÔI PHỤC";
      backupButton.addEventListener("click",async()=>{
        try{
          let secret=backupPending();
          // S20 rooms and old sessions may have a valid seat bearer but no
          // issued recovery proof. Provision one only after authentication.
          if(!secret)secret=(await online.issueRecoveryKey()).recoveryKey;
          document.querySelector("#onlineRecoveryCode").textContent=online.code;
          document.querySelector("#onlineRecoverySeat").textContent=String(online.seat+1);
          backupOutput.textContent=secret;
          backupNotice.textContent="Lưu mã ngoài trình duyệt. Không chia sẻ công khai.";
          backupDialog.showModal();
        }catch(error){showNotice("Không tạo được mã dự phòng: "+error.message);}
      });
    }
    document.querySelector("#onlineRecoveryCopy")?.addEventListener("click",async()=>{
      try{
        await navigator.clipboard.writeText(backupOutput.textContent);
        backupNotice.textContent="Đã sao chép. Lưu vào nơi riêng tư, không gửi người khác.";
      }catch{
        backupNotice.textContent="Không truy cập được clipboard. Có thể tự chọn và sao chép mã hiển thị.";
      }
    });
    function closeBackup(){
      backupOutput.textContent="";
      clearPendingRecovery(online.code,window.sessionStorage);
      backupButton.textContent="MÃ DỰ PHÒNG";
      backupDialog.close();
    }
    document.querySelector("#onlineRecoveryDone")?.addEventListener("click",closeBackup);
    backupDialog?.addEventListener("close",()=>{
      backupOutput.textContent="";
      clearPendingRecovery(online.code,window.sessionStorage);
      if(backupButton)backupButton.textContent="MÃ DỰ PHÒNG";
    });
    document.querySelector("#onlineCancelRoomButton")?.addEventListener("click",async()=>{
      try{
        await online.cancelWaitingRoom();
        window.location.assign(new URL("../../../index.html",import.meta.url));
      }catch(error){showNotice("Không thể hủy phòng: "+error.message);}
    });
    document.querySelector("#onlineInviteButton")?.addEventListener("click",async()=>{
      const link=new URL("../../../index.html",import.meta.url);
      link.searchParams.set("join",online.code);
      try{await navigator.clipboard.writeText(link.href);
        showNotice("Đã sao chép link mời, không kèm quyền ghế");
      }catch{showNotice("Mã phòng: "+online.code);}
    });
    renderOnlineStatus(online.room.status,online.room);
    window.addEventListener("pagehide",()=>online.close(),{once:true});
  }
  if(persistEnabled&&storage){
    if(restoredSave)saveStatus(`Đã khôi phục · Lượt ${restoredSave.summary.turn}`);
    else if(persistSession({replace:true})&&params.get("new")==="1"){
      // Clearing the one-shot fresh-start intent makes browser reload a resume.
      const currentUrl=new URL(window.location.href);
      currentUrl.searchParams.delete("new");
      window.history.replaceState(null,"",currentUrl);
    }
  }else if(!online)saveStatus(persistEnabled?"Bộ nhớ không khả dụng · chỉ chơi tạm":
    "Chế độ QA · không ghi vào bản lưu","paused");
  localizeDocument();
  setStyle(style,true);
  bindPicking();
  resize();
  window.addEventListener("resize",resize,{passive:true});
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden){
      if(frameHandle)window.cancelAnimationFrame(frameHandle);
      frameHandle=0;
    }else{
      // Discard tab-suspension wall time. Resume at the physical animation
      // state that was actually last rendered, not a fabricated time jump.
      clock.getDelta();
      invalidate();
    }
  });
  motionPreference.addEventListener("change",event=>{
    reduced=event.matches;
    fx.setReducedMotion(reduced);
    if(reduced){
      // A live OS preference change must not leave half-tumbled dice or
      // perpetually interpolating physical tokens.
      for(const die of dice)settleDie(die);
      layoutCards(true);
      table.tick(0,true);
      const finalShot=director.sample(0,{reducedMotion:true});
      if(finalShot)applyCameraPose(finalShot,true);
      azimuth=targetAzimuth;
      elevation=targetElevation;
      distance=targetDistance;
      center.copy(targetCenter);
    }
    invalidate();
  });
  // Online QA cannot use the S6 seed/snapshot inspector; that would expose
  // the owner's entire projected private zones to an arbitrary test script.
  // This separately named, strictly read-only *presentation* probe exports
  // only local counts and generic FX kinds. No cards, player names, room
  // invites, bearer tokens, authority actions or mutable scene references.
  if(online&&params.get("presentationProbe")==="1"){
    Object.defineProperty(window,"__s7PresentationProbe",{
      configurable:false,
      value:()=>Object.freeze({
        fx:Object.freeze({
          spawned:fx.getDiagnostics().spawned,
          skipped:fx.getDiagnostics().skipped,
          recentEffects:Object.freeze(fx.getDiagnostics().recentEffects
            .map(e=>Object.freeze({kind:e.kind}))),
        }),
        audio:Object.freeze({played:audio.getDiagnostics().played}),
        diceMoving:Object.freeze(dice.map(d=>Boolean(d.userData.motion))),
        reducedMotion:reduced,
      }),
    });
  }
  if(params.get("qa")==="1"){
    const screenPoint=world=>{
      if(!world)return null;
      const point=world.clone().project(camera);
      const rect=renderer.domElement.getBoundingClientRect();
      return {
        x:rect.left+(point.x+1)*rect.width/2,
        y:rect.top+(1-point.y)*rect.height/2,
        inside:Math.abs(point.x)<=1&&Math.abs(point.y)<=1&&point.z<1,
      };
    };
    // Inspection ONLY: no game object, setters, mutable references or
    // dispatch methods are exposed. Source assets and live geometry can be
    // verified without manufacturing arbitrary game state in the browser.
    Object.defineProperty(window,"__s7SceneQa",{
      configurable:true,
      value:()=>({
        snapshot:session.snapshot,
        activeId:session.activeId,
        componentCounts:table.componentCounts,
        monsterModels:table.monsterModels,
        physicalBook:{
          visible:tableRulebook.group.visible,
          pickableCount:tableRulebook.pickables.length,
          pages:tableRulebook.group.userData.pages,
          position:tableRulebook.group.position.toArray(),
          screenCenter:screenPoint(tableRulebook.group.localToWorld(
            new THREE.Vector3(0,.105,0))),
          inspectedAsset:null,
          dialogOpen:false,
        },
        actorMarker:{
          visible:actorMarker.visible,
          monsterId:actorMarker.parent?.userData.monsterId??null,
        },
        inspection:{
          kind:focusedSubject?.kind??null,
          subjectId:focusedSubject?.id??null,
          bookView:focusedSubject?.bookView??null,
          pageNumber:focusedSubject?.pageNumber??null,
          controlsVisible:Boolean(focusedSubject),
          inspectShot:director.info().kind,
          overlayOpen:Boolean(document.querySelector("#marketPeek")?.offsetParent),
        },
        monsterScreenTargets:Object.fromEntries(table.standees.map(standee=>[
          standee.userData.monsterId,screenPoint(standee.localToWorld(
            new THREE.Vector3(0,.17+standee.userData.modelHeight*.58,0))),
        ])),
        tokenGeometryAudit:table.tokenGeometryAudit,
        physicalBoard:table.boardPrint.material.map?.image?"loaded":"loading",
        dice:dice.map(d=>({
          index:d.userData.dieIndex,black:d.userData.black,
          active:d.userData.active,face:d.userData.face,
          held:d.userData.held,pickable:d.userData.pickable,
          moving:!!d.userData.motion,
          position:d.position.toArray(),quaternion:d.quaternion.toArray(),
        })),
        market:marketCards.map(g=>({
          id:g.userData.cardId,slot:g.userData.slot,
          screenCenter:screenPoint(new THREE.Vector3(
            g.userData.targetPosition.x,
            g.userData.targetPosition.y+.06,
            g.userData.targetPosition.z)),
          ratio:g.userData.meta.ratio,
          type:g.userData.meta.type,
          preview:g.userData.meta.preview,
          derived4k:g.userData.meta.derived4k,
          texturePath:g.userData.texturePath,
          model:CARD_MODEL_VERSION,depth:.088,
          layers:g.children.map(mesh=>mesh.userData.role),
          actualTextureSize:(()=>{
            const image=g.userData.front.material.map?.image;
            return image?[image.naturalWidth??image.width,image.naturalHeight??image.height]:null;
          })(),
          width:g.userData.width,height:g.userData.height,
          targetPosition:g.userData.targetPosition.toArray(),
        })),
        card3d:[...cards.values()].map(group=>{
          const u=group.userData;
          const depth=u.mesh.geometry;
          depth.computeBoundingBox();
          const textureSize=texture=>{
            const image=texture?.image;
            return {
              width:image?.naturalWidth??image?.width??0,
              height:image?.naturalHeight??image?.height??0,
            };
          };
          return {
            id:u.cardId,
            flipped:u.flipped,
            rotationRadians:group.rotation.toArray().slice(0,3),
            destinationRotationRadians:u.targetRotation.toArray().slice(0,3),
            raisedFromTable:group.position.y-u.targetPosition.y,
            illustration:{
              active:false,
              geometryParts:0,
              mode:"printed-artwork-only",
            },
            localizedPrint:{
              active:false,resolution:null,truncated:false,
            },
            nativePrintedVietnamese:/\/(?:vi-print(?:-restored)?|vi-mechanics-only)\//.test(u.texturePath),
            thickness:depth.boundingBox.max.z-depth.boundingBox.min.z,
            bevelSegments:depth.parameters.options.bevelSegments,
            pickable:cardPickables.includes(u.mesh),
            layers:group.children.filter(object=>object.isMesh).map(object=>{
              object.geometry.computeBoundingBox();
              const bounds=object.geometry.boundingBox;
              return {
                name:object.userData.role,
                offset:(bounds.min.z+bounds.max.z)/2+object.position.z,
              };
            }),
            front:{
              artwork:u.texturePath,
              ...textureSize(u.front.material.map),
              sculpted:u.front.geometry.userData.relief===true,
              reliefHeight:u.front.geometry.userData.maxHeight??0,
            },
            back:{
              artwork:"procedural-showa:"+(
                u.meta.deck==="evolution"?"evolution":
                u.meta.type==="event"?"event":"keep"),
              ...textureSize(u.back.material.map),
            },
          };
        }),
        owned:ownedCards.map(g=>({
          id:g.userData.cardId,owner:g.userData.owner,
          zone:g.userData.zone,
          type:g.userData.meta.type,
          ratio:g.userData.meta.ratio,
          texturePath:g.userData.texturePath,
          model:CARD_MODEL_VERSION,
          position:g.position.toArray(),
          targetPosition:g.userData.targetPosition.toArray(),
        })),
        selection:getSelection(),cameraView,style,
        activePlayerBoard:(()=>{
          const board=activeBoard();
          const front=board?.mesh?.front;
          return front?{
            id:board.id,
            center:front.position.toArray(),
            size:[front.geometry.parameters.width,front.geometry.parameters.height],
          }:null;
        })(),
        camera:camera.position.toArray(),
        shot:{
          ...director.info(),
          manualOrbit:userOrbit,
          recent:shotHistory.slice(-8).map(entry=>({...entry})),
          focus:center.toArray(),
          azimuth,elevation,distance,
          fov:camera.fov,aspect:camera.aspect,
        },
        artDirection:art.info,
        fx:fx.getDiagnostics(),
        audio:audio.getDiagnostics(),
        renderer:{
          drawCalls:renderer.info.render.calls,
          triangles:renderer.info.render.triangles,
        },
        renderStats:{
          frames:renderedFrames,
          lastRenderTime,
          lastFrameDrawCalls:lastRenderCalls,
          pendingFrame:frameHandle!==0,
          dirty:frameDirty,
          hidden:document.hidden,
          reducedMotion:reduced,
          contextLost,
        },
        textures:{
          pinned:pinnedTextureCache.size,
          book:bookTextureCache.size,
          bookEvictions:bookTextureEvictions,
          card:cardTextureCache.size,
          cardInUse:[...cardTextureCache.values()].filter(e=>e.refs>0).length,
          cardIdle:[...cardTextureCache.values()].filter(e=>e.refs===0).length,
          cardLoading:[...cardTextureCache.values()].filter(e=>e.loading).length,
          maxIdle:CARD_TEXTURE_IDLE_LIMIT,
          evictions:cardTextureEvictions,
          disposals:cardTextureDisposals,
          cardModel:CARD_MODEL_VERSION,
          cardFaceMode:"single-opaque-printed-texture",
          language:getLanguage(),
          translatedCards:cardTranslationCount(),
          highResolutionCards:enable4kCards,
          card4kInUse:[...cardTextureCache.values()].filter(e=>
            e.refs>0&&e.path.includes("/4k/")).length,
          backPatterns:cardBackTextures.size,
          // Conservative RGBA8 + mip overhead for loaded card texture maps.
          // The same texture bound as map+bumpMap is counted once.
          cardGpuBytes:Math.ceil([...cardTextureCache.values()].filter(e=>
            !e.disposed&&e.texture?.image).reduce((sum,e)=>{
              const image=e.texture.image;
              return sum+(image.naturalWidth??image.width??0)*
                (image.naturalHeight??image.height??0)*4*(4/3);
            },0)+[...cardBackTextures.values()].reduce((sum,texture)=>{
              const image=texture.image;
              return sum+(image?.width??0)*(image?.height??0)*4*(4/3);
            },0)),
        },
      }),
    });
  }
  document.body.dataset.webglReady="true";
  if(window.__s7AssetPreflight)window.__s7AssetPreflight.textureDecode=textureProgress;
  if(window.__s7AssetPreflight)window.__s7AssetPreflight.missingCardArt=failedCardArt;
  preflight.ready();
  document.body.dataset.players=String(seats);
  document.body.dataset.expandedRoster=String(seats>3);
  const loading=document.querySelector("#loading");
  if(loading){
    window.setTimeout(()=>loading.classList.add("is-hidden"),450);
    window.setTimeout(()=>loading.remove(),1300);
  }
  renderReady=true;
  invalidate();
  return Object.freeze({
    get snapshot(){return session.snapshot;},
    get selection(){return getSelection();},
    selectCard,reset:resetSession,
    camera:setCameraView,adjustCamera,style:setStyle,
  });
}

// The page may import the module to auto-boot; unit and bundler imports
// without a canvas root are inert and require no WebGL/DOM mocks.
if(typeof document!=="undefined"&&document.querySelector("#canvasRoot")){
  void bootScene().catch(()=>{});
}
