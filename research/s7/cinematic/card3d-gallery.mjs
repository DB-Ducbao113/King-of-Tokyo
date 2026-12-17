/** Full catalogue of physically modeled 3D cards. No S6 gameplay mutation. */
import * as THREE from "../../s4/ui-directions/3d/vendor/three.module.js";
import {cardView} from "../session.mjs";
import {createPhysicalCard,createCardBackTexture} from "./presentation/cards/physical-card.mjs";
import {createCardFlipSpring,createOrbitMomentum,cardFitDistance}
  from "./presentation/cards/card-interaction-physics.mjs";
import {
  initializeLanguage,loadCardTranslations,updateCardLookup,localizedCard,
  getLanguage,bindLanguageControls,localizeDocument,cardTranslationCount,
  printedVietnameseCardPath,
} from "./i18n/locale.mjs";
initializeLanguage();

const $=selector=>document.querySelector(selector);
const stage=$("#stageCanvas"),list=$("#cardList");
const renderer=new THREE.WebGLRenderer({
  antialias:true,alpha:false,powerPreference:"high-performance",
  preserveDrawingBuffer:true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,window.innerWidth<760?1:1.75));
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.08;
renderer.shadowMap.enabled=false;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
stage.append(renderer.domElement);
const scene=new THREE.Scene();
scene.background=new THREE.Color(0x1c2224);
const key=new THREE.DirectionalLight(0xffe5bc,2.65);
key.position.set(-3.2,5.2,7.8);scene.add(key);
const edgeLight=new THREE.DirectionalLight(0xbad9f4,1.65);
edgeLight.position.set(3.7,2.0,-5.8);scene.add(edgeLight);
const fill=new THREE.DirectionalLight(0xffffff,.58);
fill.position.set(3.1,-4.1,5.1);scene.add(fill);
scene.add(new THREE.HemisphereLight(0xe1e5ee,0x424039,1.75));
const camera=new THREE.PerspectiveCamera(38,1,.1,80);
const CAMERA_YAW=.24,CAMERA_PITCH=-.10,MIN_PITCH=-1.26,MAX_PITCH=1.26;
let yaw=CAMERA_YAW,pitch=CAMERA_PITCH,distance=5.65,fitDistance=5.65;
let panX=0,panY=0,cardSize={width:2.18,height:3.04};
let card=null,map=null,backTexture=null;
let selected=null,profileIndex=new Map(),manifest=[];
let faceRequest=0,faceLoadTimer=null,faceLoadStatus="";
let flipped=false,frame=0,lastDrawCalls=0,lastFrameTime=0;
const prefersReducedMotion=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const flipSpring=createCardFlipSpring({reducedMotion:prefersReducedMotion});
const orbitMomentum=createOrbitMomentum({reducedMotion:prefersReducedMotion});
const pointers=new Map();
let gesture=null;
const clamp=THREE.MathUtils.clamp;
const shadowCanvas=document.createElement("canvas");
shadowCanvas.width=128;shadowCanvas.height=128;
const shadowCtx=shadowCanvas.getContext("2d");
const shadowGradient=shadowCtx.createRadialGradient(64,64,6,64,64,62);
shadowGradient.addColorStop(0,"rgba(0,0,0,.48)");
shadowGradient.addColorStop(.62,"rgba(0,0,0,.20)");
shadowGradient.addColorStop(1,"rgba(0,0,0,0)");
shadowCtx.fillStyle=shadowGradient;shadowCtx.fillRect(0,0,128,128);
const shadowTexture=new THREE.CanvasTexture(shadowCanvas);
const contactShadow=new THREE.Mesh(
  new THREE.PlaneGeometry(1,1),
  new THREE.MeshBasicMaterial({
    map:shadowTexture,transparent:true,opacity:.4,depthWrite:false,
  }),
);
contactShadow.position.z=-.28;
contactShadow.renderOrder=-1;
scene.add(contactShadow);
const textureLoader=new THREE.TextureLoader();
const previewQuality=new URLSearchParams(location.search).get("quality")==="preview";
const href=path=>new URL("../../../"+path,import.meta.url).href;
function clearCard(){
  faceRequest++;
  if(faceLoadTimer!==null)window.clearTimeout(faceLoadTimer);
  faceLoadTimer=null;
  faceLoadStatus="";
  flipSpring.reset();
  orbitMomentum.stop();
  if(card){
    scene.remove(card.group);
    card.group.traverse(obj=>{
      obj.geometry?.dispose();
      for(const mat of Array.isArray(obj.material)?obj.material:
        obj.material?[obj.material]:[])mat.dispose();
    });
  }
  map?.dispose();
  backTexture?.dispose();
  map=null;backTexture=null;card=null;
}
function setCamera(){
  const theta=clamp(pitch,MIN_PITCH,MAX_PITCH);
  camera.position.set(
    panX+Math.sin(yaw)*Math.cos(theta)*distance,
    panY+Math.sin(theta)*distance,
    Math.cos(yaw)*Math.cos(theta)*distance);
  camera.lookAt(panX,panY,0);
}
function setCardAngle(angle,angularVelocity=0){
  if(!card)return;
  // A spring flips the actual extruded cardstock. Raise the centre of mass
  // edge-on, allow a small gyroscopic wobble and vary its contact shadow.
  // These are viewer-only transforms; printed art remains planar.
  const lifted=Math.pow(Math.sin(angle),2);
  card.group.rotation.y=angle;
  card.group.rotation.x=Math.sin(angle)*.048+clamp(angularVelocity,-8,8)*.003;
  card.group.rotation.z=Math.sin(angle)*.019;
  card.group.position.z=lifted*.21;
  contactShadow.material.opacity=.40-lifted*.14;
  contactShadow.scale.set(cardSize.width*(1.28+lifted*.15),
    cardSize.height*(1.17+lifted*.12),1);
}
function render(now=performance.now()){
  frame=0;
  const seconds=lastFrameTime?clamp((now-lastFrameTime)/1000,0,.064):1/60;
  lastFrameTime=now;
  if(flipSpring.active){
    flipSpring.step(seconds);
    setCardAngle(flipSpring.angle,flipSpring.velocity);
  }
  if(orbitMomentum.active&&!pointers.size){
    const delta=orbitMomentum.step(seconds);
    yaw+=delta.yaw;
    pitch=clamp(pitch+delta.pitch,MIN_PITCH,MAX_PITCH);
  }
  const rect=stage.getBoundingClientRect();
  const w=Math.max(1,Math.floor(rect.width)),h=Math.max(1,Math.floor(rect.height));
  if(renderer.domElement.width!==Math.floor(w*renderer.getPixelRatio())||
     renderer.domElement.height!==Math.floor(h*renderer.getPixelRatio())){
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
  }
  setCamera();
  renderer.render(scene,camera);
  lastDrawCalls=renderer.info.render.calls;
  if(selected&&card){
    const number=card.group.children.filter(object=>object.isMesh).length;
    const height=map?.image?.naturalHeight??map?.image?.height??0;
    const label=getLanguage()==="vi"?
      "THẺ 3D · "+number+" lớp hình học · "+lastDrawCalls+" draw calls · "+
        (height>0?height+"px hình in":"đang tải hình in"):
      "3D CARD · "+number+" geometry layers · "+lastDrawCalls+" draw calls · "+
        (height>0?height+"px print texture":"loading artwork");
    $("#sceneInfo").textContent=label+(faceLoadStatus?" · "+faceLoadStatus:"");
  }
  if(flipSpring.active||orbitMomentum.active)invalidate();
}
function invalidate(){if(!frame)frame=requestAnimationFrame(render);}
function updateFit({preserveZoom=false}={}){
  const ratio=preserveZoom?distance/fitDistance:1;
  const box=stage.getBoundingClientRect();
  // The floating toolbar owns the bottom 62px and the gesture hint owns the
  // top 25px. Reserve that space before framing: a full card must not pass
  // behind a control at 320px, even when the viewer is unusually short.
  const usableHeight=Math.max(130,box.height-94);
  const safePadding=1.24*box.height/usableHeight;
  fitDistance=cardFitDistance({
    ...cardSize,viewportWidth:Math.max(box.width,1),
    viewportHeight:Math.max(box.height,1),padding:safePadding,
  });
  distance=clamp(fitDistance*ratio,fitDistance*.38,fitDistance*1.9);
  invalidate();
}
function clampPan(){
  panX=clamp(panX,-cardSize.width*.65,cardSize.width*.65);
  panY=clamp(panY,-cardSize.height*.65,cardSize.height*.65);
}
function zoom(factor){
  distance=clamp(distance*factor,fitDistance*.38,fitDistance*1.9);
  invalidate();
}
function dimensions(meta){
  const height=meta.type==="event"?1.89:meta.deck==="evolution"?2.20:3.04;
  return {width:height*meta.ratio,height};
}
function facePath(meta){
  const quality=previewQuality?"preview":"4k";
  if(getLanguage()==="vi")return printedVietnameseCardPath(meta.id,quality);
  return previewQuality?meta.preview:meta.derived4k??meta.preview;
}
function previewPath(meta){
  return getLanguage()==="vi"?
    printedVietnameseCardPath(meta.id,"preview"):meta.preview;
}
function requestFaceTexture(meta){
  const request=++faceRequest;
  if(faceLoadTimer!==null)window.clearTimeout(faceLoadTimer);
  faceLoadTimer=null;
  faceLoadStatus="";
  const preferred=facePath(meta);
  const fallback=previewPath(meta);
  const attach=texture=>{
    texture.colorSpace=THREE.SRGBColorSpace;
    texture.anisotropy=renderer.capabilities.getMaxAnisotropy()>=8?8:4;
    const previous=map;
    map=texture;
    if(card){
      card.front.material.map=texture;
      card.front.material.bumpMap=texture;
      card.front.material.needsUpdate=true;
    }
    if(previous&&previous!==texture)previous.dispose();
    invalidate();
  };
  let candidate;
  const downgrade=()=>{
    if(request!==faceRequest||map!==candidate)return;
    if(preferred===fallback){
      faceLoadStatus=getLanguage()==="vi"?
        "Không tải được hình in; thử tải lại trang":
        "Print unavailable; reload this page";
      invalidate();
      return;
    }
    faceLoadStatus=getLanguage()==="vi"?
      "Ảnh 4K chưa sẵn sàng, đang dùng bản nhẹ":
      "4K image unavailable, showing preview";
    const preview=textureLoader.load(href(fallback),()=>{
      if(request===faceRequest)invalidate();
    },undefined,()=>{
      if(request===faceRequest){
        faceLoadStatus="Không tải được ảnh nguồn / source image unavailable";
        invalidate();
      }
    });
    // An image already requested by Safari can finish late: immediately
    // detach the stalled heavyweight texture and display the real preview.
    attach(preview);
  };
  candidate=textureLoader.load(href(preferred),loaded=>{
    if(request!==faceRequest||map!==loaded){loaded.dispose();return;}
    if(faceLoadTimer!==null)window.clearTimeout(faceLoadTimer);
    faceLoadTimer=null;
    faceLoadStatus="";
    invalidate();
  },undefined,downgrade);
  attach(candidate);
  // Safari can stall decoding a 4032px source without firing onerror.
  // Always stop displaying "loading artwork" and use the 1024px print
  // when that happens; the rest of the card viewer stays interactive.
  faceLoadTimer=window.setTimeout(()=>{
    if(request===faceRequest&&map===candidate&&
       !(candidate.image?.naturalWidth??candidate.image?.width))
      downgrade();
  },9000);
  return candidate;
}
function updateLocalizedTexture(){
  if(!card||!selected)return;
  requestFaceTexture(selected);
}
function updateInspector(){
  if(!selected)return;
  const english=getLanguage()==="en";
  const profile=profileIndex.get(selected.id);
  if(!profile)return;
  const assign=(id,vi,en)=>{$("#"+id).textContent=english?en:vi;};
  const kind={
    power:["SỨC MẠNH","POWER"],
    event:["SỰ KIỆN","EVENT"],
    evolution:["TIẾN HÓA","EVOLUTION"],
  }[profile.kind]??[profile.kind,profile.kind.toUpperCase()];
  assign("inspectorKicker","THẺ ĐANG XEM","SELECTED CARD");
  assign("gallerySubheading","98 thẻ vật lý 3D","98 physical 3D cards");
  assign("galleryBackLink","BÀN CHƠI","TABLE");
  assign("galleryLibraryLabel","THƯ VIỆN THẺ","CARD LIBRARY");
  assign("galleryLibraryCount","98 mẫu","98 cards");
  assign("galleryStageLabel","VẬT THỂ · THẺ IN 3D","PHYSICAL · PRINTED 3D CARD");
  assign("inspectorRuleLabel","NỘI DUNG CƠ CHẾ","CARD EFFECT");
  assign("inspectorPrintLabel","THÔNG TIN BẢN IN","PHYSICAL PRINT");
  assign("inspectorSurfaceLabel","Bề mặt","Surface");
  assign("inspectorSurface","Giấy in có độ dày 3D","Extruded printed cardstock");
  assign("inspectorLanguageLabel","Ngôn ngữ","Language");
  assign("inspectorResolutionLabel","Ảnh đang xem","Image quality");
  assign("inspectorHelpLabel","THAO TÁC NHANH","SHORTCUTS");
  assign("inspectorHelpFlip","Lật mặt thẻ","Flip card");
  assign("inspectorHelpRead","Đọc phần luật in","Read printed rules");
  assign("inspectorHelpFit","Xem toàn bộ mặt thẻ","Fit entire card");
  $("#inspectorIndex").textContent=
    String(manifest.findIndex(item=>item.id===selected.id)+1).padStart(2,"0")+" / 98";
  $("#inspectorKind").textContent=english?kind[1]:kind[0];
  $("#inspectorName").textContent=selected.name.toUpperCase();
  $("#inspectorMonster").textContent=profile.monster?
    profile.monster.toUpperCase():(english?"MARKET CARD":"THẺ THỊ TRƯỜNG");
  const readable={heart:"♥",energy:"Energy",vp:"VP",claw:"Smash",
    token:"Dice Token",die1:"1",die2:"2",die3:"3"};
  $("#inspectorRule").textContent=localizedCard(selected).description.replace(
    /\[\[([a-z0-9]+)\]\]/g,(match,key)=>readable[key]??match);
  $("#inspectorLanguage").textContent=english?"EN · Original print":"VI · Cơ chế in";
  const loaded=map?.image?.naturalHeight??map?.image?.height??0;
  $("#inspectorResolution").textContent=loaded?
    String(loaded)+" px":previewQuality?
      (english?"1024px preview":"Bản nhẹ 1024px"):
      (english?"4032px print":"Bản in 4032px");
}
function pick(id){
  const profile=profileIndex.get(id),meta=cardView(id);
  if(!profile||!meta)return false;
  clearCard();selected=meta;flipped=false;
  $("#cardName").textContent=localizedCard(meta).name.toUpperCase();
  const kind=meta.deck==="evolution"?"evolution":meta.type==="event"?"event":"keep";
  requestFaceTexture(meta);
  backTexture=createCardBackTexture(THREE,document.createElement("canvas"),kind,"y");
  const sizes=dimensions(meta);
  cardSize=sizes;
  card=createPhysicalCard(THREE,{
    id,width:sizes.width,height:sizes.height,kind,texture:map,
    backTexture,detail:true,
  });
  scene.add(card.group);
  setCardAngle(0);
  updateFit();
  resetView();
  $("#flipButton").textContent="LẬT THẺ";
  $("#flipButton").setAttribute("aria-pressed","false");
  for(const button of list.querySelectorAll(".card-option"))
    button.setAttribute("aria-selected",String(button.dataset.id===id));
  localizeDocument();
  updateInspector();
  invalidate();
  return true;
}
function showList(){
  const category=$("#category").value;
  const term=$("#cardSearch").value.toLowerCase().trim();
  const fragment=document.createDocumentFragment();
  for(const profile of manifest){
    if(category!=="all"&&profile.kind!==category)continue;
    const meta=cardView(profile.id);
    if(!meta)continue;
    const visual=localizedCard(meta);
    if(term&&!meta.name.toLocaleLowerCase().includes(term)&&
      !visual.name.toLocaleLowerCase().includes(term)&&
      !profile.subject.toLocaleLowerCase().includes(term))continue;
    const button=document.createElement("button");
    button.type="button";button.className="card-option";
    button.dataset.id=profile.id;
    button.setAttribute("aria-selected",String(profile.id===selected?.id));
    const img=document.createElement("img");
    img.src=href(getLanguage()==="vi"?
      printedVietnameseCardPath(meta.id,"preview"):meta.preview);
    img.loading="lazy";img.alt="";
    const name=document.createElement("b");name.textContent=visual.name;
    const kind=document.createElement("small");
    kind.textContent=(getLanguage()==="vi"?
      ({power:"SỨC MẠNH",event:"SỰ KIỆN",evolution:"TIẾN HÓA"}[profile.kind]??profile.kind):
      profile.kind.toUpperCase())+
      (profile.monster?" · "+profile.monster.toUpperCase():"");
    button.append(img,name,kind);
    button.addEventListener("click",()=>pick(profile.id));
    fragment.append(button);
  }
  list.replaceChildren(fragment);
  localizeDocument();
}
function flip(){
  if(!card)return;
  flipped=!flipped;
  flipSpring.flip(flipped);
  if(prefersReducedMotion)setCardAngle(flipSpring.angle);
  $("#flipButton").textContent=flipped?"MẶT TRƯỚC":"LẬT THẺ";
  $("#flipButton").setAttribute("aria-pressed",String(flipped));
  localizeDocument();
  updateStudioLabels();
  updateInspector();
  invalidate();
}
function updateStudioLabels(){
  const english=getLanguage()==="en";
  $("#rulesFocusButton").textContent=english?"READ":"LUẬT +";
  const options=[
    ["zoomOutButton","Thu nhỏ thẻ","Zoom out","Thu nhỏ (−)","Zoom out (−)"],
    ["zoomInButton","Phóng to thẻ","Zoom in","Phóng to (+)","Zoom in (+)"],
    ["rulesFocusButton","Phóng to vùng luật in trên thẻ 3D",
      "Zoom in on the printed rule text",
      "Đọc luật in trên thẻ (L)","Read printed rules (L)"],
    ["fitButton","Xem trọn mặt thẻ","Fit entire card","Xem trọn thẻ (0)","Fit card (0)"],
    ["resetButton","Đặt lại góc nhìn","Reset view","Đặt lại góc (R)","Reset view (R)"],
    ["saveButton","Xuất ảnh 3840 x 2160","Export 3840 × 2160 image",
      "Xuất hình 4K","Export 4K still"],
    ["flipButton","Lật mô hình thẻ","Flip physical card","Lật thẻ (F)","Flip card (F)"],
  ];
  for(const [id,vi,en,viTitle,enTitle] of options){
    $("#"+id).setAttribute("aria-label",english?en:vi);
    $("#"+id).title=english?enTitle:viTitle;
  }
  $("#stageHint").textContent=english?
    "DRAG: ROTATE · SHIFT+DRAG: PAN · PINCH: ZOOM · L: READ · F: FLIP":
    "KÉO: XOAY · SHIFT+KÉO: DỜI · CHỤM: ZOOM · L: ĐỌC LUẬT · F: LẬT";
  stage.setAttribute("aria-label",english?
    "Interactive 3D card: drag to orbit, Shift-drag to pan, scroll or pinch to zoom":
    "Lá bài 3D tương tác: kéo xoay, Shift và kéo để dịch, cuộn hoặc chụm để phóng to");
  updateInspector();
}
function resetView(){
  yaw=CAMERA_YAW;pitch=CAMERA_PITCH;distance=fitDistance;
  panX=0;panY=0;orbitMomentum.stop();
  invalidate();
}
function fitView(){
  yaw=0;pitch=0;distance=fitDistance;
  panX=0;panY=0;orbitMomentum.stop();
  invalidate();
}
function focusRules(){
  if(!card||!selected)return;
  // This zooms the actual printed texture on the THREE-dimensional card;
  // it does not superimpose translated text in HTML or on another mesh.
  if(flipped)flip();
  orbitMomentum.stop();
  yaw=0;pitch=0;distance=fitDistance*.40;
  const kind=selected.deck==="evolution"?"evolution":
    selected.type==="event"?"event":"power";
  panX=0;panY=cardSize.height*{
    power:-.415,event:-.34,evolution:-.235,
  }[kind];
  clampPan();invalidate();
}
function export4k(){
  if(!card)return;
  // A 4K still always contains a fully readable face, not an accidental
  // edge-on intermediate frame if the export is clicked during rotation.
  const prior={yaw,pitch,distance,panX,panY,angle:flipSpring.angle};
  setCardAngle(flipped?Math.PI:0);
  const prev={
    w:renderer.domElement.width,h:renderer.domElement.height,
    dpr:renderer.getPixelRatio(),aspect:camera.aspect,
  };
  renderer.setPixelRatio(1);
  renderer.setSize(3840,2160,false);
  camera.aspect=3840/2160;
  camera.updateProjectionMatrix();
  yaw=0;pitch=0;panX=0;panY=0;
  distance=cardFitDistance({...cardSize,viewportWidth:3840,viewportHeight:2160});
  setCamera();
  renderer.render(scene,camera);
  const image=renderer.domElement.toDataURL("image/png");
  const anchor=document.createElement("a");
  anchor.download=selected.id+"-3d-3840x2160.png";
  anchor.href=image;anchor.click();
  renderer.setPixelRatio(prev.dpr);
  renderer.setSize(Math.floor(prev.w/prev.dpr),Math.floor(prev.h/prev.dpr),false);
  camera.aspect=prev.aspect;camera.updateProjectionMatrix();
  ({yaw,pitch,distance,panX,panY}=prior);
  setCardAngle(prior.angle,flipSpring.velocity);
  invalidate();
}
const canvas=renderer.domElement;
function panBy(dx,dy){
  const worldPerPixel=(2*distance*Math.tan(camera.fov*Math.PI/360))/
    Math.max(stage.clientHeight,1);
  panX-=dx*worldPerPixel;
  panY+=dy*worldPerPixel;
  clampPan();
}
function pair(){
  const [a,b]=[...pointers.values()];
  if(!a||!b)return null;
  return {
    x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,
    span:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),
  };
}
function startGesture(){
  orbitMomentum.stop();
  if(pointers.size>=2){
    const p=pair();
    gesture={mode:"pinch",startSpan:p.span,startDistance:distance,
      x:p.x,y:p.y};
  }else if(pointers.size===1){
    const p=[...pointers.values()][0];
    gesture={mode:p.mode,x:p.x,y:p.y,lastAt:performance.now(),
      vyaw:0,vpitch:0};
  }else gesture=null;
}
canvas.addEventListener("pointerdown",event=>{
  if(event.button!==0&&event.button!==1&&event.button!==2)return;
  event.preventDefault();
  pointers.set(event.pointerId,{
    x:event.clientX,y:event.clientY,
    mode:event.shiftKey||event.button===1||event.button===2?"pan":"orbit",
  });
  try{canvas.setPointerCapture(event.pointerId);}catch{/* pointer expired */}
  startGesture();
});
canvas.addEventListener("pointermove",event=>{
  const previous=pointers.get(event.pointerId);
  if(!previous)return;
  pointers.set(event.pointerId,{...previous,x:event.clientX,y:event.clientY});
  if(pointers.size>=2){
    if(gesture?.mode!=="pinch")startGesture();
    const next=pair();
    distance=clamp(gesture.startDistance*gesture.startSpan/next.span,
      fitDistance*.38,fitDistance*1.9);
    panBy(next.x-gesture.x,next.y-gesture.y);
    gesture.x=next.x;gesture.y=next.y;
  }else if(gesture){
    const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
    const now=performance.now();
    const dt=clamp((now-gesture.lastAt)/1000,.016,.15);
    if(gesture.mode==="pan")panBy(dx,dy);
    else{
      const deltaYaw=dx*.007,deltaPitch=-dy*.006;
      yaw+=deltaYaw;
      pitch=clamp(pitch+deltaPitch,MIN_PITCH,MAX_PITCH);
      gesture.vyaw=clamp(deltaYaw/dt,-4.8,4.8);
      gesture.vpitch=clamp(deltaPitch/dt,-4.8,4.8);
    }
    gesture.x=event.clientX;gesture.y=event.clientY;
    gesture.lastAt=now;
  }
  invalidate();
});
function releasePointer(event){
  if(!pointers.has(event.pointerId))return;
  const velocity=pointers.size===1&&gesture?.mode==="orbit"&&
    event.type==="pointerup"?
      {yaw:gesture.vyaw,pitch:gesture.vpitch}:null;
  pointers.delete(event.pointerId);
  startGesture();
  if(velocity&&!prefersReducedMotion)
    orbitMomentum.impart(velocity.yaw,velocity.pitch,1);
  invalidate();
}
canvas.addEventListener("pointerup",releasePointer);
canvas.addEventListener("pointercancel",releasePointer);
canvas.addEventListener("lostpointercapture",releasePointer);
canvas.addEventListener("contextmenu",event=>event.preventDefault());
canvas.addEventListener("dblclick",()=>fitView());
renderer.domElement.addEventListener("wheel",event=>{
  event.preventDefault();
  zoom(Math.exp(clamp(event.deltaY,-180,180)*.0014));
},{passive:false});
stage.addEventListener("keydown",event=>{
  const commands={
    ArrowLeft:()=>{yaw-=.13;},
    ArrowRight:()=>{yaw+=.13;},
    ArrowUp:()=>{pitch=clamp(pitch+.12,MIN_PITCH,MAX_PITCH);},
    ArrowDown:()=>{pitch=clamp(pitch-.12,MIN_PITCH,MAX_PITCH);},
    "0":fitView,r:resetView,R:resetView,l:focusRules,L:focusRules,
    "+":()=>zoom(.86),"=":()=>zoom(.86),
    "-":()=>zoom(1.16),
  };
  const cmd=commands[event.key];
  if(!cmd)return;
  event.preventDefault();
  orbitMomentum.stop();
  cmd();invalidate();
});
// F should flip even when focus remains on the page, search results, or a
// toolbar button. Do not intercept typing in the search input, browser
// shortcuts, or a held key, and never flip twice by bubbling from the stage.
document.addEventListener("keydown",event=>{
  if(event.key.toLowerCase()!=="f"||event.repeat||event.defaultPrevented||
     event.ctrlKey||event.metaKey||event.altKey||event.isComposing||
     event.target?.closest?.("input,textarea,select,[contenteditable=true]"))
    return;
  event.preventDefault();
  flip();
});
$("#flipButton").addEventListener("click",flip);
$("#fitButton").addEventListener("click",fitView);
$("#resetButton").addEventListener("click",resetView);
$("#zoomInButton").addEventListener("click",()=>zoom(.81));
$("#rulesFocusButton").addEventListener("click",focusRules);
$("#zoomOutButton").addEventListener("click",()=>zoom(1.23));
$("#saveButton").addEventListener("click",export4k);
$("#cardSearch").addEventListener("input",showList);
$("#category").addEventListener("change",showList);
window.addEventListener("resize",()=>updateFit({preserveZoom:true}));
document.addEventListener("visibilitychange",()=>{
  if(document.hidden){orbitMomentum.stop();lastFrameTime=0;}
  else invalidate();
});
const response=await fetch(new URL(
  "./presentation/cards/diorama-manifest.json",import.meta.url));
