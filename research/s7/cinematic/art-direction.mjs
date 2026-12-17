/**
 * Tabletop art direction: the physical printed game is the hero.
 * No new game pieces, no altered card art, no simulation changes.
 * One reusable material kit and one bounded visual feedback pool.
 */
import * as THREE from "../../s4/ui-directions/3d/vendor/three.module.js";

const LOOKS={
  table:{room:0x171b19,floor:0x252923,wood:0x9c8060,edge:0x332b24,metal:0xa98c5c,
    key:0xffe5c3,fill:0xb3c5cb,rim:0xd8ac79,active:0xe0b577},
  noir:{room:0x221a16,floor:0x342821,wood:0xb49b79,edge:0x3b2924,metal:0xb08a69,
    key:0xffe0b9,fill:0xc8b8b1,rim:0xc79061,active:0xe6be8d},
  duel:{room:0x121d23,floor:0x243038,wood:0x8d9698,edge:0x28373c,metal:0xa8b6b6,
    key:0xf6e4cb,fill:0x96bfda,rim:0xe3b888,active:0xdcc49e},
};
const material=(color,roughness=.8,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const POPUP_DURATION=1.15;
const POPUP_LIMIT=12;

function popupTexture(label,color){
  if(typeof document==="undefined")return null;
  const canvas=document.createElement("canvas");
  canvas.width=512;canvas.height=128;
  const context=canvas.getContext("2d");
  if(!context)return null;
  context.fillStyle="rgba(32,22,19,.89)";
  context.beginPath();
  context.roundRect(6,9,500,110,24);
  context.fill();
  context.strokeStyle="rgba(251,222,178,.85)";
  context.lineWidth=4;context.stroke();
  context.font="900 68px system-ui,sans-serif";
  context.textAlign="center";
  context.textBaseline="middle";
  context.lineJoin="round";
  context.strokeStyle="rgba(22,14,12,.95)";context.lineWidth=8;
  context.strokeText(label,256,66);
  context.fillStyle=color;
  context.fillText(label,256,66);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  return texture;
}

function box(group,geometry,mat,x,y,z){
  const mesh=new THREE.Mesh(geometry,mat);
  mesh.position.set(x,y,z);
  mesh.receiveShadow=true;
  group.add(mesh);
  return mesh;
}

export function createArtDirection({scene,table,renderer,ambient,key,fill,style="table"}){
  const environment=new THREE.Group();
  environment.name="cinematic-table-material-kit";
  scene.add(environment);
  const depth=table.ground.geometry.parameters.depth??17;
  const edge=material(0x332b24,.67,.04),metal=material(0xa98c5c,.58,.34);
  const floorMat=material(0x252923,.96);
  // Under the actual game table, not over the printed board or components.
  // A stepped plinth and fine inset metal seam provide readable silhouettes
  // for low, close camera shots. No invented gameplay geometry.
  box(environment,new THREE.BoxGeometry(26.8,.40,depth-.12),edge,0,-1.00,0);
  box(environment,new THREE.BoxGeometry(26.52,.18,depth-.40),edge,0,-1.27,0);
  box(environment,new THREE.BoxGeometry(26.87,.045,depth-.02),metal,0,-.88,0);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(180,180),floorMat);
  floor.rotation.x=-Math.PI/2;
  floor.position.y=-1.45;
  floor.receiveShadow=true;
  environment.add(floor);
  // A small opposing warm rim clarifies printed standee silhouettes
  // without bloom or fog as a substitute for physical materials.
  const rim=new THREE.DirectionalLight(0xd8ac79,1.05);
  rim.position.set(-10,9,-13);
  scene.add(rim);
  const activeRing=new THREE.Mesh(new THREE.RingGeometry(.72,.79,64),
    new THREE.MeshBasicMaterial({color:0xe0b577,transparent:true,opacity:.58,
      side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
  activeRing.rotation.x=-Math.PI/2;
  activeRing.name="active-monster-contact-marker";
  activeRing.visible=false;
  scene.add(activeRing);

  const pulseMaterial=new THREE.MeshBasicMaterial({color:0xd1664a,side:THREE.DoubleSide,
    transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  const pulse=new THREE.Mesh(new THREE.RingGeometry(.76,.83,64),pulseMaterial);
  pulse.name="committed-health-feedback";
  pulse.rotation.x=-Math.PI/2;
  pulse.visible=false;
  scene.add(pulse);
  let pulseAge=0,pulseTarget=null,activeId=null,feedbackCount=0,lastEvent=null;
  const popups=[],recentPopups=[];
  let currentStyle=style;
  const standee=id=>table.standees.find(s=>s.userData.monsterId===id);
  function groundMarker(mesh,subject,includeEliminated=false){
    if(!subject||(!includeEliminated&&!subject.visible)){
      mesh.visible=false;return false;
    }
    mesh.position.set(subject.position.x,subject.position.y+.014,subject.position.z);
    mesh.visible=true;return true;
  }
  function clearPopup(popup){
    if(popup.sprite){
      scene.remove(popup.sprite);
      popup.sprite.material.map?.dispose();
      popup.sprite.material.dispose();
    }
  }
  function addPopup(kind,actorId,amount){
    const subject=standee(actorId);
    if(!subject)return;
    const stack=Math.min(2,popups.filter(p=>p.actorId===actorId).length);
    const label=kind==="hit"?`−${amount} HP`:
      kind==="heal"?`+${amount} HP`:
      kind==="vp"?`+${amount} VP`:`−${amount} VP`;
    const color=kind==="hit"?"#ff9c83":kind==="heal"?"#bde7af":
      kind==="vp"?"#ffe0a0":"#d8c2a8";
    const base=subject.position.clone();
    const texture=popupTexture(label,color);
    let sprite=null;
    if(texture){
      const spriteMaterial=new THREE.SpriteMaterial({
        map:texture,transparent:true,opacity:1,depthTest:false,
        depthWrite:false,toneMapped:false,
      });
      sprite=new THREE.Sprite(spriteMaterial);
      sprite.name="committed-resource-popup";
      sprite.position.set(base.x,base.y+1.9+stack*.82,base.z);
      sprite.scale.set(3.5,.88,1);
      sprite.renderOrder=20;
      scene.add(sprite);
    }
    if(popups.length>=POPUP_LIMIT)clearPopup(popups.shift());
    popups.push({sprite,base,age:0,stack,kind,actorId,amount});
    recentPopups.push({kind,actorId,amount});
    if(recentPopups.length>16)recentPopups.shift();
  }
  function setStyle(next){
    currentStyle=Object.hasOwn(LOOKS,next)?next:"table";
    const look=LOOKS[currentStyle];
    scene.background.setHex(look.room);
    scene.fog?.color.setHex(look.room);
    floorMat.color.setHex(look.floor);
    edge.color.setHex(look.edge);metal.color.setHex(look.metal);
    table.ground.material.color.setHex(look.wood);
    table.ground.material.roughness=.82;
    table.trim.material.color.setHex(look.metal);
    table.trim.material.roughness=.68;
    ambient.color.setHex(0xe0d6c3);ambient.groundColor.setHex(0x45494b);
    ambient.intensity=1.52;
    key.color.setHex(look.key);key.intensity=2.65;
    key.position.set(-9,19,10);
    key.shadow.radius=3;
    key.shadow.bias=-.0003;
    key.shadow.normalBias=.035;
    fill.color.setHex(look.fill);fill.intensity=1.10;
    fill.position.set(13,10,-7);
    rim.color.setHex(look.rim);
    activeRing.material.color.setHex(look.active);
    renderer.toneMappingExposure=1.05;
  }
  function sync(state,before=null,action=null){
    activeId=state.phase==="finished"?state.winnerId:state.players[state.activeIndex]?.id;
    groundMarker(activeRing,standee(activeId));
    if(!before){
      // Scene reset/initial boot must not carry a previous game's floating
      // damage or score announcement into the new match.
      for(const popup of popups)clearPopup(popup);
      popups.length=0;recentPopups.length=0;
      pulseTarget=null;pulse.visible=false;
      lastEvent=null;feedbackCount=0;
      return;
    }
    // Actual committed loss only: not a speculative Smash, not prevented
    // damage. Coalesce a batch into its largest visible reaction.
    const priorPopups=popups.length;
    const damageChanges=[];
    for(const player of state.players){
      const prior=before.players.find(p=>p.id===player.id);
      if(!prior)continue;
      if(prior.hp>player.hp){
        const amount=prior.hp-player.hp;
        damageChanges.push({id:player.id,lost:amount,alive:player.alive});
        addPopup("hit",player.id,amount);
      }else if(player.hp>prior.hp)addPopup("heal",player.id,player.hp-prior.hp);
      if(player.vp>prior.vp)addPopup("vp",player.id,player.vp-prior.vp);
      else if(player.vp<prior.vp)addPopup("vp-loss",player.id,prior.vp-player.vp);
    }
    const damage=damageChanges.sort((a,b)=>b.lost-a.lost)[0];
    const entered=state.players.find(p=>p.alive&&p.tokyo&&!before.players.find(x=>x.id===p.id)?.tokyo);
    const subject=damage??entered;
    if(subject){
      pulseTarget=subject.id;pulseAge=0;feedbackCount++;
      lastEvent={kind:damage?"health-loss":"tokyo-entry",actorId:subject.id,
        amount:damage?.lost??0,action:action?.type??null};
      pulseMaterial.color.setHex(damage?0xc8583e:0xd2af69);
      pulseMaterial.opacity=.65;
      pulse.scale.setScalar(1);
      groundMarker(pulse,standee(pulseTarget),Boolean(damage));
    }else if(popups.length>priorPopups){
      const last=popups.at(-1);
      lastEvent={kind:last.kind==="vp"?"vp-gain":last.kind,actorId:last.actorId,
        amount:last.amount,action:action?.type??null};
      feedbackCount++;
    }
  }
  function tick(dt,reduced=false){
    groundMarker(activeRing,standee(activeId));
    if(reduced){
      pulseTarget=null;pulse.visible=false;
      for(const popup of popups)clearPopup(popup);
      popups.length=0;
      return;
    }
    const delta=clamp(dt,0,.085);
    for(let i=popups.length-1;i>=0;i--){
      const popup=popups[i];
      popup.age+=delta;
      const progress=clamp(popup.age/POPUP_DURATION,0,1);
      if(popup.sprite){
        popup.sprite.position.y=popup.base.y+1.9+popup.stack*.82+progress*.85;
        popup.sprite.material.opacity=progress<.65?1:Math.max(0,(1-progress)/.35);
      }
      if(progress===1){clearPopup(popup);popups.splice(i,1);}
    }
    if(!pulseTarget)return;
    pulseAge+=clamp(dt,0,.085);
    const t=clamp(pulseAge/.48,0,1);
    const eased=1-Math.pow(1-t,3);
    pulse.scale.setScalar(1+eased*.58);
    pulseMaterial.opacity=.58*(1-t);
    if(t===1||!groundMarker(pulse,standee(pulseTarget),true)){
      pulseTarget=null;pulse.visible=false;
    }
  }
  setStyle(style);
  return Object.freeze({
    setStyle,sync,tick,
    get pending(){return pulseTarget!==null||popups.length>0;},
    get info(){return {style:currentStyle,extraMeshes:6,extraLights:1,
      activeId,feedbackCount,lastEvent:lastEvent?{...lastEvent}:null,
      activePopups:popups.map(({kind,actorId,amount})=>({kind,actorId,amount})),
      recentPopups:recentPopups.map(item=>({...item})),pending:pulseTarget!==null||popups.length>0};}
  });
}
