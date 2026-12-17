/**
 * Physical printed-board-game workshop: six source-artwork-shaped cardboard
 * standees with real die-cut thickness and the eight source pages of the
 * IELLO 2026 rulebook on 3D paper. No invented character sculptures.
 */
import * as THREE from "../../s4/ui-directions/3d/vendor/three.module.js";
import {getDieCutContours,createPhysicalDieCut}
  from "../../s4/ui-directions/3d/diecut-standee.mjs";
import {initializeLanguage,getLanguage,setLanguage} from "./i18n/locale.mjs";

initializeLanguage();
const COPY={
  vi:{
    bookTitle:"SÁCH HƯỚNG DẪN · HAI TRANG 3D",
    bookHint:"CHẠM TRANG: ĐỌC GẦN · KÉO: DỜI · ⛶: HAI TRANG",
    bookStatus:"Bản tiếng Việt dàn trang riêng · kéo để di chuyển, cuộn/chụm để đọc.",
    page:"TRANG",edition:"BẢN DỊCH TIẾNG VIỆT",
    loading:"ĐANG NẠP BẢN IN…",
    source:"PDF GỐC (EN)",
    back:"← BÀN CHƠI",guide:"SÁCH HƯỚNG DẪN 3D",
    guideSub:"Hai trang lớn · 4 lượt mở · 8 trang",
    previous:"‹ TRƯỚC",next:"SAU ›",
    modelTitle:" · BẢN IN 3D",
    modelSource:"Hình in gốc, viền cắt theo alpha, bìa có độ dày thật trên đế gỗ.",
    modelHint:"KÉO: XOAY · CHỤM: ZOOM · R: ĐẶT LẠI",
    outline:"BÌA CẮT VIỀN 3D",
    modelError:"LỖI TẢI BẢN IN",
    pageError:"Không mở được trang luật",
    pairError:"Không tải được cặp trang",
  },
  en:{
    bookTitle:"RULEBOOK · TWO-PAGE 3D EDITION",
    bookHint:"TAP PAGE: READ CLOSE · DRAG: PAN · ⛶: TWO PAGES",
    bookStatus:"Original IELLO 2026 pages · drag to pan, scroll or pinch to read.",
    page:"PAGES",edition:"ORIGINAL IELLO 2026",
    loading:"LOADING PRINT…",
    source:"ORIGINAL PDF (EN)",
    back:"← BACK TO GAME",guide:"3D RULEBOOK",
    guideSub:"Two pages · 4 spreads · 8 pages",
    previous:"‹ PREVIOUS",next:"NEXT ›",
    modelTitle:" · 3D PRINT",
    modelSource:"Original printed standee, die-cut silhouette and real cardboard thickness.",
    modelHint:"DRAG: ROTATE · PINCH: ZOOM · R: RESET",
    outline:"3D DIE-CUT PRINT",
    modelError:"PRINT LOAD ERROR",
    pageError:"Cannot open rulebook page",
    pairError:"Cannot load page spread",
  },
};
const tr=key=>COPY[getLanguage()][key];

