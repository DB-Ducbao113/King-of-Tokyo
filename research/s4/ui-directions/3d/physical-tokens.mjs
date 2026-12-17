/**
 * King of Tokyo: Godzilla (2026) real-component tokens.
 *
 * Reference: IELLO 2026 EN rulebook, printed page 3, and licensed-game
 * component flat-lay "KOT-Godzilla_3D-content_EN_Light" used for comparison.
 *
 * Energy: opaque dark-green angular painted WOOD FLASHES, not translucent
 * cubes and not a decorative yellow bolt icon.
 * Dice Token: small, black rounded-square wooden chip with a GOLD outlined
 * die graphic on top; it is NOT one of the two rollable black dice.
 *
 * All artwork here is locally drawn geometry/ink; no source photographs are
 * embedded in the scene or distributed by this module.
 */
import * as THREE from "./vendor/three.module.js";
import {TABLE_SURFACE} from "./dice-motion.mjs";

const FLASH_THICKNESS=.135;
const TOKEN_THICKNESS=.072;
const toBottom=(geometry,target=0)=>{
  geometry.computeBoundingBox();
  geometry.translate(0,target-geometry.boundingBox.min.y,0);
  geometry.computeBoundingBox();
  geometry.computeVertexNormals();
  return geometry;
};

export const TOKEN_PHYSICAL_SPEC=Object.freeze({
  energy:{
    name:"painted-wood-energy-flash",material:"painted wood",
    countVisualSample:22,thickness:FLASH_THICKNESS,
    color:0x36553b,icon:"none",
  },
  diceToken:{
    name:"printed-black-wooden-dice-token",material:"painted wood",
    count:12,thickness:TOKEN_THICKNESS,
    color:0x191b1c,icon:"gold cube outline",
  },
});
// Each physical piece has its own transform and shadow, but the twelve
// tokens share one geometry, one stamp texture and three GPU materials.
const sharedDiceTokenMaterials=new WeakMap();
function diceTokenMaterials(inkTexture){
  const reused=sharedDiceTokenMaterials.get(inkTexture);
  if(reused)return reused;
  const shared={
    body:[
      new THREE.MeshStandardMaterial({
        color:0x1b1c20,roughness:.85,metalness:0,
      }),
      new THREE.MeshStandardMaterial({
        color:0x111417,roughness:.88,metalness:0,
      }),
    ],
    ink:new THREE.MeshStandardMaterial({
      map:inkTexture,color:0xffffff,transparent:true,
      alphaTest:.08,roughness:.81,metalness:0,
      side:THREE.FrontSide,depthWrite:false,
    }),
  };
  sharedDiceTokenMaterials.set(inkTexture,shared);
  return shared;
}

function energyOutline(){
  // Angular Z/lightning silhouette seen in IELLO's actual green pieces.
  // Keeping the same icon geometry from the earlier table, but correcting
  // the physical bevel/wood material/orientation and support height.
  const path=new THREE.Shape();
  path.moveTo(-.058,.190);
  path.lineTo(.159,.190);
  path.lineTo(.024,.028);
  path.lineTo(.132,.028);
  path.lineTo(-.128,-.190);
  path.lineTo(-.045,-.026);
  path.lineTo(-.164,-.026);
  path.closePath();
  return path;
}

/** Shared mesh geometry for all green painted-wood lightning pieces. */
export function makeWoodenEnergyFlashGeometry(){
  const g=new THREE.ExtrudeGeometry(energyOutline(),{
    depth:FLASH_THICKNESS-.024,steps:1,curveSegments:2,
    bevelEnabled:true,bevelSegments:2,
    bevelThickness:.012,bevelSize:.009,
  });
  g.rotateX(-Math.PI/2);
  // Existing table owns these objects as movable meshes at y=-.09. Their
  // lowest surface must rest exactly on the wooden table y=-.17.
  return toBottom(g,TABLE_SURFACE-(-.09));
}

