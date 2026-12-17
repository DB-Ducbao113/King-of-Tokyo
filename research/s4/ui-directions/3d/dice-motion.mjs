import * as THREE from "./vendor/three.module.js";

export const DIE_SIZE = .88;
export const DIE_RADIUS = .065;
export const TABLE_SURFACE = -.17;
export const FACE_ORDER = ["energy","3","claw","heart","1","2"];
const NORMALS = [
  [1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1],
];
const UP = new THREE.Vector3(0,1,0);

// Rounded box with independent UVs for the six printed wooden faces.
export function makeDiceGeometry(){
  const geometry = new THREE.BoxGeometry(DIE_SIZE,DIE_SIZE,DIE_SIZE,12,12,12);
  const positions = geometry.attributes.position;
  const normals = geometry.attributes.normal;
  const core = DIE_SIZE/2-DIE_RADIUS;
  const p = new THREE.Vector3(), inner = new THREE.Vector3(), n = new THREE.Vector3();
  for(let i=0;i<positions.count;i++){
    p.fromBufferAttribute(positions,i);
    inner.set(
      THREE.MathUtils.clamp(p.x,-core,core),
      THREE.MathUtils.clamp(p.y,-core,core),
      THREE.MathUtils.clamp(p.z,-core,core)
    );
    n.subVectors(p,inner).normalize();
    p.copy(inner).addScaledVector(n,DIE_RADIUS);
    positions.setXYZ(i,p.x,p.y,p.z);
    normals.setXYZ(i,n.x,n.y,n.z);
  }
  geometry.computeBoundingSphere();
  return geometry;
}

export function faceUp(face,yaw=0){
  const index=FACE_ORDER.indexOf(face);
  const normal=new THREE.Vector3(...NORMALS[index<0?4:index]);
  return new THREE.Quaternion().setFromAxisAngle(UP,yaw)
    .multiply(new THREE.Quaternion().setFromUnitVectors(normal,UP));
}

// Support height for a rounded cube at any orientation: the wood never
// intersects the table during an animation, including the bouncing phase.
export function supportHeight(quaternion,scale=1){
  const localUp=UP.clone().applyQuaternion(quaternion.clone().invert());
  return ((DIE_SIZE/2-DIE_RADIUS)*(Math.abs(localUp.x)+Math.abs(localUp.y)+Math.abs(localUp.z))
    +DIE_RADIUS)*scale;
}

export function settleDie(die){
  const data=die.userData;
  die.quaternion.copy(data.finalQuat);
  die.scale.setScalar(1);
  die.position.set(data.home.x,TABLE_SURFACE+supportHeight(die.quaternion),data.home.z);
  data.motion=null;
}

export function startRoll(die,index,now){
  const data=die.userData;
  data.motion={start:now+index*.025,duration:.68+index*.026,
    from:die.quaternion.clone(),axis:new THREE.Vector3(.7+index*.11,.5,1-index*.09).normalize(),
    turn:(index%2? -1:1)*Math.PI*(4+index%3*2)};
}

const rotation=new THREE.Quaternion(), tumble=new THREE.Quaternion();
export function animateDie(die,now,reduced=false){
  const data=die.userData,m=data.motion;
  if(!m||reduced){settleDie(die);return;}
  const t=THREE.MathUtils.clamp((now-m.start)/m.duration,0,1);
  if(t>=1){settleDie(die);return;}
  const progress=1-Math.pow(1-t,2);
  const blend=THREE.MathUtils.smoothstep(t,.42,.98);
  rotation.setFromAxisAngle(m.axis,m.turn*progress);
  tumble.copy(m.from).premultiply(rotation).slerp(data.finalQuat,blend);
  die.quaternion.copy(tumble);
  const arc=t<.55?Math.sin(t/.55*Math.PI)*.85:
    Math.abs(Math.sin((t-.55)/.45*Math.PI*2))*(1-t)*.30;
  die.position.set(data.home.x+Math.sin(t*Math.PI)*.06*(data.dieIndex%2?1:-1),
    TABLE_SURFACE+supportHeight(tumble)+arc,
    data.home.z+Math.sin(t*Math.PI)*(.36+(data.dieIndex%2)*.28));
}