const MONSTERS=Object.freeze([
  {id:"godzilla",label:"GODZILLA"},
  {id:"mechagodzilla",label:"MECHAGODZILLA"},
  {id:"mothra",label:"MOTHRA"},
  {id:"rodan",label:"RODAN"},
  {id:"ghidorah",label:"KING GHIDORAH"},
  {id:"hedorah",label:"HEDORAH"},
]);
const ROOT="../../../";
const BOOK_BASE=ROOT+"assets/rulebook-model/s7/";
const $=selector=>document.querySelector(selector);
const embeddedInGame=window.parent!==window;
function returnToGame(){
  if(!embeddedInGame)return false;
  window.parent.postMessage({type:"s7:closePhysicalAsset"},window.location.origin);
  return true;
}
if(embeddedInGame){
  // Clicking "Back" or pressing Escape inside the 3D iframe must not
  // navigate the iframe to a nested game page. Close the parent's viewer.
  const backLink=document.querySelector('header a[href="index.html"]');
  if(backLink){
    backLink.textContent="← BÀN CHƠI";
    backLink.addEventListener("click",event=>{
      event.preventDefault();
      returnToGame();
    });
  }
  window.addEventListener("keydown",event=>{
    if(event.key!=="Escape")return;
    event.preventDefault();
    returnToGame();
  });
}
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const reducedMotion=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const textureLoader=new THREE.TextureLoader();
const modelCache=new Map();
// Two printed pages plus the two additional faces needed during a page turn.
// Each 4096px RGBA upload uses 64 MiB before renderer overhead.
const MAX_BOOK_TEXTURES=4;
const textureCache=new Map();
let disposedBookTextures=0;
const display=$("#viewport");
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(38,1,.05,130);
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:"high-performance"});
renderer.setClearColor(0x121819,0);
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.8));
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.55;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.domElement.style.touchAction="none";
display.insertBefore(renderer.domElement,display.querySelector(".toolbar"));
const ambient=new THREE.HemisphereLight(0xe7edeb,0x45504a,2.3);scene.add(ambient);
const key=new THREE.DirectionalLight(0xffe2b6,3.2);
key.position.set(-5,8,7);key.castShadow=true;
key.shadow.mapSize.set(1024,1024);
key.shadow.camera.left=-8;key.shadow.camera.right=8;
key.shadow.camera.top=8;key.shadow.camera.bottom=-8;
scene.add(key);
const fill=new THREE.DirectionalLight(0x93cbe3,2.1);
fill.position.set(6,4,-4);scene.add(fill);
const rim=new THREE.DirectionalLight(0xffffff,.75);
rim.position.set(1,6,-7);scene.add(rim);

const modelHolder=new THREE.Group();
const bookHolder=new THREE.Group();
scene.add(modelHolder,bookHolder);
const plinth=new THREE.Mesh(
  new THREE.CylinderGeometry(.65,.69,.165,56),
  new THREE.MeshPhysicalMaterial({color:0xe8d5b6,metalness:0,roughness:.91}),
);
plinth.position.y=.09;plinth.scale.z=.65;
plinth.receiveShadow=true;plinth.castShadow=true;
scene.add(plinth);
const plinthRim=new THREE.Mesh(
  new THREE.TorusGeometry(.65,.022,8,56),
  new THREE.MeshPhysicalMaterial({color:0xc2ac87,metalness:0,roughness:.91}),
);
plinthRim.rotation.x=Math.PI/2;
plinthRim.scale.y=.65;
plinthRim.position.y=.022;scene.add(plinthRim);
const floor=new THREE.Mesh(
  new THREE.PlaneGeometry(200,200),
  new THREE.ShadowMaterial({color:0x000000,opacity:.25}),
);
floor.rotation.x=-Math.PI/2;floor.position.y=-.31;
floor.receiveShadow=true;scene.add(floor);

let mode="monster",selected="godzilla",requested=0,ready=0;
let currentObject=null,worldSize=3.6,fitDistance=6.4,distance=6.4;
let yaw=.18,pitch=-.07,panX=0,panY=0,autospin=false;
let renderQueued=0,lastTime=0;
let bookPage=1,bookTurn=null,pendingBookPage=null,pageLoading=false,displayedBookPage=0;
let readingSide=null;
const pointers=new Map();
let gesture=null;
let lastInertia={yaw:0,pitch:0};

