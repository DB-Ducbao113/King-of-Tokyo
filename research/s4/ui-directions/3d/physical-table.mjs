/**
 * Product-reference-driven physical tabletop for the 2026 Godzilla edition.
 *
 * Authentic manufacturing shapes take precedence over a cinematic diorama:
 * FLAT illustrated board, printed cardboard standees on oval wooden bases,
 * flat Monster boards, red/blue Tokyo discs, green wooden Energy flashes and paper
 * cards. 3D is in component thickness, materials, light and camera.
 *
 * Board/monster art uses private retail-photo rectification from
 * physical-assets/board. Standees use photographic die-cut crops from
 * physical-assets/standees. This must not be presented as publisher-native
 * 4K scan or as an asset licensed for public redistribution.
 */
import * as THREE from "./vendor/three.module.js";
import {createPhysicalDieCut,getDieCutContours} from "./diecut-standee.mjs";
import {TABLE_SURFACE} from "./dice-motion.mjs";
import {
  TOKEN_PHYSICAL_SPEC,
  makeWoodenEnergyFlashGeometry,woodenEnergyFlashMaterials,
  makeWoodenDiceTokenGeometry,makeDiceTokenInkTexture,createWoodenDiceToken,
} from "./physical-tokens.mjs";

const PREFIX="research/s4/ui-directions/3d/physical-assets/";
const BOARD=PREFIX+"board/";
const STANDEES=PREFIX+"standees/";
const ROSTER=PREFIX+"roster-expansion/";
const BOARD_THICKNESS=.13;
const BOARD_TOP=TABLE_SURFACE+BOARD_THICKNESS;
const MONSTER_BOARD_TOP=TABLE_SURFACE+.057;

function mat(color,rough=.9,metal=0){
  return new THREE.MeshStandardMaterial({color,roughness:rough,metalness:metal});
}

function box(scene,w,h,d,color,x,y,z){
  const item=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),
    typeof color==="number"?mat(color):color);
  item.position.set(x,y,z);
  item.receiveShadow=true;item.castShadow=true;scene.add(item);
  return item;
}

function round(scene,r,h,color,x,y,z,segments=64){
  const item=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,segments),
    typeof color==="number"?mat(color):color);
  item.position.set(x,y,z);item.castShadow=true;item.receiveShadow=true;
  scene.add(item);return item;
}

function paperTexture(label,background="#f3e8d1",ink="#963d36",font=95){
  const canvas=document.createElement("canvas");
  canvas.width=512;canvas.height=512;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle=background;ctx.fillRect(0,0,512,512);
  ctx.fillStyle=ink;ctx.textBaseline="middle";ctx.textAlign="center";
  ctx.font="900 "+font+"px 'Hiragino Kaku Gothic ProN', sans-serif";
  if(label==="東京") {
    ctx.fillText("東",256,193);ctx.fillText("京",256,310);
  }else if(label==="東京湾"){
    ctx.font="900 92px 'Hiragino Kaku Gothic ProN', sans-serif";
    ctx.fillText("東",170,185);ctx.fillText("京",335,185);
    ctx.fillText("湾",256,320);
  }else ctx.fillText(label,256,254);
  const t=new THREE.CanvasTexture(canvas);
  t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
}

function redBlueDisk(scene,{x,z,r,base,print,ink,label}){
  const topY=BOARD_TOP+.0375;
  const wood=mat(base,.83);
  round(scene,r,.075,wood,x,topY,z);
  const map=paperTexture(label,print,ink,90);
  const top=new THREE.Mesh(
    new THREE.CircleGeometry(r*.91,64),
    new THREE.MeshStandardMaterial({map,roughness:.92,metalness:0,side:THREE.DoubleSide}));
  top.rotation.x=-Math.PI/2;
  top.position.set(x,topY+.042,z);top.receiveShadow=true;scene.add(top);
  const rim=new THREE.Mesh(new THREE.TorusGeometry(r*.95,.027,8,64),wood);
  rim.rotation.x=-Math.PI/2;rim.position.set(x,topY+.035,z);
  rim.castShadow=true;rim.receiveShadow=true;scene.add(rim);
  return {x,z,mesh:top,surface:topY+.062};
}

