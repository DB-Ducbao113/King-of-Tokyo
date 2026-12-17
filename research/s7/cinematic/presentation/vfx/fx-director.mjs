/**
 * Reusable physical-tabletop VFX. Reads committed presentation events only;
 * never writes game state or changes the camera/board geometry.
 */
const COLORS=Object.freeze({
  hit:0xd65e47,defense:0x8db9bd,tokyo:0xe3bb78,
  card:0xcc9c68,evolution:0xf0d89b,
  elimination:0x784c43,victory:0xf1d18e,
});
const DURATION=Object.freeze({
  hit:.60,defense:.68,tokyo:.85,card:.74,
  evolution:1.15,elimination:1.30,victory:1.55,
});
const LIMIT=10;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const easeOut=t=>1-(1-t)*(1-t)*(1-t);
const empty=()=>new Set();
const classify=event=>{
  if(!event)return null;
  if(["hit","defense","tokyo","card","evolution","elimination","victory"].includes(event.kind))
    return event.kind;
  return null;
};
const effectTarget=event=>event.kind==="victory"?
  event.actorId??event.targetIds?.[0]:
  event.targetIds?.[0]??event.actorId;

/**
 * @param {{THREE:object,scene:object,locateActor:(id:string)=>object|null,
 * invalidate:Function,reducedMotion?:boolean}} options
 */