function updateCamera(){
  camera.position.set(panX,1.69+panY,distance);
  camera.lookAt(panX,1.69+panY,0);
  if(currentObject)currentObject.rotation.set(pitch,yaw,0,"YXZ");
}
function sizeCamera(){
  const w=Math.max(display.clientWidth,1),h=Math.max(display.clientHeight,1);
  renderer.setSize(w,h,false);
  camera.aspect=w/h;
  camera.updateProjectionMatrix();
  const available=Math.max(110,h-108);
  const fovRadian=camera.fov*Math.PI/180;
  const visibleWidth=mode==="guide"?BOOK_WIDTH+0.14:worldSize;
  const visibleHeight=mode==="guide"?BOOK_HEIGHT+0.14:worldSize;
  const f=visibleHeight*.5/Math.tan(fovRadian/2);
  fitDistance=Math.max(f*1.08*h/available,
    (visibleWidth*.5)/Math.tan(fovRadian/2)/camera.aspect*1.11);
  distance=clamp(distance,fitDistance*.40,fitDistance*2.0);
  invalidate();
}
function resetView(){
  if(mode==="guide"){fitView();return;}
  yaw=.18;pitch=-.07;panX=0;panY=0;autospin=false;
  $("#rotateAuto").setAttribute("aria-pressed","false");
  distance=fitDistance;
  updateCamera();invalidate();
}
function fitView(){
  readingSide=null;
  yaw=0;pitch=0;panX=0;panY=0;autospin=false;
  $("#rotateAuto").setAttribute("aria-pressed","false");
  distance=fitDistance;
  updateCamera();invalidate();
}
function zoom(factor){
  distance=clamp(distance*factor,fitDistance*(mode==="guide"?.16:.4),
    fitDistance*2);
  updateCamera();invalidate();
}
function invalidate(){
  if(!renderQueued)renderQueued=requestAnimationFrame(render);
}
function render(now=performance.now()){
  renderQueued=0;
  const delta=lastTime?clamp((now-lastTime)/1000,0,.065):1/60;
  lastTime=now;
  let active=false;
  if(autospin&&!reducedMotion&&mode==="monster"&&pointers.size===0){
    yaw+=delta*.42;active=true;
  }
  if(bookTurn){
    const t=clamp((now-bookTurn.startAt)/850,0,1);
    const ease=(1-Math.cos(Math.PI*t))*.5;
    bookTurn.pivot.rotation.y=bookTurn.sign*Math.PI*ease;
    bookTurn.pivot.position.z=.175+Math.sin(t*Math.PI)*.075;
    if(t>=1){
      bookPage=bookTurn.target;
      bookTurn.pivot.rotation.y=0;
      bookTurn.pivot.position.z=.175;
      applySpreadTextures(bookTurn.pair,bookPage);
      releaseTurnSheet();
      bookTurn=null;
      pageLoading=false;
      pruneBookTextures();
    }else active=true;
  }
  updateCamera();
  renderer.render(scene,camera);
  if(active)invalidate();
}
function loadDieCut(id){
  if(!modelCache.has(id)){
    modelCache.set(id,getDieCutContours().then(outlines=>{
      const entry=outlines.standees[id];
      if(!entry)throw new Error("No source artwork contour for "+id);
      return new Promise((resolve,reject)=>{
        const artworkUrl=new URL(ROOT+entry.png,import.meta.url).href;
        textureLoader.load(artworkUrl,texture=>{
          texture.colorSpace=THREE.SRGBColorSpace;
          texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
          const height=3.04;
          const width=height*entry.imageWidth/entry.imageHeight;
          const shape=createPhysicalDieCut({
            contour:entry.points,texture,width,height,thickness:.078,
          });
          shape.position.y=.20+height/2;
          resolve(shape);
        },undefined,reject);
      });
    }).catch(error=>{
      modelCache.delete(id);
      throw error;
    }));
  }
  return modelCache.get(id);
}
function modelStats(object){
  let triangles=0,meshes=0,materials=0;
  const seen=new Set();
  object.traverse(child=>{
    if(!child.isMesh)return;
    meshes++;
    if(child.geometry.index)
      triangles+=child.geometry.index.count/3;
    else triangles+=child.geometry.attributes.position.count/3;
    const mats=Array.isArray(child.material)?child.material:[child.material];
    for(const m of mats)if(!seen.has(m)){materials++;seen.add(m);}
    child.castShadow=true;
  });
  return {meshes,triangles:Math.round(triangles),materials};
}
function setSelected(id){
  if(!MONSTERS.some(m=>m.id===id))return;
  requested++;
  bookTurn=null;pendingBookPage=null;pageLoading=false;turnSheet.visible=false;
  const token=requested;
  mode="monster";selected=id;readingSide=null;
  document.body.dataset.mode="monster";
  $("#guideToggle").setAttribute("aria-pressed","false");
  for(const button of document.querySelectorAll(".figure"))
    button.setAttribute("aria-pressed",String(button.dataset.id===id));
  $("#rulebookOriginal").hidden=true;
  $("#rulebookVietnamese").hidden=true;
  $("#viewTitle").textContent=MONSTERS.find(m=>m.id===id).label+
    tr("modelTitle");
  $("#meshStats").textContent=tr("loading");
  $("#sourceStatus").textContent=tr("modelSource");
  $(".hint").textContent=tr("modelHint");
  modelHolder.visible=true;bookHolder.visible=false;
  plinth.visible=true;plinthRim.visible=true;
  // The book is not on screen. Release its 4K textures until it is reopened.
  releaseTurnSheet();
  setPageFace(leftLeaf,null);
  setPageFace(rightLeaf,null);
  displayedBookPage=0;
  pruneBookTextures();
  loadDieCut(id).then(object=>{
    if(token!==requested)return;
    modelHolder.clear();
    const box=new THREE.Box3().setFromObject(object);
    modelHolder.add(object);
    worldSize=Math.max(box.getSize(new THREE.Vector3()).y,
      box.getSize(new THREE.Vector3()).x,3);
    currentObject=modelHolder;
    ready++;
    const stats=modelStats(object);
    $("#meshStats").textContent=
      tr("outline")+" · "+
      stats.triangles.toLocaleString()+" TRI";
    sizeCamera();resetView();
  }).catch(error=>{
    if(token===requested){
      $("#meshStats").textContent=tr("modelError");
      $("#sourceStatus").textContent="Không tải được ảnh/viền cắt: "+error.message;
    }
  });
  invalidate();
}