function cardboardBoard(scene,texture,x,y,z,w=2.55,h=1.77,rotation=0){
  const edge=new THREE.Mesh(
    new THREE.BoxGeometry(w,.057,h),mat(0xc7bba5,.9));
  edge.position.set(x,y,z);edge.rotation.y=rotation;edge.castShadow=true;
  edge.receiveShadow=true;scene.add(edge);
  const front=new THREE.Mesh(
    new THREE.PlaneGeometry(w-.024,h-.024),
    new THREE.MeshStandardMaterial({map:texture,roughness:.93,metalness:0,side:THREE.DoubleSide}));
  front.rotation.x=-Math.PI/2;front.rotation.z=0;
  front.rotation.order="YXZ";front.rotation.y=rotation;
  front.position.set(x,y+.031,z);
  front.receiveShadow=true;scene.add(front);
  return {edge,front};
}

function standeeGroup(scene,texture,id,{
  width=2.1,height=2.25,x=0,z=0,angle=0,
}={}){
  const group=new THREE.Group();
  group.name="printed-2026-standee-"+id;
  group.position.set(x,TABLE_SURFACE,z);
  group.userData.target=new THREE.Vector3(x,TABLE_SURFACE,z);
  group.userData.outside=group.position.clone();
  group.userData.faceAngle=angle;
  group.userData.modelWidth=width;
  group.userData.modelHeight=height;
  scene.add(group);

  // Official photographed component uses a pale wooden, low, oval
  // base, rather than a full 3D sculpted monster figure.
  const wood=mat(0xe8d5b6,.87,.01);
  const foot=new THREE.Mesh(new THREE.CylinderGeometry(.60,.67,.175,50),wood);
  foot.scale.z=.59;foot.castShadow=true;foot.receiveShadow=true;
  foot.position.y=.09;group.add(foot);
  const rim=new THREE.Mesh(new THREE.CylinderGeometry(.62,.65,.025,50),
    mat(0xcbb895,.91));
  rim.scale.z=.60;rim.position.y=.025;group.add(rim);
  const groove=new THREE.Mesh(new THREE.BoxGeometry(.77,.015,.09),mat(0x9b8365));
  groove.position.y=.186;group.add(groove);
  const card=new THREE.Mesh(
    new THREE.PlaneGeometry(width,height),
    new THREE.MeshStandardMaterial({
      map:texture,transparent:true,alphaTest:.18,side:THREE.DoubleSide,
      roughness:.89,metalness:0,depthWrite:true,
    })
  );
  card.name=id+"-diecut-cardboard";
  card.position.y=.17+height/2;
  card.rotation.y=angle;
  card.castShadow=true;card.receiveShadow=false;group.add(card);
  // This flat plane remains visible only if the optional real cardboard
  // contour cannot load. The 3D mode wraps the SAME artwork, never an
  // invented creature sculpture.
  group.userData.artworkTexture=texture;
  return group;
}

function addTokens(scene,random){
  const energyWood=woodenEnergyFlashMaterials();
  const tokens=[];
  const energyCubes=[];
  const energyGeometry=makeWoodenEnergyFlashGeometry();
  for(let i=0;i<22;i++){
    const x=8.5+Math.floor(i%6)*.44+(random()-.5)*.07;
    const z=-6.0+Math.floor(i/6)*.48+(random()-.5)*.06;
    const e=new THREE.Mesh(energyGeometry,energyWood);
    e.name="green-wooden-energy-flash-"+i;
    e.position.set(x,-.09,z);e.castShadow=true;e.receiveShadow=true;scene.add(e);
    // Wood lies flat on the tabletop. Avoid tilt causing intersections.
    e.rotation.y=random()*Math.PI*2;
    e.userData.target=e.position.clone();
    e.userData.owner="bank";
    e.userData.physicalType=TOKEN_PHYSICAL_SPEC.energy.name;
    e.userData.isActualCube=false;
    energyCubes.push(e);
    tokens.push(e);
  }
  const tokenGeometry=makeWoodenDiceTokenGeometry();
  const tokenPrint=makeDiceTokenInkTexture();
  for(let i=0;i<12;i++){
    const x=8.5+(i%6)*.44,z=2.8+Math.floor(i/6)*.47;
    const token=createWoodenDiceToken(tokenGeometry,tokenPrint);
    token.position.set(x,TABLE_SURFACE,z);
    token.rotation.y=[-.13,.11,-.06,.08,0,.16][i%6];
    token.name="black-gold-wooden-dice-token-"+i;
    scene.add(token);tokens.push(token);
  }
  return {tokens,energyCubes};
}