if(!response.ok)throw new Error("Missing 98-card 3D manifest");
manifest=await response.json();
if(!Array.isArray(manifest)||manifest.length!==98)
  throw new Error("3D gallery requires 98 distinct card descriptors");
profileIndex=new Map(manifest.map(profile=>[profile.id,profile]));
// Safari occasionally delays the optional VI JSON fetch even though the
// source card manifest has loaded. Show the 3D cards after a bounded wait,
// and apply VI descriptions whenever they arrive later.
const translationLoading=loadCardTranslations();
let translationDeadline;
await Promise.race([
  translationLoading,
  new Promise(resolve=>{
    translationDeadline=window.setTimeout(resolve,5500);
  }),
]);
window.clearTimeout(translationDeadline);
updateCardLookup(manifest.map(profile=>cardView(profile.id)).filter(Boolean));
void translationLoading.then(()=>{
  if(document.documentElement.dataset.galleryReady!=="true")return;
  updateCardLookup(manifest.map(profile=>cardView(profile.id)).filter(Boolean));
  showList();
  updateStudioLabels();
  invalidate();
});
bindLanguageControls();
window.addEventListener("s7:languagechange",()=>{
  showList();
  if(selected)$("#cardName").textContent=localizedCard(selected).name.toUpperCase();
  $("#flipButton").textContent=flipped?"MẶT TRƯỚC":"LẬT THẺ";
  updateLocalizedTexture();
  localizeDocument();
  updateStudioLabels();
  updateInspector();
  invalidate();
});
showList();pick(manifest[0].id);updateStudioLabels();
if(new URLSearchParams(location.search).has("id")){
  const requested=new URLSearchParams(location.search).get("id");
  if(profileIndex.has(requested))pick(requested);
}
if(new URLSearchParams(location.search).get("readRules")==="1")
  focusRules();