// Two complete, independently printed square pages, folded around one spine.
// The previous 1-page book hid content beneath a paper slab and offered only
// one small page per click. The new spread is 1–2, 3–4, 5–6, 7–8.
const PAGE_WIDTH=3.19,PAGE_HEIGHT=3.19,BOOK_GAP=.052;
const BOOK_WIDTH=PAGE_WIDTH*2+BOOK_GAP+.18,BOOK_HEIGHT=PAGE_HEIGHT+.15;
const leftX=-(PAGE_WIDTH+BOOK_GAP)/2;
const rightX=-leftX;
const bookBacking=new THREE.Mesh(
  new THREE.BoxGeometry(BOOK_WIDTH,BOOK_HEIGHT,.105),
  new THREE.MeshPhysicalMaterial({color:0x644d3b,roughness:.89,metalness:0}),
);
bookBacking.position.z=-.025;
bookBacking.receiveShadow=true;
bookHolder.add(bookBacking);
const paperStack=new THREE.Group();
for(const x of [leftX,rightX]){
  const block=new THREE.Mesh(
    new THREE.BoxGeometry(PAGE_WIDTH+.022,PAGE_HEIGHT+.022,.075),
    new THREE.MeshPhysicalMaterial({color:0xe1dccb,roughness:.94,metalness:0}),
  );
  block.position.set(x,0,.077);
  paperStack.add(block);
}
bookHolder.add(paperStack);
const spine=new THREE.Mesh(
  new THREE.CylinderGeometry(.045,.045,PAGE_HEIGHT+.035,12),
  new THREE.MeshStandardMaterial({color:0x8c6c4d,roughness:.87}),
);
spine.position.set(0,0,.116);
bookHolder.add(spine);
function printMaterial(){
  return new THREE.MeshPhysicalMaterial({
    color:0xffffff,roughness:.94,metalness:0,depthWrite:true,
  });
}
function paperLeaf(name,x){
  const faceMaterials=Array.from({length:6},(_,i)=>i<4?
    new THREE.MeshPhysicalMaterial({color:0xdfd4be,roughness:.94}):
    printMaterial());
  const mesh=new THREE.Mesh(
    new THREE.BoxGeometry(PAGE_WIDTH,PAGE_HEIGHT,.024,18,1,1),
    faceMaterials,
  );
  mesh.name=name;
  mesh.position.set(x,0,.133);
  mesh.castShadow=true;
  mesh.receiveShadow=true;
  bookHolder.add(mesh);
  return mesh;
}
const leftLeaf=paperLeaf("IELLO printed left page",leftX);
const rightLeaf=paperLeaf("IELLO printed right page",rightX);
const pageRaycaster=new THREE.Raycaster();
function focusBookPage(side){
  if(mode!=="guide"||bookTurn||pageLoading)return;
  readingSide=side;
  yaw=0;pitch=0;autospin=false;
  // Start reading at the top-left of the printed page, not its centre.
  panX=(side==="left"?leftX:rightX)-PAGE_WIDTH*.26;
  // Begin near the upper part of the sheet; drag moves over printed text.
  panY=PAGE_HEIGHT*.3;
  distance=clamp(fitDistance*(display.clientWidth<760?.23:.41),
    fitDistance*.16,fitDistance*2);
  updateCamera();invalidate();
}
function focusTappedPage(clientX,clientY){
  if(mode!=="guide"||bookTurn||pageLoading)return;
  const rect=canvas.getBoundingClientRect();
  const pointer=new THREE.Vector2(
    ((clientX-rect.left)/rect.width)*2-1,
    -((clientY-rect.top)/rect.height)*2+1,
  );
  pageRaycaster.setFromCamera(pointer,camera);
  const hit=pageRaycaster.intersectObjects([leftLeaf,rightLeaf],false)[0];
  if(hit)focusBookPage(hit.object===leftLeaf?"left":"right");
}
const pivot=new THREE.Group();
pivot.position.set(0,0,.175);
const turnSheet=new THREE.Mesh(
  new THREE.BoxGeometry(PAGE_WIDTH,PAGE_HEIGHT,.021,24,1,1),
  Array.from({length:6},(_,i)=>i<4?
    new THREE.MeshPhysicalMaterial({color:0xdfd4be,roughness:.94}):
    printMaterial()),
);
turnSheet.name="Actual turnable paper leaf with front and reverse";
turnSheet.castShadow=true;
turnSheet.receiveShadow=true;
turnSheet.visible=false;
pivot.add(turnSheet);
bookHolder.add(pivot);
bookHolder.position.y=1.78;
bookHolder.visible=false;