function counterChip(scene,{x,z,label,color,ink}){
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext("2d");
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  const base=round(scene,.295,.08,mat(0xd7c2a0,.92),x,MONSTER_BOARD_TOP+.04,z,48);
  const top=new THREE.Mesh(new THREE.CircleGeometry(.282,48),
    new THREE.MeshStandardMaterial({map:texture,roughness:.94,metalness:0}));
  top.rotation.x=-Math.PI/2;
  top.position.set(x,MONSTER_BOARD_TOP+.083,z);
  top.receiveShadow=true;
  scene.add(top);
  let value;
  function setValue(next){
    if(value===next)return;
    value=next;
    ctx.fillStyle=color;
    ctx.fillRect(0,0,256,256);
    ctx.strokeStyle=ink;
    ctx.lineWidth=10;
    ctx.beginPath();
    ctx.arc(128,128,116,0,Math.PI*2);
    ctx.stroke();
    ctx.textAlign="center";
    ctx.fillStyle=ink;
    ctx.font="bold 46px Arial, sans-serif";
    ctx.fillText(label,128,76);
    ctx.font="900 "+(next>=100?88:110)+"px Arial, sans-serif";
    ctx.fillText(String(next),128,184);
    texture.needsUpdate=true;
  }
  setValue(0);
  return {base,top,get value(){return value;},setValue};
}

function addPlayerBoards(scene,texture,x,z){
  const board=cardboardBoard(scene,texture,x,TABLE_SURFACE+.057/2,z,2.45,1.67,0);
  // Small numbered cardboard chips physically sit on each monster
  // board. The S4 engine stays authoritative for their displayed values.
  const counters={
    hp:counterChip(scene,{x:x-.78,z:z+.38,label:"HP",
      color:"#eee3c9",ink:"#7a443b"}),
    vp:counterChip(scene,{x,z:z+.38,label:"VP",
      color:"#e0d5b9",ink:"#45574d"}),
    energy:counterChip(scene,{x:x+.78,z:z+.38,label:"E",
      color:"#d7d9b7",ink:"#315537"}),
  };
  return {...board,counters};
}