export function woodenEnergyFlashMaterials(){
  return [
    new THREE.MeshStandardMaterial({
      color:0x34563d,roughness:.94,metalness:0,
    }),
    new THREE.MeshStandardMaterial({
      color:0x263e2d,roughness:.91,metalness:0,
    }),
  ];
}

function roundedSquare(side,radius){
  const x=-side/2,y=-side/2;
  const s=new THREE.Shape();
  s.moveTo(x+radius,y);
  s.lineTo(x+side-radius,y);
  s.quadraticCurveTo(x+side,y,x+side,y+radius);
  s.lineTo(x+side,y+side-radius);
  s.quadraticCurveTo(x+side,y+side,x+side-radius,y+side);
  s.lineTo(x+radius,y+side);
  s.quadraticCurveTo(x,y+side,x,y+side-radius);
  s.lineTo(x,y+radius);
  s.quadraticCurveTo(x,y,x+radius,y);
  s.closePath();
  return s;
}

/** Actual rounded 3D chip; lying flat with its base on local y=0. */
export function makeWoodenDiceTokenGeometry(){
  const g=new THREE.ExtrudeGeometry(roundedSquare(.302,.046),{
    depth:TOKEN_THICKNESS-.020,steps:1,curveSegments:8,
    bevelEnabled:true,bevelSegments:3,
    bevelThickness:.010,bevelSize:.007,
  });
  g.rotateX(-Math.PI/2);
  return toBottom(g,0);
}

/** Print the original-style gold D6 outline into a *transparent* ink layer. */
export function makeDiceTokenInkTexture(){
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=512;
  const ctx=canvas.getContext("2d");
  if(!ctx)throw new Error("Dice Token stamp needs a 2D canvas");
  ctx.clearRect(0,0,512,512);
  ctx.strokeStyle="#d5ab66";
  ctx.lineWidth=25;
  ctx.lineJoin="round";
  ctx.lineCap="round";
  // Isometric outline: three visible faces and central vertex.
  ctx.beginPath();
  ctx.moveTo(256,74);
  ctx.lineTo(401,154);
  ctx.lineTo(399,338);
  ctx.lineTo(256,431);
  ctx.lineTo(109,339);
  ctx.lineTo(109,154);
  ctx.closePath();
  ctx.moveTo(109,154);
  ctx.lineTo(255,241);
  ctx.lineTo(401,154);
  ctx.moveTo(255,241);
  ctx.lineTo(256,431);
  ctx.stroke();
  // Printed wood grain and minor gold tint variations are deliberately not
  // extrapolated from low-res retail photography.
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=8;
  texture.generateMipmaps=true;
  return texture;
}

/** Two real sidewalls + a subtle top ink plane; never a flat square chip. */
export function createWoodenDiceToken(geometry,inkTexture){
  if(!(geometry instanceof THREE.ExtrudeGeometry)||!inkTexture)
    throw new TypeError("Dice Token needs a wooden solid and printed ink");
  const group=new THREE.Group();
  group.name="authentic-black-gold-wooden-dice-token";
  const materials=diceTokenMaterials(inkTexture);
  const body=new THREE.Mesh(geometry,materials.body);
  body.name="beveled-rounded-black-wooden-chip";
  body.castShadow=true;
  body.receiveShadow=true;
  const gold=new THREE.Mesh(
    new THREE.PlaneGeometry(.232,.232),
    materials.ink,
  );
  gold.name="printed-gold-die-outline";
  gold.rotation.x=-Math.PI/2;
  gold.position.y=TOKEN_THICKNESS+.0018;
  gold.renderOrder=1;
  group.add(body,gold);
  group.userData={
    type:TOKEN_PHYSICAL_SPEC.diceToken.name,
    material:"painted wood",
    icon:"gold outlined die",thickness:TOKEN_THICKNESS,
    hasTrueSolid:true,canRollAsDie:false,
  };
  return group;
}