function releaseTurnSheet(){
  turnSheet.visible=false;
  setPageFace(turnSheet,null);
  setReverseFace(turnSheet,null);
}
function pruneBookTextures(){
  const active=new Set();
  for(const leaf of [leftLeaf,rightLeaf])
    if(leaf.material[4].map)active.add(leaf.material[4].map);
  if(turnSheet.visible){
    for(const face of [4,5])
      if(turnSheet.material[face].map)active.add(turnSheet.material[face].map);
  }
  // A pair must survive while Promise.all awaits the slower page, even if
  // unrelated earlier texture requests finish in the meantime.
  const requestedPages=new Set();
  if(mode==="guide"&&pageLoading){
    const first=pendingBookPage??bookPage;
    for(const number of [first,first+1])
      requestedPages.add(getLanguage()+":"+number);
  }
  const limit=mode==="guide"?MAX_BOOK_TEXTURES:0;
  // Insertion order is LRU. An in-flight request can be removed; its late
  // callback disposes the image immediately instead of restoring the entry.
  for(const [key,entry] of textureCache){
    if(textureCache.size<=limit)break;
    if(requestedPages.has(key)||active.has(entry.texture))continue;
    textureCache.delete(key);
    if(entry.texture){entry.texture.dispose();disposedBookTextures++;}
  }
}
function pageTexture(page,lang=getLanguage()){
  const key=lang+":"+page;
  let entry=textureCache.get(key);
  if(!entry){
    const folder=lang==="vi"?"vi/":"";
    entry={texture:null,promise:null};
    textureCache.set(key,entry);
    entry.promise=new Promise((resolve,reject)=>{
      textureLoader.load(BOOK_BASE+folder+"page-"+String(page).padStart(2,"0")+".webp",
        tex=>{
          tex.colorSpace=THREE.SRGBColorSpace;
          // Printed pages are read front-on. Avoid the extra ~33% VRAM from
          // mipmaps; linear filtering is sufficient for these sheets.
          tex.generateMipmaps=false;
          tex.minFilter=THREE.LinearFilter;
          if(textureCache.get(key)===entry){
            entry.texture=tex;
            pruneBookTextures();
          }else{
            // A language/page change evicted this still-pending upload.
            tex.dispose();disposedBookTextures++;
          }
          resolve(tex);
        },undefined,reject);
    }).catch(error=>{
      if(textureCache.get(key)===entry)textureCache.delete(key);
      throw error;
    });
  }else{
    textureCache.delete(key);
    textureCache.set(key,entry);
  }
  pruneBookTextures();
  return entry.promise;
}
function setPageFace(mesh,texture){
  mesh.material[4].map=texture;
  mesh.material[4].needsUpdate=true;
}
function setReverseFace(mesh,texture){
  mesh.material[5].map=texture;
  mesh.material[5].needsUpdate=true;
}
function applySpreadTextures(pair,page){
  setPageFace(leftLeaf,pair[0]);
  setPageFace(rightLeaf,pair[1]);
  displayedBookPage=page;
  pendingBookPage=null;
  $("#meshStats").textContent=tr("page")+" "+page+"–"+(page+1)+
    " / 8 · "+tr("edition");
  $("#previousPage").disabled=page<=1;
  $("#nextPage").disabled=page>=7;
  $("#sourceStatus").textContent=tr("bookStatus");
  pruneBookTextures();
  invalidate();
}
function applyBookPage(page){
  const token=requested;
  pageLoading=true;
  $("#previousPage").disabled=true;
  $("#nextPage").disabled=true;
  Promise.all([pageTexture(page),pageTexture(page+1)]).then(pair=>{
    if(token!==requested||mode!=="guide"||bookPage!==page){
      pruneBookTextures();return;
    }
    pageLoading=false;
    applySpreadTextures(pair,page);
  }).catch(error=>{
    if(token!==requested||mode!=="guide"){
      pruneBookTextures();return;
    }
    pageLoading=false;
    pruneBookTextures();
    $("#sourceStatus").textContent=tr("pageError")+": "+error.message;
  });
}
function showBook(){
  requested++;
  bookTurn=null;
  pendingBookPage=null;
  pageLoading=false;
  pivot.rotation.y=0;
  pivot.position.z=.175;
  releaseTurnSheet();
  mode="guide";document.body.dataset.mode="guide";
  $("#guideToggle").setAttribute("aria-pressed","true");
  for(const b of document.querySelectorAll(".figure"))
    b.setAttribute("aria-pressed","false");
  $("#rulebookOriginal").hidden=false;
  $("#rulebookVietnamese").hidden=false;
  display.setAttribute("aria-label",tr("bookHint"));
  $("#viewTitle").textContent=tr("bookTitle");
  $("#meshStats").textContent=tr("page")+" "+bookPage+"–"+(bookPage+1)+" / 8";
  $("#previousPage").disabled=bookPage<=1;
  $("#nextPage").disabled=bookPage>=7;
  modelHolder.visible=false;bookHolder.visible=true;
  plinth.visible=false;plinthRim.visible=false;
  currentObject=bookHolder;worldSize=BOOK_WIDTH;
  $(".hint").textContent=tr("bookHint");
  sizeCamera();fitView();applyBookPage(bookPage);
}
function applyBookLanguage(){
  document.documentElement.lang=getLanguage();
  for(const button of document.querySelectorAll("[data-book-lang]")){
    button.setAttribute("aria-pressed",String(button.dataset.bookLang===getLanguage()));
  }
  $("#rulebookOriginal").textContent=tr("source");
  $("#guideToggle strong").textContent=tr("guide");
  $("#guideToggle small").textContent=tr("guideSub");
  $("#previousPage").textContent=tr("previous");
  $("#nextPage").textContent=tr("next");
  document.querySelector('header a[href="index.html"]').textContent=tr("back");
  if(mode!=="guide"){
    $("#viewTitle").textContent=MONSTERS.find(m=>m.id===selected).label+
      tr("modelTitle");
    $(".hint").textContent=tr("modelHint");
    $("#sourceStatus").textContent=tr("modelSource");
    return;
  }
  // Any earlier async texture/turn must not repaint the new language.
  requested++;
  // Preserve the selected spread even when its texture request has not
  // finished yet, or the page-turn animation is already in progress.
  if(pendingBookPage!==null)bookPage=pendingBookPage;
  else if(bookTurn)bookPage=bookTurn.target;
  pendingBookPage=null;
  bookTurn=null;pageLoading=false;releaseTurnSheet();
  pivot.rotation.y=0;pivot.position.z=.175;
  $("#viewTitle").textContent=tr("bookTitle");
  $(".hint").textContent=tr("bookHint");
  display.setAttribute("aria-label",tr("bookHint"));
  $("#meshStats").textContent=tr("loading");
  applyBookPage(bookPage);
}
function turnPage(step){
  if(mode!=="guide"||bookTurn||pageLoading)return;
  const next=bookPage+step*2;
  if(next<1||next>7)return;
  pageLoading=true;
  pendingBookPage=next;
  const token=requested;
  $("#previousPage").disabled=true;
  $("#nextPage").disabled=true;
  Promise.all([pageTexture(next),pageTexture(next+1)]).then(pair=>{
    if(mode!=="guide"||token!==requested){
      pruneBookTextures();return;
    }
    const forward=step>0;
    pivot.rotation.y=0;
    pivot.position.z=.175;
    turnSheet.position.x=forward?rightX:leftX;
    // Forward: current right page moves left; its reverse is the next left.
    // Backward: current left page moves right; its reverse is the prior right.
    setPageFace(turnSheet,
      forward?rightLeaf.material[4].map:leftLeaf.material[4].map);
    setReverseFace(turnSheet,forward?pair[0]:pair[1]);
    if(forward)setPageFace(rightLeaf,pair[1]);
    else setPageFace(leftLeaf,pair[0]);
    turnSheet.visible=true;
    bookTurn={target:next,startAt:performance.now(),pivot,
      sign:forward?-1:1,pair};
    if(reducedMotion){
      bookPage=next;bookTurn=null;pivot.rotation.y=0;
      pivot.position.z=.175;
      releaseTurnSheet();
      pageLoading=false;
      applySpreadTextures(pair,bookPage);
    }
    invalidate();
  }).catch(error=>{
    if(mode!=="guide"||token!==requested){
      pruneBookTextures();return;
    }
    pageLoading=false;
    pendingBookPage=null;
    pruneBookTextures();
    $("#previousPage").disabled=bookPage<=1;
    $("#nextPage").disabled=bookPage>=7;
    $("#sourceStatus").textContent=
      tr("pairError")+" "+next+"–"+(next+1)+": "+error.message;
  });
}