export function createFxDirector({THREE,scene,locateActor,invalidate=()=>{},
  reducedMotion=false}){
  if(!THREE?.Group||!scene?.add||typeof locateActor!=="function")
    throw new TypeError("A Three.js scene and actor locator are required");
  const layer=new THREE.Group();
  layer.name="committed-tabletop-vfx";
  scene.add(layer);
  const cache=new Map();
  const active=[];
  const recent=[];
  const seen=empty();
  let skipped=0,spawned=0,reduced=Boolean(reducedMotion),disposed=false;
  const reusable=(color,alpha=.82)=>new THREE.MeshBasicMaterial({
    color,transparent:true,opacity:alpha,depthWrite:false,
    side:THREE.DoubleSide,toneMapped:false,
  });

  function mesh(geometry,material,x=0,y=0,z=0,rotationX=0){
    const obj=new THREE.Mesh(geometry,material);
    obj.position.set(x,y,z);obj.rotation.x=rotationX;
    return obj;
  }
  function make(kind){
    const group=new THREE.Group();
    group.visible=false;
    group.name="tabletop-vfx-"+kind;
    const color=COLORS[kind];
    const material=reusable(color);
    const pieces=[];
    const add=object=>{
      object.userData.baseOpacity=object.material.opacity;
      group.add(object);pieces.push(object);
      return object;
    };
    const ring=(inner,outer,offsetY=0)=>
      add(mesh(new THREE.RingGeometry(inner,outer,48),material.clone(),
        0,offsetY,0,-Math.PI/2));
    switch(kind){
      case "hit":{
        // Three claw gashes remain individually visible, but a single
        // instanced draw call replaces three separate meshes on mobile.
        const gashes=new THREE.InstancedMesh(new THREE.PlaneGeometry(.15,2.3),
          material.clone(),3);
        const angle=new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0,0,1),.50);
        for(let i=0;i<3;i++){
          const transform=new THREE.Matrix4().compose(
            new THREE.Vector3((i-1)*.38,1.15,(i-1)*.12),
            angle,new THREE.Vector3(1,1,1));
          gashes.setMatrixAt(i,transform);
        }
        gashes.instanceMatrix.needsUpdate=true;
        add(gashes);
        ring(.7,.79,.08);
        break;
      }
      case "defense":{
        // A faceted blue barrier rather than damage's claw shape.
        const shield=add(mesh(new THREE.CylinderGeometry(.82,.82,.09,6,1,true),
          material.clone(),0,1.25,0));
        shield.rotation.y=Math.PI/6;
        add(mesh(new THREE.IcosahedronGeometry(.62,0),material.clone(),0,1.25,0));
        break;
      }
      case "tokyo":{
        // Rectangular gold map-boundary stamp rising from the table.
        for(let i=0;i<4;i++){
          const edge=add(mesh(new THREE.BoxGeometry(i%2?2.0:.09,.08,i%2?.09:2.0),
            material.clone()));
          edge.position.set(i===0?-1:i===2?1:0,.09,i===1?-1:i===3?1:0);
        }
        const post=add(mesh(new THREE.ConeGeometry(.33,.85,4),
          material.clone(),0,.56,0));
        post.rotation.y=Math.PI/4;
        break;
      }
      case "card":{
        // A physical printed card lifts/flips, avoiding generic ring effects.
        const back=add(mesh(new THREE.PlaneGeometry(.84,1.18),
          material.clone(),0,1.12,0));
        back.rotation.x=-.38;
        break;
      }
      case "evolution":{
        // Triangular rise and three distinct rays represent adaptation.
        add(mesh(new THREE.TetrahedronGeometry(.67),material.clone(),0,1.6,0));
        for(let i=0;i<3;i++){
          const ray=add(mesh(new THREE.BoxGeometry(.075,1.08,.075),
            material.clone(),0,1.55,0));
          ray.rotation.z=(i-1)*.68;
        }
        break;
      }
      case "elimination":{
        // Broken panels tumble down around the knocked-out standee.
        for(let i=0;i<4;i++){
          const shard=add(mesh(new THREE.TetrahedronGeometry(.30+i*.07),
            material.clone(),(i-1.5)*.5,1.6,-.32+(i%2)*.48));
          shard.rotation.z=i*.7;
        }
        break;
      }
      case "victory":{
        // A staged gilded fan with sunburst rays, visible from above.
        ring(1.05,1.14,.06);
        for(let i=0;i<7;i++){
          const ray=add(mesh(new THREE.BoxGeometry(.095,1.12,.095),
            material.clone(),0,1.65,0));
          ray.rotation.z=(i-3)*.29;
          ray.position.x=Math.sin((i-3)*.29)*1.0;
        }
        break;
      }
    }
    // Every piece clones its own material to fade independently.
    // Dispose the unused template before allocating another pooled group.
    material.dispose();
    layer.add(group);
    return {group,pieces,kind,age:0,duration:DURATION[kind],eventId:null};
  }
  function acquire(kind){
    let candidates=cache.get(kind);
    if(!candidates){candidates=[];cache.set(kind,candidates);}
    const old=candidates.find(item=>!active.includes(item));
    if(old)return old;
    const item=make(kind);
    candidates.push(item);
    return item;
  }
  function stop(item){
    item.group.visible=false;
    item.age=0;item.eventId=null;
    const index=active.indexOf(item);
    if(index>=0)active.splice(index,1);
  }
  function tick(dt){
    if(disposed||reduced)return;
    const step=clamp(Number.isFinite(dt)?dt:0,0,.1);
    for(let i=active.length-1;i>=0;i--){
      const item=active[i];
      item.age+=step;
      const progress=clamp(item.age/item.duration,0,1);
      const lift=easeOut(progress);
      item.group.scale.setScalar(
        item.kind==="victory"?(.8+.6*lift):(.62+.5*lift));
      item.group.rotation.y=item.kind==="card"?Math.PI*progress:
        item.kind==="evolution"?Math.PI*.65*progress:0;
      if(item.kind==="elimination")item.group.position.y=
        item.base.y-.30*lift;
      else if(item.kind==="card"||item.kind==="evolution")item.group.position.y=
        item.base.y+.5*lift;
      else item.group.position.y=item.base.y;
      for(const piece of item.pieces){
        const fade=progress<.47?1:Math.max(0,(1-progress)/.53);
        piece.material.opacity=piece.userData.baseOpacity*fade;
      }
      if(progress>=1)stop(item);
    }
    if(active.length)invalidate();
  }
  function handle(events){
    if(disposed||reduced)return 0;
    const batch=Array.isArray(events)?events:[events];
    let started=0;
    for(const event of batch){
      const kind=classify(event);
      if(!kind)continue;
      const id=typeof event.eventId==="string"?event.eventId:null;
      if(id&&seen.has(id))continue;
      if(id){
        seen.add(id);
        if(seen.size>250)seen.delete(seen.values().next().value);
      }
      const targetId=effectTarget(event);
      const position=targetId?locateActor(targetId):null;
      if(!position||![position.x,position.y,position.z].every(Number.isFinite)){
        skipped++;continue;
      }
      if(active.length>=LIMIT)stop(active[0]);
      const item=acquire(kind);
      item.age=0;item.eventId=id;
      item.base=new THREE.Vector3(position.x,position.y,position.z);
      item.group.position.copy(item.base);
      item.group.rotation.set(0,0,0);
      item.group.scale.setScalar(.65);
      for(const piece of item.pieces)
        piece.material.opacity=piece.userData.baseOpacity;
      item.group.visible=true;
      active.push(item);
      recent.push(Object.freeze({
        kind,targetId,eventId:id,cardId:event.cardId??null,
        cause:event.cause??null,
      }));
      if(recent.length>16)recent.shift();
      started++;spawned++;
    }
    if(started)invalidate();
    return started;
  }
  function reset(){
    for(const item of [...active])stop(item);
    seen.clear();
    recent.length=0;
  }
  function dispose(){
    if(disposed)return;
    reset();disposed=true;
    for(const batch of cache.values())for(const item of batch){
      for(const child of item.pieces){
        child.geometry.dispose();
        child.material.dispose();
      }
      layer.remove(item.group);
    }
    cache.clear();
    scene.remove(layer);
  }
  return Object.freeze({
    handle,tick,reset,dispose,
    setReducedMotion(value){
      reduced=Boolean(value);
      if(reduced)reset();
    },
    get pending(){return active.length>0;},
    getDiagnostics:()=>Object.freeze({
      active:active.length,pool:[...cache.values()].reduce((n,a)=>n+a.length,0),
      spawned,skipped,reduced,disposed,recentEffects:recent.map(x=>({...x})),
    }),
  });
}
