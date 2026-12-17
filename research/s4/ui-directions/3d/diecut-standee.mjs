/**
 * Authentic printed-board-game 2.5D component.
 *
 * Do NOT model/anatomically reinterpret the character. Extrude the actual
 * alpha-cut silhouette of the 2026 photographed standee, then attach the
 * unmodified original artwork to both thin faces. The board edge, thickness,
 * physical shadow and wooden foot create the real tabletop three-dimensional
 * effect.
 */
import * as THREE from "./vendor/three.module.js";

const OUTLINE_URL=new URL(
  "../../../../assets/standee-models/s7/contours.json",import.meta.url
);
let contourPromise;

export function getDieCutContours(){
  if(!contourPromise){
    contourPromise=fetch(OUTLINE_URL).then(response=>{
      if(!response.ok)throw new Error("Die-cut outline HTTP "+response.status);
      return response.json();
    }).catch(error=>{
      contourPromise=null;
      throw error;
    });
  }
  return contourPromise;
}

export function createPhysicalDieCut({
  contour,texture,width,height,thickness=.075,
}){
  if(!Array.isArray(contour)||contour.length<15)
    throw new TypeError("Die-cut silhouette requires a real alpha contour");
  if(!texture||width<=0||height<=0||thickness<=0)
    throw new RangeError("Invalid standee print or cardboard size");
  const shape=new THREE.Shape();
  contour.forEach((p,i)=>{
    const x=(p[0]-.5)*width,y=(p[1]-.5)*height;
    if(i===0)shape.moveTo(x,y);
    else shape.lineTo(x,y);
  });
  shape.closePath();
  const cardboard=new THREE.ExtrudeGeometry(shape,{
    depth:thickness,steps:1,curveSegments:4,
    bevelEnabled:true,bevelSegments:1,
    bevelThickness:.008,bevelSize:.008,
  });
  cardboard.translate(0,0,-thickness/2);
  cardboard.computeVertexNormals();
  const edge=new THREE.MeshStandardMaterial({
    color:0xb9a58b,roughness:.92,metalness:0,
  });
  const body=new THREE.Mesh(cardboard,edge);
  body.name="Actual die-cut cardboard thickness";
  body.castShadow=true;body.receiveShadow=true;
  const printMaterial=new THREE.MeshStandardMaterial({
    map:texture,transparent:true,alphaTest:.25,
    roughness:.92,metalness:0,
    side:THREE.FrontSide,depthWrite:true,
  });
  const paperFace=new THREE.PlaneGeometry(width,height);
  const front=new THREE.Mesh(paperFace,printMaterial);
  front.name="Original unmodified artwork front";
  front.position.z=thickness/2+.010;
  front.castShadow=false;front.receiveShadow=true;
  const back=new THREE.Mesh(paperFace,printMaterial);
  back.name="Reference artwork back (unverified original reverse)";
  back.position.z=-thickness/2-.010;
  back.rotation.y=Math.PI;
  back.castShadow=false;back.receiveShadow=true;
  const group=new THREE.Group();
  group.name="Reference-image shaped cardboard component";
  group.add(body,front,back);
  group.userData={
    type:"original-artwork-diecut-3d",
    thickness,pointCount:contour.length,
    artworkUnchanged:true,
    reverseReferenceAvailable:false,
  };
  return group;
}