const canvas=renderer.domElement;
let tapStart=null;
function pair(){
  const [a,b]=[...pointers.values()];
  return a&&b?{
    span:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),
    x:(a.x+b.x)/2,y:(a.y+b.y)/2,
  }:null;
}
function startGesture(){
  if(pointers.size>=2){
    const both=pair();
    gesture={mode:"pinch",distance,span:both.span,x:both.x,y:both.y};
  }else if(pointers.size===1){
    const p=[...pointers.values()][0];
    gesture={mode:mode==="guide"?"pan":"orbit",x:p.x,y:p.y};
  }else gesture=null;
}
canvas.addEventListener("pointerdown",event=>{
  if(event.button!==0)return;
  if(mode==="guide"&&pointers.size===0)
    tapStart={x:event.clientX,y:event.clientY,at:performance.now()};
  pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  try{canvas.setPointerCapture(event.pointerId);}catch{/* OS pointer release */}
  startGesture();event.preventDefault();
});
canvas.addEventListener("pointermove",event=>{
  if(!pointers.has(event.pointerId))return;
  pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  if(pointers.size>=2){
    if(gesture?.mode!=="pinch")startGesture();
    const p=pair();
    distance=clamp(gesture.distance*gesture.span/p.span,
      fitDistance*.4,fitDistance*2);
    gesture.x=p.x;gesture.y=p.y;
  }else if(gesture){
    if(gesture.mode==="pan"){
      const worldPerPixel=2*distance*Math.tan(camera.fov*Math.PI/360)/
        Math.max(display.clientHeight,1);
      panX=clamp(panX-(event.clientX-gesture.x)*worldPerPixel,
        -PAGE_WIDTH*.9,PAGE_WIDTH*.9);
      panY=clamp(panY+(event.clientY-gesture.y)*worldPerPixel,
        -PAGE_HEIGHT*.65,PAGE_HEIGHT*.65);
    }else{
      yaw+=(event.clientX-gesture.x)*.008;
      pitch=clamp(pitch-(event.clientY-gesture.y)*.006,-1.18,1.18);
    }
    gesture.x=event.clientX;gesture.y=event.clientY;
    autospin=false;$("#rotateAuto").setAttribute("aria-pressed","false");
  }
  updateCamera();invalidate();
});
for(const type of ["pointerup","pointercancel","lostpointercapture"])
  canvas.addEventListener(type,event=>{
    if(!pointers.has(event.pointerId))return;
    if(type==="pointerup"&&tapStart&&pointers.size===1&&
       performance.now()-tapStart.at<600&&
       Math.hypot(event.clientX-tapStart.x,event.clientY-tapStart.y)<7)
      focusTappedPage(event.clientX,event.clientY);
    tapStart=null;
    pointers.delete(event.pointerId);startGesture();
  });
