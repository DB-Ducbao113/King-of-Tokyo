const GAME_PATH = "./research/s7/cinematic/index.html";
import {QA_PACK_ID,resolveVisualAssetPath} from "./visual-packs/selector.mjs";
import {applyVisualIdentity} from "./visual-packs/branding.mjs";
import {switchSeatRealm} from "./research/s7/cinematic/seat-realm.mjs";
import {neutralSeatLabel} from "./content-packs/registry.mjs";
import {readSave,removeSave,SESSION_KEY} from "./research/s7/cinematic/session-store.mjs";
import {createOnlineRoom,joinOnlineRoom,recoverOnlineSeat,
  hasInterruptedClaim,resumeInterruptedClaim,
  rememberRecoveryForDisplay,roomCode,getLastRoom,getSeatToken} from
  "./research/s7/cinematic/online-client.mjs";
export const ASSETS = Object.freeze([
  ["Ảnh bàn chơi", "./assets/landing/tabletop-preview.png"],
  ["Bộ dựng bàn", "./research/s4/ui-directions/3d/vendor/three.module.js"],
  ["Sổ luật tiếng Việt", "./assets/rulebook-model/s7/vi/page-01.webp"],
  ["Mặt xúc xắc", "./assets/dice/godzilla-2026/wood-1.webp"],
]);

export function gameHref(players, rules, flat = false, pack = null) {
  const seats = Number(players);
  const params = new URLSearchParams({
    players: String(Number.isInteger(seats) && seats >= 2 && seats <= 6 ? seats : 3),
    rules: rules === "official" ? "official" : "house",
    lang: "vi",
    new: "1",
  });
  if (flat||pack===QA_PACK_ID) params.set("figures", "flat");
  if(pack===QA_PACK_ID)params.set("visualPack",QA_PACK_ID);
  return GAME_PATH + "?" + params.toString();
}

export function selectionSummary(players, rules) {
  return players + " người · " + (rules === "official" ? "Luật chính thức · 10 HP" : "Chơi nhanh · 12 HP");
}