export function createPhysicalTable({
  scene,palette,assetTexture,random=Math.random,
  playerIds=["mechagodzilla","godzilla","mothra"],
  figureStyle="standee",
  onModelReady=()=>{},
}){
  const groundMat=new THREE.MeshStandardMaterial({
    color:palette.ground,roughness:.91,metalness:0,
  });
  const expanded=playerIds.length>3;
  const depth=expanded?22:17;
  const ground=box(scene,27,.56,depth,groundMat,0,-.45,0);
  const trim=box(scene,27.25,.14,depth+.2,0xad916b,0,-.75,0);
  const boardMat=mat(0xf2e8cd,.93);
  const board=box(scene,11.7,BOARD_THICKNESS,11.7,boardMat,-2.05,TABLE_SURFACE+BOARD_THICKNESS/2,-.98);
  // The real game has a flat printed board, not raised skyscrapers.
  const print=assetTexture(BOARD+"tokyo-physical-board-2048.webp");
  const top=new THREE.Mesh(new THREE.PlaneGeometry(11.6,11.6),
    new THREE.MeshStandardMaterial({
      map:print,color:0xffffff,roughness:.96,metalness:0,
      side:THREE.DoubleSide,
    }));
  top.rotation.x=-Math.PI/2;
  top.position.set(-2.05,BOARD_TOP+.002,-.98);
  top.receiveShadow=true;scene.add(top);
  const fold=box(scene,11.45,.008,.008,mat(0xd3ccae,.96),
    -2.05,BOARD_TOP+.006,-.98);
  fold.material.transparent=true;fold.material.opacity=.35;

  // The photographer's board image already includes the red disk.
  // An actual mesh now covers the same spot so its physical height
  // and shadows are visible with any camera angle.
  const city=redBlueDisk(scene,{
    x:-3.63,z:-1.42,r:.86,base:0xb74740,
    print:"#bc554a",ink:"#f0e8d2",label:"東京"
  });
  const bay=redBlueDisk(scene,{
    x:.75,z:1.55,r:.76,base:0x244657,
    print:"#31586a",ink:"#f5d9bf",label:"東京湾"
  });

  // Only seat the selected roster; the extended seats use the same state.
  const playerBoards=[
    {id:"godzilla",x:-10.1,z:-4.9},
    {id:"mechagodzilla",x:-10.1,z:-2.85},
    {id:"mothra",x:-10.1,z:-.8},
    {id:"rodan",x:-6.5,z:-8.5,extended:true},
    {id:"hedorah",x:-2.6,z:-8.5,extended:true},
    {id:"ghidorah",x:1.3,z:-8.5,extended:true},
  ].filter(c=>playerIds.includes(c.id)).map(c=>({
    ...c,mesh:addPlayerBoards(scene,
      assetTexture((c.extended?ROSTER:BOARD)+c.id+"-monster-board.webp"),c.x,c.z),
  }));

  const sprites=[
    // The cutouts are deliberately large in relation to the board,
    // matching the real retail standees (not tiny map miniatures).
    {id:"godzilla",x:-8.65,z:.55,width:3.00,height:3.07,angle:-.24},
    {id:"mechagodzilla",x:-8.9,z:4.65,width:3.02,height:3.20,angle:.14},
    {id:"mothra",x:4.65,z:4.45,width:3.16,height:3.09,angle:-.19},
    {id:"rodan",x:-6.5,z:-10,width:3.1,height:2.81,angle:.1,extended:true},
    {id:"hedorah",x:-2.6,z:-10,width:3,height:2.84,angle:0,extended:true},
    {id:"ghidorah",x:1.3,z:-10,width:3.4,height:3.04,angle:-.1,extended:true},
  ].filter(spot=>playerIds.includes(spot.id)).map(spot=>standeeGroup(scene,
    assetTexture((spot.extended?ROSTER:STANDEES)+spot.id+".png"),spot.id,spot
  ));
  const monsterById=Object.fromEntries(sprites.map(x=>[
    x.userData.monsterId=x.name.replace("printed-2026-standee-",""),x
  ]));
  const sculptStatus={requested:0,loaded:0,failed:0};
  // The live tabletop must retain the printed 2026 artwork. 3D means
  // cardboard thickness, a shaped die-cut edge and shadow—not a monster
  // figure imagined from spheres/limbs. The existing flat image is the
  // reliable fallback until the contour finishes loading.
  if(figureStyle==="diecut"){
    sculptStatus.requested=sprites.length;
    void getDieCutContours().then(data=>{
      for(const standee of sprites){
        const id=standee.userData.monsterId;
        try{
          const item=data.standees[id];
          if(!item?.points?.length)throw new Error("Missing cutout "+id);
          const printed=standee.children.find(child=>
            child.name===id+"-diecut-cardboard");
          if(!printed)throw new Error("No print layer "+id);
          const shape=createPhysicalDieCut({
            contour:item.points,texture:standee.userData.artworkTexture,
            width:standee.userData.modelWidth,
            height:standee.userData.modelHeight,
          });
          shape.name=id+"-diecut-cardboard";
          shape.position.copy(printed.position);
          shape.rotation.copy(printed.rotation);
          standee.add(shape);
          printed.visible=false;
          printed.name=id+"-fallback-flat-print";
          standee.userData.figureType="original-artwork-diecut-3d";
          standee.userData.cardboardThickness=shape.userData.thickness;
          standee.userData.contourPoints=shape.userData.pointCount;
          sculptStatus.loaded++;
        }catch{
          standee.userData.figureType="standee-fallback";
          sculptStatus.failed++;
        }
      }
      onModelReady();
    }).catch(()=>{
      for(const standee of sprites)
        standee.userData.figureType="standee-fallback";
      sculptStatus.failed=sprites.length;
      onModelReady();
    });
  }

  const {tokens,energyCubes}=addTokens(scene,random);
  const boardById=Object.fromEntries(playerBoards.map(board=>[board.id,board]));
  function updatePlayers(players){
    let allocated=0;
    for(const player of players){
      const monsterBoard=boardById[player.id];
      if(monsterBoard){
        monsterBoard.mesh.counters.hp.setValue(player.hp);
        monsterBoard.mesh.counters.vp.setValue(player.vp);
        monsterBoard.mesh.counters.energy.setValue(player.energy);
        // The 22 model cubes are a visual sample, not a limit on game
        // Energy. Numeric chips always show the exact engine quantity.
        // The name energyCubes remains for the S4 compatibility interface.
        // The 2026 mesh is actually a green wooden Energy Flash.
        const shown=Math.min(player.energy,9,energyCubes.length-allocated);
        for(let i=0;i<shown;i++){
          const cube=energyCubes[allocated++];
          cube.userData.owner=player.id;
          cube.userData.target.set(
            (monsterBoard.extended?monsterBoard.x+1.45:-12.45)+(i%3)*.36,
            -.09,monsterBoard.z-.38+Math.floor(i/3)*.35
          );
        }
      }
      const standee=monsterById[player.id];
      if(!standee)continue;
      const destination=standee.userData.outside.clone();
      if(player.tokyo==="city"){
        destination.set(city.x,city.surface,city.z);
      }else if(player.tokyo==="bay"){
        destination.set(bay.x,bay.surface,bay.z);
      }
      if(!player.alive){
        standee.visible=false;continue;
      }
      standee.visible=true;
      standee.userData.target.copy(destination);
    }
    // All unallocated cubes remain in the communal supply.
    for(let i=allocated;i<energyCubes.length;i++){
      const cube=energyCubes[i];
      const n=i-allocated;
      cube.userData.owner="bank";
      cube.userData.target.set(8.5+(n%6)*.44,-.09,-6.0+Math.floor(n/6)*.48);
    }
  }
  function getResources(){
    return playerBoards.map(board=>({
      id:board.id,
      hp:board.mesh.counters.hp.value,
      vp:board.mesh.counters.vp.value,
      energy:board.mesh.counters.energy.value,
      visibleEnergyCubes:energyCubes.filter(c=>c.userData.owner===board.id).length,
    }));
  }

  function setLightingStyle(next,pal){
    // Printed artwork does not change hue across styles: only the
    // real table surface and surrounding photographic light change.
    ground.material.color.setHex(pal.ground);
    trim.material.color.setHex(pal.trim);
    for(const standee of sprites){
      const printed=standee.children.find(c=>
        c.name?.endsWith("-diecut-cardboard")||
        c.name?.endsWith("-fallback-flat-print"));
      if(printed)
        printed.rotation.y=standee.userData.faceAngle+
          (next==="noir"?.12:next==="duel"?-.05:0);
    }
  }
  function tick(dt,reduced=false){
    for(const standee of sprites){
      const t=standee.userData.target;
      if(t)standee.position.lerp(t,reduced?1:Math.min(1,dt*6.5));
    }
    for(const cube of energyCubes)
      cube.position.lerp(cube.userData.target,reduced?1:Math.min(1,dt*7));
  }
  return {
    ground,trim,board,boardPrint:top,city,bay,
    playerBoards,standees:sprites,tokens,getResources,
    get tokenGeometryAudit(){
      const diceTokens=tokens.filter(item=>
        item.userData.type===TOKEN_PHYSICAL_SPEC.diceToken.name);
      const energyResting=energyCubes.every(item=>{
        item.geometry.computeBoundingBox();
        return Math.abs(item.position.y+
          item.geometry.boundingBox.min.y-TABLE_SURFACE)<.003;
      });
      return {
        energy:{
          count:energyCubes.length,
          type:TOKEN_PHYSICAL_SPEC.energy.name,
          physicalWood:energyCubes.every(item=>
            item.geometry instanceof THREE.ExtrudeGeometry&&
            item.userData.physicalType===TOKEN_PHYSICAL_SPEC.energy.name),
          restingOnTable:energyResting,
          thickness:TOKEN_PHYSICAL_SPEC.energy.thickness,
        },
        diceTokens:{
          count:diceTokens.length,
          type:TOKEN_PHYSICAL_SPEC.diceToken.name,
          physicalWood:diceTokens.every(item=>
            item.children[0]?.geometry instanceof THREE.ExtrudeGeometry),
          printedGoldIcon:diceTokens.every(item=>
            !!item.children[1]?.material?.map),
          thickness:TOKEN_PHYSICAL_SPEC.diceToken.thickness,
          canRollAsDie:false,
        },
      };
    },
    get monsterModels(){return {
      requested:sculptStatus.requested,loaded:sculptStatus.loaded,
      failed:sculptStatus.failed,
      typeById:Object.fromEntries(sprites.map(s=>[
        s.userData.monsterId,s.userData.figureType??"standee",
      ])),
    };},
    componentCounts:Object.freeze({
      printedTokyoBoards:1,
      woodenLocationDiscs:2,
      cardboardStandees:sprites.length,
      cardboardMonsterBoards:playerBoards.length,
      woodenEnergyCubes:22, // Legacy API; render is Energy Flash geometry.
      blackGoldDiceTokens:12,
    }),
    updatePlayers,setLightingStyle,tick,
  };
}