canvas.addEventListener("wheel",event=>{
  event.preventDefault();
  zoom(Math.exp(clamp(event.deltaY,-180,180)*.0015));
},{passive:false});
canvas.addEventListener("dblclick",fitView);
canvas.addEventListener("contextmenu",event=>event.preventDefault());
display.addEventListener("keydown",event=>{
  const commands={
    ArrowLeft:()=>{yaw-=.16;},
    ArrowRight:()=>{yaw+=.16;},
    ArrowUp:()=>{pitch=clamp(pitch+.14,-1.18,1.18);},
    ArrowDown:()=>{pitch=clamp(pitch-.14,-1.18,1.18);},
    "+":()=>zoom(.86),"=":()=>zoom(.86),
    "-":()=>zoom(1.16),
    "0":fitView,r:resetView,R:resetView,
    PageDown:()=>turnPage(1),PageUp:()=>turnPage(-1),
  };
  const cmd=commands[event.key];
  if(!cmd)return;
  event.preventDefault();cmd();invalidate();
});
$("#zoomOut").addEventListener("click",()=>zoom(1.23));
$("#zoomIn").addEventListener("click",()=>zoom(.81));
$("#fitView").addEventListener("click",fitView);
$("#rotateAuto").addEventListener("click",()=>{
  autospin=!autospin&&!reducedMotion;
  $("#rotateAuto").setAttribute("aria-pressed",String(autospin));
  invalidate();
});
$("#guideToggle").addEventListener("click",()=>{
  if(mode==="guide")setSelected(selected);
  else showBook();
});
for(const button of document.querySelectorAll("[data-book-lang]")){
  button.addEventListener("click",()=>setLanguage(button.dataset.bookLang));
}
window.addEventListener("s7:languagechange",applyBookLanguage);
$("#previousPage").addEventListener("click",()=>turnPage(-1));
$("#nextPage").addEventListener("click",()=>turnPage(1));
for(const button of document.querySelectorAll(".figure"))
  button.addEventListener("click",()=>setSelected(button.dataset.id));