document.documentElement.dataset.galleryReady="true";
const recovery=document.querySelector("#galleryRecovery");
if(recovery)recovery.hidden=true;
if(new URLSearchParams(location.search).has("qa")){
  Object.defineProperty(window,"__cardDioramaQa",{value:()=>({
    selectedId:selected?.id??null,
    language:getLanguage(),
    translatedCards:cardTranslationCount(),
    localizedCardName:selected?localizedCard(selected).name:null,
    count:manifest.length,
    visibleScene:scene.children.filter(child=>child.visible).length,
    physicalCardModel:card?.group.name??null,
    layers:card?.group.children.filter(object=>object.isMesh)
      .map(object=>object.userData.role)??[],
    dioramaCount:0,
    textureSize:{
      width:map?.image?.naturalWidth??map?.image?.width??0,
      height:map?.image?.naturalHeight??map?.image?.height??0,
    },
    flipped,
    flipMotion:{
      active:flipSpring.active,
      angleRadians:card?.group.rotation.y??0,
      raisedDepth:card?.group.position.z??0,
      destinationRadians:flipSpring.target,
      physicallyRotated:Boolean(card?.group),
      angularVelocity:flipSpring.velocity,
    },
    faceMode:"original-printed-art",
    localizedPrint:{
      active:false,resolution:null,truncated:false,
    },
    bakedVietnameseTexture:getLanguage()==="vi",
    printedTexturePath:selected?facePath(selected):null,
    rendererCalls:lastDrawCalls,
    palette:profileIndex.get(selected?.id)?.palette??[],
    camera:{yaw,pitch,distance,fitDistance,panX,panY,
      dragging:pointers.size>0,inertiaActive:orbitMomentum.active},
  })});
}