function init(document) {
  const form = document.getElementById("game-form");
  const start = document.getElementById("start-link");
  const nativeStart = document.getElementById("native-start");
  const flat = document.getElementById("flat-toggle");
  const geometry = document.getElementById("geometry-pack-toggle");
  const visualOnly=document.querySelector('meta[name="qa-visual-only"][content="geometric-qa"]')!==null;
  const preview=document.getElementById("table-preview");
  const defaultPreview=ASSETS[0][1];
  // A direct QA link opts in before changing the first screenshot. The
  // initial HTML uses an independent vector cover, so this route never
  // eagerly downloads the original promotional screenshot during parsing.
  if(visualOnly||new URLSearchParams(document.defaultView.location.search).get("visualPack")===QA_PACK_ID)
    geometry.checked=true;
  if(visualOnly){
    geometry.disabled=true;
    flat.checked=true;
    flat.disabled=true;
  }
  const figureParam = document.getElementById("figure-param");
  const summary = document.getElementById("selection-summary");
  const status = document.getElementById("asset-status");
  const progress = document.getElementById("asset-progress");
  const note = document.getElementById("asset-note");
  const retry = document.getElementById("retry-assets");
  const resumePanel = document.getElementById("resume-match");
  const resumeWarning = document.getElementById("resume-warning");
  let savedId = null;

  function refreshSavedGame() {
    let storage;
    try { storage = document.defaultView.localStorage; }
    catch { resumePanel.hidden = true; return; }
    try {
      const saved = readSave(storage);
      resumePanel.hidden = !saved;
      resumeWarning.hidden = true;
      savedId = saved?.id ?? null;
      if (!saved) return;
      const s = saved.summary;
      const activePlayer=saved.snapshot?.players?.[saved.snapshot?.activeIndex];
      const label=activePlayer?neutralSeatLabel(saved.snapshot,activePlayer.id,{
        pack:geometry.checked?QA_PACK_ID:null,language:"vi"}):s.activeName;
      document.getElementById("resume-description").textContent =
        `${s.players} ${geometry.checked?"ghế":"Monster"} · ${s.healthCap} HP · Lượt ${s.turn} · ${label || "Đang chọn"}`;
      document.getElementById("resume-timestamp").textContent =
        new Date(saved.savedAt).toLocaleString("vi-VN", {day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
      document.getElementById("resume-link").firstChild.textContent =
        s.phase === "finished" ? "XEM KẾT QUẢ " : "TIẾP TỤC VÁN ";
    } catch {
      resumePanel.hidden = true;
      resumeWarning.hidden = false;
      resumeWarning.textContent = "Bản lưu hiện có bị lỗi hoặc không hỗ trợ. Tạo ván mới sẽ ghi đè bản lưu cũ.";
      savedId = null;
    }
  }
  document.getElementById("discard-resume").addEventListener("click", () => {
    try { removeSave(document.defaultView.localStorage, {id:savedId}); }
    catch { document.defaultView.localStorage.removeItem(SESSION_KEY); }
    refreshSavedGame();
  });

  function sync() {
    if(visualOnly){geometry.checked=true;flat.checked=true;}
    const data = new FormData(form);
    figureParam.disabled = !(flat.checked||geometry.checked);
    const chosen=geometry.checked?QA_PACK_ID:null;
    const rulesLink=document.querySelector(".topbar nav a");
    if(rulesLink){
      rulesLink.href=chosen?"./visual-packs/geometric-qa/guide.html":
        "./research/s7/cinematic/kaiju-workshop.html?guide=1&lang=vi";
      rulesLink.textContent=chosen?"Hướng dẫn QA":"Sổ luật";
      rulesLink.setAttribute("aria-label",chosen?
        "Hướng dẫn thao tác hình học QA, không phải luật gốc":"Sổ luật phiên bản nghiên cứu");
    }
    const packed=document.getElementById("visual-pack-param");
    if(packed)packed.disabled=!chosen;
    start.href = gameHref(data.get("players"), data.get("rules"), flat.checked,chosen);
    preview.src=chosen?"./visual-packs/geometric-qa/cover.svg":defaultPreview;
    preview.alt=chosen?
      "Bàn thiết kế hình học thử nghiệm, chưa thay thế hết thẻ, luật và IP gốc.":
      "Ảnh chụp bàn chơi Godzilla 3D thực tế: bảng Tokyo, quân quái vật, xúc xắc và thẻ.";
    applyVisualIdentity(document,chosen,{context:'landing'});
    summary.textContent = selectionSummary(data.get("players"), data.get("rules"));
    // When switching profiles, the resume preview is presentation-only,
    // but must follow the same neutral naming contract as the HUD.
    refreshSavedGame();
  }
  form.addEventListener("change", sync);
  flat.addEventListener("change", sync);
  geometry.addEventListener("change",()=>{sync();void checkAssets();});
  document.defaultView.addEventListener("pageshow", () => {sync(); refreshSavedGame();});
  document.defaultView.addEventListener("storage", event => {
    if (event.key === SESSION_KEY) refreshSavedGame();
  });
  sync();
  refreshSavedGame();
  start.hidden = false;
  nativeStart.hidden = true;

  const roomInput=document.getElementById("online-room-code");
  const createRoomButton=document.getElementById("create-online-room");
  const joinRoomButton=document.getElementById("join-online-room");
  const onlineStatus=document.getElementById("online-lobby-status");
  const onlineName=document.getElementById("online-player-name");
  const roomResume=document.getElementById("online-rejoin");
  const interruptedClaimButton=document.getElementById("online-retry-claim");
  const recoverRoomButton=document.getElementById("recover-online-seat");
  const recoverCode=document.getElementById("online-recovery-room");
  const recoverSeatNumber=document.getElementById("online-recovery-seat");
  const recoverSecret=document.getElementById("online-recovery-secret");
  const recoveryStatus=document.getElementById("online-recovery-status");
  const locationQuery=new URLSearchParams(document.defaultView.location.search);
  const recoveryPrefill=locationQuery.get("recover");
  if(recoveryPrefill){
    try{
      recoverCode.value=roomCode(recoveryPrefill);
      document.getElementById("online-seat-recovery").open=true;
      const seat=Number(locationQuery.get("seat"));
      if(Number.isSafeInteger(seat)&&seat>=1&&seat<=6)
        recoverSeatNumber.value=String(seat);
      // Never autofill the backup secret from URL or localStorage; only the
      // person in possession of the independent proof can reassign the seat.
      recoverSecret.value="";
      recoveryStatus.textContent="Nhập mã dự phòng đã lưu riêng để nhận lại ghế. Không chia sẻ mã này.";
    }catch{/* Ignore malformed public room codes. */}
  }
  const desktop=document.defaultView.kaijuDesktop;
  let desktopReady=!desktop;
  if(desktop)createRoomButton.disabled=joinRoomButton.disabled=true;
  const desktopPanel=document.getElementById("desktop-connection");
  const desktopMode=document.getElementById("desktop-connection-mode");
  const desktopOrigin=document.getElementById("desktop-remote-origin");
  const desktopApply=document.getElementById("desktop-connection-apply");
  const desktopStatus=document.getElementById("desktop-connection-status");
  function updateRoomResume(){
    try{
      const last=getLastRoom();
      if(last&&getSeatToken(last)){
        roomResume.hidden=false;
        roomResume.href=GAME_PATH+"?online="+encodeURIComponent(last)+"&lang=vi";
        roomResume.textContent="TIẾP TỤC PHÒNG "+last;
        return;
      }
    }catch{}
    roomResume.hidden=true;
  }
  function refreshPendingClaim(){
    interruptedClaimButton.hidden=!hasInterruptedClaim(document.defaultView.localStorage);
  }
  function isolateSeatRealm(realm){
    const storage=document.defaultView.localStorage;
    // Save and later restore per-backend authentication. Never put tokens
    // from one authority into another backend's active credentials.
    const result=switchSeatRealm(storage,realm);
    if(result.changed)roomResume.hidden=true;
    return result;
  }
  if(desktop){
    desktopPanel.hidden=false;
    desktop.getConnection().then(info=>{
      isolateSeatRealm(info.realm);
      refreshPendingClaim();
      desktopReady=true;
      updateRoomResume();
      desktopMode.value=info.mode;
      desktopOrigin.value=info.remoteOrigin??"";
      desktopOrigin.hidden=info.mode!=="remote";
      document.querySelector('label[for="desktop-remote-origin"]').hidden=info.mode!=="remote";
      document.getElementById("desktop-version").textContent="v"+info.version;
      desktopMode.disabled=desktopOrigin.disabled=desktopApply.disabled=info.managedByEnv;
      desktopStatus.textContent=info.managedByEnv?
        "Kết nối do biến môi trường quản lý · chỉ đọc":
        info.mode==="remote"?
        "API phòng qua HTTPS; asset và bản lưu hotseat vẫn ở máy này.":
        "API phòng loopback; không truy cập được từ máy khác.";
      if(info.configurationWarning){
        desktopStatus.dataset.state="error";
        desktopStatus.textContent=info.configurationWarning;
      }
      void checkRoomHealth();
    }).catch(error=>{
      desktopStatus.dataset.state="error";
      desktopStatus.textContent="Không đọc được cấu hình desktop: "+error.message;
      desktopApply.disabled=true;
    });
    desktopMode.addEventListener("change",()=>{
      const remote=desktopMode.value==="remote";
      desktopOrigin.hidden=!remote;
      document.querySelector('label[for="desktop-remote-origin"]').hidden=!remote;
    });
    desktopApply.addEventListener("click",async()=>{
      desktopApply.disabled=true;
      desktopStatus.dataset.state="checking";
      desktopStatus.textContent="Đang lưu cấu hình máy chủ…";
      try{
        const result=await desktop.setConnection({mode:desktopMode.value,
          remoteOrigin:desktopMode.value==="remote"?desktopOrigin.value.trim():null});
        isolateSeatRealm(result.realm);
        // Reload the local packaged landing. The game never loads remote JS.
        document.defaultView.location.reload();
      }catch(error){
        desktopStatus.dataset.state="error";
        desktopStatus.textContent="Không thể đổi máy chủ: "+error.message;
        desktopApply.disabled=false;
      }
    });
  }
  function toRoom(room){
    const url=new URL(GAME_PATH,document.defaultView.location.href);
    url.searchParams.set("online",room.code);
    url.searchParams.set("players",String(room.playerCount));
    url.searchParams.set("rules",room.healthCap===10?"official":"house");
    url.searchParams.set("lang","vi");
    if(geometry.checked)url.searchParams.set("visualPack",QA_PACK_ID);
    document.defaultView.location.assign(url.href);
  }
  let roomBusy=false;
  async function actOnRoom(action){
    if(roomBusy)return;
    roomBusy=true;createRoomButton.disabled=joinRoomButton.disabled=true;
    onlineStatus.dataset.state="checking";
    onlineStatus.textContent="Đang liên hệ máy chủ S6…";
    try{
      const name=onlineName.value.trim();
      const result=action==="create"?await createOnlineRoom({
        name,playerCount:Number(new FormData(form).get("players")),
        healthCap:new FormData(form).get("rules")==="official"?10:12,
        twoPlayerTokyoEnergy:false,
      }):await joinOnlineRoom(roomCode(roomInput.value),{name});
      try{rememberRecoveryForDisplay(result,document.defaultView.sessionStorage);}
      catch{/* No recovery secret is ever written to persistent localStorage. */}
      toRoom(result);
    }catch(error){
      onlineStatus.dataset.state="error";
      onlineStatus.textContent="Không thể "+(action==="create"?"tạo":"vào")+
        " phòng: "+error.message;
    }finally{roomBusy=false;createRoomButton.disabled=joinRoomButton.disabled=false;}
  }
  createRoomButton.addEventListener("click",()=>actOnRoom("create"));
  joinRoomButton.addEventListener("click",()=>actOnRoom("join"));
  refreshPendingClaim();
  interruptedClaimButton.addEventListener("click",async()=>{
    if(roomBusy)return;
    roomBusy=true;interruptedClaimButton.disabled=true;
    onlineStatus.dataset.state="checking";
    onlineStatus.textContent="Đang khôi phục yêu cầu tạo/tham gia phòng bị gián đoạn…";
    try{
      const result=await resumeInterruptedClaim(document.defaultView.localStorage);
      try{rememberRecoveryForDisplay(result,document.defaultView.sessionStorage);}catch{}
      toRoom(result);
    }catch(error){
      onlineStatus.dataset.state="error";
      onlineStatus.textContent="Chưa khôi phục được: "+error.message;
    }finally{roomBusy=false;interruptedClaimButton.disabled=false;}
  });
  recoverRoomButton.addEventListener("click",async()=>{
    if(roomBusy)return;
    roomBusy=true;recoverRoomButton.disabled=true;
    recoveryStatus.dataset.state="checking";
    recoveryStatus.textContent="Đang kiểm tra mã khôi phục với máy chủ…";
    try{
      const recovered=await recoverOnlineSeat(recoverCode.value,{
        seat:Number(recoverSeatNumber.value)-1,
        recoveryKey:recoverSecret.value.trim().toLowerCase(),
      });
      recoverSecret.value="";
      toRoom(recovered);
    }catch(error){
      recoveryStatus.dataset.state="error";
      recoveryStatus.textContent="Không thể khôi phục ghế: "+error.message;
    }finally{roomBusy=false;recoverRoomButton.disabled=false;}
  });
  roomInput.addEventListener("keydown",event=>{
    if(event.key==="Enter"){event.preventDefault();actOnRoom("join");}
  });
  const joinPrefill=new URLSearchParams(document.defaultView.location.search).get("join");
  if(joinPrefill){
    try{roomInput.value=roomCode(joinPrefill);}catch{}
  }
  if(!desktop)updateRoomResume();
  const onlineRetry=document.getElementById("online-connection-retry");
  let healthBusy=false;
  async function checkRoomHealth(){
    if(healthBusy)return;
    healthBusy=true;
    onlineStatus.dataset.state="checking";
    onlineStatus.textContent="Đang kiểm tra S6 room service…";
    onlineRetry.hidden=true;
    try{
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),6000);
      let response;
      try{response=await fetch("/api/health",{cache:"no-store",signal:controller.signal});}
      finally{clearTimeout(timer);}
      if(!response.ok)throw new Error("Server does not expose S6 rooms");
      const data=await response.json();
      if(data.protocol!=="s6-room-v1")throw new Error("Unsupported server protocol");
      onlineStatus.textContent="Máy chủ phòng sẵn sàng · giữ riêng mã mời và token ghế";
      onlineStatus.dataset.state="ready";
      createRoomButton.disabled=joinRoomButton.disabled=!desktopReady;
    }catch{
      onlineStatus.textContent=desktop?
        "Dịch vụ phòng chưa kết nối. Hotseat và bàn 3D vẫn chạy trong ứng dụng. Kiểm tra cấu hình HTTPS hoặc thử lại.":
        "Máy chủ phòng chưa chạy. Hotseat vẫn hoạt động. Dùng npm run serve:online để mở multiplayer.";
      onlineStatus.dataset.state="error";
      onlineRetry.hidden=false;
      createRoomButton.disabled=joinRoomButton.disabled=true;
    }finally{healthBusy=false;}
  }
  onlineRetry.addEventListener("click",checkRoomHealth);
  document.addEventListener("visibilitychange",()=>{
    if(!document.hidden&&onlineStatus.dataset.state==="error")void checkRoomHealth();
  });
  if(!desktop)void checkRoomHealth();

  let dialogTrigger = null;
  function openDialog(id, trigger) {
    const dialog = document.getElementById(id);
    if (!dialog || dialog.open || document.querySelector("dialog[open]")) return;
    dialogTrigger = trigger ?? document.activeElement;
    dialog.showModal();
  }
  document.querySelectorAll("[data-dialog]").forEach(button => {
    button.addEventListener("click", () => openDialog(button.dataset.dialog, button));
  });
  document.querySelectorAll("dialog").forEach(dialog => {
    dialog.addEventListener("close", () => {
      dialogTrigger?.focus();
      dialogTrigger = null;
    });
  });
  document.addEventListener("keydown", event => {
    const editing = event.target?.matches?.("input, select, textarea, [contenteditable]");
    if (event.defaultPrevented || event.repeat || event.isComposing || editing ||
        event.ctrlKey || event.metaKey || event.altKey || document.querySelector("dialog[open]")) return;
    if (event.key === "?" || (event.key === "/" && event.shiftKey)) {
      event.preventDefault();
      openDialog("help");
    }
  });

  // HEAD confirms four local files are reachable, not that WebGL is initialized.
  async function checkAssets() {
    retry.hidden = true;
    progress.value = 0;
    status.dataset.state = "checking";
    status.textContent = "Đang kiểm tra…";
    note.textContent = "Kiểm tra 4 tài nguyên mẫu trên máy chủ.";
    let completed = 0;
    const checkedAssets=geometry.checked?
      ASSETS.map(([label,path],index)=>{
        if(index===0)return [label,"./visual-packs/geometric-qa/cover.svg"];
        return [label,"./"+resolveVisualAssetPath(path.replace(/^\.\//,""),QA_PACK_ID)];
      }):
      ASSETS;
    const results = await Promise.all(checkedAssets.map(async ([label, path]) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      try {
        const response = await fetch(path, {method: "HEAD", signal: controller.signal, cache: "no-cache"});
        return {label, ok: response.ok};
      } catch {
        return {label, ok: false};
      } finally {
        clearTimeout(timeout);
        progress.value = ++completed;
      }
    }));
    const missing = results.filter(result => !result.ok);
    if (!missing.length) {
      status.dataset.state = "ready";
      status.textContent = "4/4 có sẵn";
      note.textContent = "Các tệp mẫu truy cập được. Bàn 3D sẽ tải khi vào trận.";
    } else {
      status.dataset.state = "error";
      status.textContent = (results.length - missing.length) + "/4 có sẵn";
      note.textContent = "Chưa xác nhận: " + missing.map(result => result.label).join(", ") + ". Bạn vẫn có thể vào bàn.";
      retry.hidden = false;
    }
  }
  retry.addEventListener("click", checkAssets);
  void checkAssets();
}

if (typeof document !== "undefined") init(document);