new ResizeObserver(()=>sizeCamera()).observe(display);
document.addEventListener("visibilitychange",()=>{
  if(!document.hidden)invalidate();else lastTime=0;
});
const params=new URLSearchParams(window.location.search);
applyBookLanguage();
if(params.get("guide")==="1")showBook();
else setSelected(MONSTERS.some(m=>m.id===params.get("id"))?params.get("id"):"godzilla");
if(params.has("qa")||params.has("test")){
  Object.defineProperty(window,"__kaijuWorkshopQa",{configurable:true,
    value:()=>({
      mode,selected,loadedModels:modelCache.size,ready,
      visibleModelMeshes:currentObject?.children?.length??0,
      figureCount:MONSTERS.length,
      figureType:mode==="monster"?
        currentObject?.children?.[0]?.userData.type??null:null,
      thickness:mode==="monster"?
        currentObject?.children?.[0]?.userData.thickness??null:null,
      requestedPage:bookPage,pageCount:8,
      language:getLanguage(),
      readingSide,
      spreadCount:4,
      displayedPages:[displayedBookPage,displayedBookPage+1],
      bookTurnActive:!!bookTurn,
      pendingBookPage,
      turnSheetVisible:turnSheet.visible,
      turnAngleRadians:pivot.rotation.y,
      pageLoading,
      displayedBookPage,
      frontTextureLoaded:!!leftLeaf.material[4].map&&
        !!rightLeaf.material[4].map,
      textureCacheLimit:MAX_BOOK_TEXTURES,
      textureCacheSize:textureCache.size,
      textureCacheKeys:[...textureCache.keys()],
      textureCacheReady:[...textureCache.values()].filter(e=>!!e.texture).length,
      disposedBookTextures,
      frontTextureSource:leftLeaf.material[4].map?.image?.currentSrc||
        leftLeaf.material[4].map?.image?.src||null,
      rightTextureSource:rightLeaf.material[4].map?.image?.currentSrc||
        rightLeaf.material[4].map?.image?.src||null,
      underlayTextureLoaded:!!leftLeaf.material[4].map&&
        !!rightLeaf.material[4].map,
      leftPagePlaneZ:leftLeaf.position.z+.012,
      rightPagePlaneZ:rightLeaf.position.z+.012,
      frontPlaneZ:leftLeaf.position.z+.012,
      paperStackTopZ:.077+.075/2,
      camera:{yaw,pitch,distance,fitDistance,panX,panY},
      pageMapped:!!leftLeaf.material[4].map&&
        !!rightLeaf.material[4].map,
    }),
  });
}
