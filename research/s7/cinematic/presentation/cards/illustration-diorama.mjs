/**
 * Real-time sculptural illustration kit. Every part is physical Three.js
 * geometry. The kit depicts recognizable kaiju, vehicles, machinery, cities
 * and event effects. It does NOT reconstruct copyrighted raster artwork at
 * 4K fidelity or synthesize true meshes from single 2D photographs.
 *
 * A per-card semantic descriptor decides the pose and scene; nothing here
 * is a screenshot, billboard, background plane or texture-based cutout.
 */

export const DIORAMA_VERSION="s7-card-illustrations-3d-v1";
const ink={
  midnight:0x1a2733, bone:0xd9ccaa, earth:0x7b6251,
  gold:0xd9af68, flame:0xff743e, sky:0x85bbdc, acid:0x8fc258,
  metal:0xa4b2bd, neon:0x67d4df, crimson:0xb7564d,
};
const hash=text=>{
  let x=2166136261;
  for(const c of text){x^=c.charCodeAt(0);x=Math.imul(x,16777619);}
  return x>>>0;
};
const themeFor=(id,profile={})=>{
  const name=(profile.subject??id).toLowerCase();
  const motifs=Array.isArray(profile.motifs)?profile.motifs.join(" ").toLowerCase():"";
  const text=name+" "+motifs+" "+id.toLowerCase();
  const matches=(...parts)=>parts.some(p=>text.includes(p));
  const features=new Set();
  if(matches("ray","beam","maser","laser","cannon","heat"))features.add("beam");
  if(matches("city","urban","building","street","factory","plant","armageddon"))features.add("city");
  if(matches("fire","flame","burn","heat","explos","blast"))features.add("fire");
  if(matches("wing","flight","high-altitude","swoop","pteranodon","airlift"))features.add("wings");
  if(matches("armor","defen","protect","barrier","shield","hide","net"))features.add("shield");
  if(matches("rain","wind","gust","freeze","cold","zero","storm","thunder"))features.add("storm");
  if(matches("electr","reactor","static","pulse","energy","power","quantum"))features.add("electric");
  if(matches("sludge","filth","smoke","miasma","pollut","stink","gas"))features.add("smoke");
  if(matches("cars","ambulance","tank","national guard","soldier"))features.add("vehicles");
  if(matches("drone","satellite","dish","spotlight","film crew","camera"))features.add("tech");
  if(matches("mutation","metamor","shape","amorphous","unstable","evol","rebirth"))features.add("mutation");
  if(matches("talon","claw","beak","predator","primal","roar","shrie","stomp","hand to hand"))features.add("claws");
  if(matches("heal","regen","cure","warm-blooded","amphibious","flood","water"))features.add("water");
  if(matches("brain","plan","cunning","learn","culture","shobijin","priestess"))features.add("mind");
  if(matches("teleport","space","orion","world","gravity","flux","zero"))features.add("portal");
  if(!features.size)features.add(hash(text)%2?"city":"electric");
  return [...features];
};
export function describeCardIllustration(id,profile={}){
  if(typeof id!=="string"||!id)throw new TypeError("card ID missing");
  const monster=profile.monster??(/^evo-([a-z]+)-/.exec(id)?.[1])??null;
  const features=themeFor(id,profile);
  const subject=profile.subject??id;
  const detected=/mechagodzilla|ghidorah|hedorah|mothra|rodan|godzilla/i.exec(subject);
  return Object.freeze({
    id,monster:monster??detected?.[0]?.toLowerCase()??null,
    category:profile.kind??(id.startsWith("evo-")?"evolution":
      id.startsWith("event-")?"event":"power"),
    subject,subjectKind:profile.subjectKind??"",
    props:profile.props??[],
    palette:profile.palette??[],
    // The authored subject class is part of the concrete scene recipe.
    // Two cards both using beams still have different physical stage props
    // and must not collapse into one generic visual identity.
    motifs:[...features,"scene:"+String(profile.subjectKind??id)],
    seed:hash(id),
  });
}

function createKit(THREE,group,{quality,seed}){
  let count=0;
  let state=seed;
  const random=()=>((state=Math.imul(state,1664525)+1013904223|0)>>>0)/4294967296;
  const high=quality==="hero",steps=high?16:9;
  const mats=new Map();
  const mat=(color,{metalness=0,roughness=.72,emissive=0,transparent=false,opacity=1}={})=>{
    const key=[color,metalness,roughness,emissive,transparent,opacity].join(":");
    let m=mats.get(key);
    if(!m){
      m=new THREE.MeshStandardMaterial({
        color,metalness,roughness,emissive,
        transparent,opacity,depthWrite:!transparent,
      });
      mats.set(key,m);
    }
    return m;
  };
  const add=(geometry,material,x=0,y=0,z=0,parent=group)=>{
    const mesh=new THREE.Mesh(geometry,material);
    mesh.position.set(x,y,z);mesh.castShadow=high;mesh.receiveShadow=high;
    parent.add(mesh);count++;
    return mesh;
  };
  const ball=(x,y,z,sx,sy,sz,color,opts={})=>{
    const mesh=add(new THREE.SphereGeometry(1,steps,Math.max(6,steps-3)),
      mat(color,opts),x,y,z);
    mesh.scale.set(sx,sy,sz);
    return mesh;
  };
  const cube=(x,y,z,w,h,d,color,opts={})=>
    add(new THREE.BoxGeometry(w,h,d),mat(color,opts),x,y,z);
  const cone=(x,y,z,r,h,color,rotation=0)=>{
    const mesh=add(new THREE.ConeGeometry(r,h,high?10:6),
      mat(color),x,y,z);
    mesh.rotation.z=rotation;return mesh;
  };
  const cyl=(x,y,z,r1,r2,h,color,rotX=0,rotZ=0,opts={})=>{
    const mesh=add(new THREE.CylinderGeometry(r1,r2,h,high?12:7),
      mat(color,opts),x,y,z);
    mesh.rotation.set(rotX,0,rotZ);return mesh;
  };
  const strut=(a,b,r,color,opts={})=>{
    const from=new THREE.Vector3(...a),to=new THREE.Vector3(...b);
    const delta=to.clone().sub(from),length=delta.length();
    const mesh=add(new THREE.CylinderGeometry(r,r*.85,length,high?9:6),
      mat(color,opts),...from.clone().add(to).multiplyScalar(.5).toArray());
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),
      delta.normalize());return mesh;
  };
  const arc=(points,r,color,opts={})=>{
    const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    return add(new THREE.TubeGeometry(curve,high?22:9,r,high?6:4,false),
      mat(color,opts));
  };
  return {add,ball,cube,cone,cyl,strut,arc,mat,
    high,random,steps,count:()=>count,mats};
}

function sculptGodzilla(k,metal=false){
  const body=metal?0x899da6:0x384d3d,
    belly=metal?0xc6d7de:0x9e9978;
  k.ball(0,-.10,.37,.37,.49,.29,body,{metalness:metal?.68:0});
  k.ball(.035,.06,.60,.26,.32,.13,belly,{metalness:metal?.38:0});
  k.ball(.035,.54,.41,.29,.27,.27,body,{metalness:metal?.68:0});
  k.ball(.015,.41,.63,.24,.09,.17,body,{metalness:metal?.65:0});
  for(const x of [-1,1]){
    const xx=x*.28;
    k.strut([xx,-.30,.36],[x*.39,-.72,.39],.13,body);
    k.ball(x*.39,-.77,.47,.19,.10,.24,body);
    k.strut([x*.29,.21,.43],[x*.49,-.08,.54],.09,body);
    for(let j=0;j<3;j++)
      k.cone(x*(.40+j*.06),-.80,.63+j*.03,.035,.14,belly,.25);
  }
  for(let i=0;i<(k.high?9:5);i++){
    const t=i/8;
    k.cone(-.05,.57-i*.105,.10-t*.04,
      .105-t*.04,.22,metal?ink.gold:0x9fa38d,Math.PI/2);
  }
  k.arc([[-.09,-.47,.24],[-.35,-.72,.19],[-.64,-.76,.16],
    [-.86,-.68,.10]],.11,body);
  for(const x of [-.11,.13])k.ball(x,.58,.65,.035,.04,.023,ink.gold,
    {emissive:0x443000});
  if(metal){
    for(const x of [-1,1]){
      k.cube(x*.36,.03,.65,.16,.15,.17,ink.gold,
        {metalness:.75,roughness:.31});
      k.strut([x*.19,.38,.59],[x*.31,.33,.72],.038,ink.midnight);
    }
    k.cyl(0,-.06,.72,.11,.13,.17,ink.neon,Math.PI/2,0,
      {emissive:0x174747});
  }
}
function sculptGhidorah(THREE,k){
  k.ball(0,-.17,.28,.35,.42,.28,0xb99b53,{metalness:.25});
  for(const x of [-.42,.42]){
    k.arc([[0,.09,.27],[x*.7,.43,.30],[x,.71,.33]],.11,ink.gold);
    k.ball(x,.76,.38,.15,.15,.19,0xdab25f);
    k.cone(x,.93,.38,.058,.21,ink.bone);
    k.ball(x,.78,.55,.034,.03,.024,ink.crimson);
    k.strut([x*.2,-.39,.3],[x*.29,-.69,.4],.13,ink.gold);
  }
  k.arc([[0,.09,.33],[.04,.52,.36],[0,.80,.41]],.12,ink.gold);
  k.ball(0,.86,.45,.16,.14,.21,0xdab25f);
  for(const side of [-1,1]){
    const points=[[side*.18,.25,.26],[side*.64,.55,.15],
      [side*.91,-.06,.11],[side*.59,-.27,.15]];
    const shape=new THREE.Shape();
    shape.moveTo(points[0][0],points[0][1]);
    for(const p of points.slice(1))shape.lineTo(p[0],p[1]);
    shape.closePath();
    const mesh=k.add(new THREE.ExtrudeGeometry(shape,{
      depth:.055,bevelEnabled:true,bevelThickness:.018,bevelSize:.01,bevelSegments:2,
    }),k.mat(0x97743e,{metalness:.21}),0,0,0);
    mesh.rotation.y=side*.08;
  }
  k.arc([[0,-.42,.27],[.15,-.62,.19],[.36,-.76,.12]],.09,ink.gold);
  for(let i=-1;i<=1;i++){
    k.cone(i*.13,.97,.37,.045,.19,ink.bone,i*.13);
    k.strut([i*.15,-.56,.29],[i*.16,-.76,.34],.065,0xb69653);
  }
}
function sculptMothra(THREE,k){
  k.ball(0,.02,.41,.18,.53,.20,0x8d654e);
  k.ball(0,.52,.46,.22,.22,.23,0xbeb18b);
  for(const x of [-1,1]){
    const shape=new THREE.Shape();
    shape.moveTo(0,.18);shape.bezierCurveTo(x*.35,.74,x*.95,.77,x*.98,.20);
    shape.bezierCurveTo(x*.91,-.22,x*.38,-.38,0,-.02);shape.closePath();
    const mesh=k.add(new THREE.ExtrudeGeometry(shape,{
      depth:.045,bevelEnabled:true,bevelSize:.012,bevelThickness:.012,
      bevelSegments:2,curveSegments:12,
    }),k.mat(0xd7c1a0),0,0,.27);
    mesh.rotation.y=x*.15;
    k.ball(x*.59,.17,.34,.20,.25,.018,0x8a6443);
    k.ball(x*.61,.19,.36,.105,.12,.018,ink.gold);
    k.arc([[x*.08,.58,.50],[x*.21,.82,.55],[x*.28,.91,.54]],.024,0x625444);
    for(let feather=0;feather<4;feather++){
      k.strut([x*.17,.10+feather*.06,.34],
        [x*(.60+feather*.065),-.10+feather*.13,.37],
        .018,0x80604d);
    }
  }
  k.ball(-.10,.57,.63,.045,.06,.023,ink.crimson);
  k.ball(.10,.57,.63,.045,.06,.023,ink.crimson);
}
function sculptRodan(THREE,k){
  k.ball(0,-.02,.41,.24,.39,.24,0x704339);
  k.ball(0,.53,.44,.20,.22,.21,0x8a5040);
  k.cone(0,.40,.70,.11,.31,ink.bone,Math.PI/2);
  for(const x of [-1,1]){
    const shape=new THREE.Shape();
    shape.moveTo(0,.35);
    shape.bezierCurveTo(x*.42,.76,x*.84,.61,x*1.05,.34);
    shape.lineTo(x*.76,.16);shape.lineTo(x*.87,-.16);
    shape.lineTo(x*.52,-.07);shape.lineTo(x*.39,-.25);
    shape.lineTo(x*.12,.05);shape.closePath();
    k.add(new THREE.ExtrudeGeometry(shape,{
      depth:.054,bevelEnabled:true,bevelSize:.012,bevelThickness:.014,
      bevelSegments:2,
    }),k.mat(0x9f6650),0,0,.26);
    k.strut([x*.10,-.28,.39],[x*.32,-.67,.52],.05,0x574138);
    for(let feather=0;feather<6;feather++){
      const t=feather/5;
      k.strut([x*(.20+t*.46),.27+t*.13,.35],
        [x*(.42+t*.61),.10-t*.21,.43],
        .015+feather*.001,feather%2?0xc88b61:0x71433b);
    }
    for(let claw=0;claw<3;claw++)k.cone(
      x*(.22+claw*.035),-.70,.51+claw*.018,.025,.11,ink.bone,.20);
  }
  k.cone(0,.82,.45,.13,.31,0x98614a);
}
function sculptHedorah(k){
  for(let i=0;i<(k.high?17:9);i++){
    const t=i/(k.high?16:8),x=(k.random()-.5)*.73,
      y=-.45+t*1.1,z=.20+k.random()*.42;
    k.ball(x,y,z,.16+k.random()*.16,.15+k.random()*.18,
      .12+k.random()*.14,i%2?0x514b56:0x7f6f78,
      {metalness:.12,roughness:.58});
  }
  for(const x of [-.19,.19]){
    k.ball(x,.42,.65,.15,.14,.09,0xd0aa67);
    k.ball(x,.42,.73,.065,.07,.045,ink.crimson,{emissive:0x3e0800});
  }
  k.arc([[-.23,-.39,.35],[-.46,-.64,.28],[-.53,-.73,.21]],.09,0x646173);
  for(let i=0;i<5;i++){
    const x=(i-2)*.16;
    k.ball(x,-.54,.41,.09,.08,.09,i%2?0x796a7a:0x555a63);
  }
}
function character(THREE,k,monster){
  switch(monster){
    case "godzilla":sculptGodzilla(k,false);break;
    case "mechagodzilla":sculptGodzilla(k,true);break;
    case "ghidorah":sculptGhidorah(THREE,k);break;
    case "mothra":sculptMothra(THREE,k);break;
    case "rodan":sculptRodan(THREE,k);break;
    case "hedorah":sculptHedorah(k);break;
    default:sculptGodzilla(k,k.random()>.55);
  }
}
function city(k){
  for(let i=0;i<(k.high?7:3);i++){
    const x=-.88+i*(k.high?.29:.72)+k.random()*.08;
    const h=.2+k.random()*.55;
    const mesh=k.cube(x,-.51+h*.5,.08,.22,h,.17,
      i%2?0x6f7b80:0x8c8079,{metalness:.1});
    if(k.high)for(let j=0;j<3;j++)
      k.cube(x,-.37+j*.12,.18,.14,.032,.009,ink.gold,
        {emissive:0x312109});
    mesh.rotation.z=(k.random()-.5)*.06;
  }
}
function beam(k,desc){
  const target=[.84,.63,.85],source=[.23,.25,.80];
  k.strut(source,target,.04,desc.motifs.includes("storm")?ink.sky:ink.neon,
    {emissive:0x185960,roughness:.13});
  for(let i=0;i<(k.high?6:3);i++){
    const t=i/(k.high?5:2);
    k.ball(source[0]+(target[0]-source[0])*t,
      source[1]+(target[1]-source[1])*t,
      source[2]+(target[2]-source[2])*t,
      .025,.025,.025,ink.gold,{emissive:0x3f2500});
  }
}
function fire(k){
  for(let i=0;i<(k.high?9:4);i++){
    const x=(k.random()-.5)*1.62;
    k.cone(x,-.57+k.random()*.15,.24+k.random()*.18,
      .08+k.random()*.08,.19+k.random()*.25,
      i%2?ink.flame:ink.gold,.15*(k.random()-.5));
  }
}
/** Add a distinct family of props around the concrete 3D subject. */
function props(THREE,k,desc){
  const features=desc.motifs;
  if(features.includes("city"))city(k);
  if(features.includes("fire"))fire(k);
  if(features.includes("beam"))beam(k,desc);
  if(features.includes("shield")){
    const shell=k.ball(0,.09,.44,.69,.83,.55,ink.sky,
      {transparent:true,opacity:.18,metalness:.55,roughness:.13});
    shell.material.depthWrite=false;
  }
  if(features.includes("electric")){
    for(let i=0;i<(k.high?7:3);i++){
      const t=i*Math.PI*2/(k.high?7:3);
      k.strut([Math.cos(t)*.66,-.06,.42+Math.sin(t)*.12],
        [Math.cos(t+.30)*.83,.29,.35+Math.sin(t+.4)*.2],
        .028,ink.neon,{emissive:0x0c4b56});
    }
  }
  if(features.includes("storm")){
    for(let i=0;i<(k.high?12:5);i++){
      const x=(k.random()-.5)*1.8;
      k.strut([x,.77,.55], [x-.08,-.30,.50],.012,ink.sky);
    }
  }
  if(features.includes("smoke")){
    for(let i=0;i<(k.high?12:5);i++)
      k.ball((k.random()-.5)*1.36,-.40+i*.085,
        .24+k.random()*.23,.14,.12,.15,0x68716b,
        {transparent:true,opacity:.58});
  }
  if(features.includes("vehicles")){
    for(const x of [-.64,.54]){
      k.cube(x,-.60,.72,.28,.12,.21,ink.metal,{metalness:.48});
      for(const dx of [-.11,.11])
        k.ball(x+dx,-.70,.70,.045,.046,.046,ink.midnight);
    }
  }
  if(features.includes("tech")){
    for(const x of [-.75,.76]){
      k.strut([x,-.42,.21],[x,.19,.28],.035,ink.metal);
      k.ball(x,.22,.33,.12,.07,.12,ink.gold,{metalness:.57});
    }
  }
  if(features.includes("wings")){
    for(const side of [-1,1])
      k.arc([[side*.29,.29,.39],[side*.72,.60,.37],[side*.96,.49,.25]],
        .036,ink.gold);
  }
  if(features.includes("water")){
    for(let i=0;i<(k.high?8:4);i++){
      const x=-.66+i*.19;
      k.arc([[x,-.74,.27],[x+.09,-.69,.27],[x+.18,-.74,.27]],
        .023,ink.sky);
    }
  }
  if(features.includes("mind")){
    for(let i=0;i<(k.high?9:4);i++){
      const a=i*Math.PI*2/(k.high?9:4);
      k.ball(Math.cos(a)*.55,.55+Math.sin(a)*.29,.49,.065,.065,.065,
        ink.gold,{metalness:.25,emissive:0x4c2e14});
    }
  }
  if(features.includes("mutation")){
    for(let i=0;i<(k.high?7:3);i++){
      const x=(k.random()-.5)*1.40;
      k.cone(x,-.38+k.random()*.85,.45,.05,.24,ink.acid,
        (k.random()-.5)*.6);
    }
  }
  if(features.includes("claws")){
    for(let side of [-1,1])
      for(let j=0;j<3;j++)
        k.cone(side*(.48+j*.07),-.06-j*.08,.66,.028,.15,ink.bone,
          side*.23);
  }
  if(features.includes("portal")){
    const ring=k.add(new THREE.TorusGeometry(.48,.045,7,k.high?28:16),
      k.mat(ink.neon,{metalness:.45,roughness:.15,emissive:0x184147}),
      .0,.18,.08);
    ring.rotation.y=.20;
  }
  // The physical scene varies by card subject; these structures are
  // miniatures with actual depth, curved edges and lighting, not an image
  // of a prop pasted onto the card.
  const subject=desc.subjectKind;
  const accents=(desc.palette??[]).map(value=>Number.parseInt(
    String(value).replace("#",""),16)).filter(Number.isFinite);
  const primary=accents[1]??ink.gold,secondary=accents[2]??ink.neon;
  const ambulance=()=>{
    k.cube(-.56,-.53,.82,.50,.25,.30,0xebebe4,{metalness:.22});
    k.cube(-.36,-.47,.85,.18,.33,.30,0xe5d1bb);
    for(const x of [-.72,-.38]){
      k.cyl(x,-.70,.72,.055,.055,.052,ink.midnight,
        Math.PI/2);
    }
    k.cube(-.58,-.40,.997,.10,.045,.014,ink.crimson);
    k.cube(-.58,-.40,.998,.04,.11,.014,ink.crimson);
    k.ball(-.65,-.33,.87,.046,.036,.048,ink.crimson,
      {emissive:0x310300});
  };
  const drones=()=>{
    for(let i=0;i<(k.high?5:3);i++){
      const angle=(i+.3)*Math.PI*2/(k.high?5:3),
        x=Math.cos(angle)*.65,y=Math.sin(angle)*.37+.29,
        z=.64+Math.sin(angle)*.1;
      k.cube(x,y,z,.18,.07,.20,ink.metal,{metalness:.62,roughness:.31});
      for(const dx of [-.115,.115])for(const dy of [-.09,.09]){
        const hoop=k.add(new THREE.TorusGeometry(.074,.011,5,10),
          k.mat(primary,{metalness:.6,roughness:.3}),x+dx,y+dy,z+.045);
        hoop.rotation.x=.35;
      }
      k.ball(x,y,z+.14,.045,.035,.038,secondary,
        {emissive:0x283838});
    }
  };
  const satellite=()=>{
    k.strut([.66,-.68,.34],[.66,.12,.38],.052,ink.metal,
      {metalness:.55});
    const dish=k.ball(.66,.30,.40,.28,.11,.27,ink.metal,{metalness:.65});
    dish.rotation.z=.42;
    k.strut([.66,.40,.44],[.49,.52,.62],.024,ink.gold);
    k.ball(.49,.52,.62,.045,.04,.05,ink.neon,{emissive:0x063f48});
  };
  const orbitalArray=()=>{
    for(let i=0;i<3;i++){
      const a=(i-.85)*1.62,x=Math.sin(a)*.66,
        y=.18+Math.cos(a)*.48,z=.58+i*.14;
      k.cube(x,y,z,.20,.12,.15,ink.metal,{metalness:.75,roughness:.23});
      for(const side of [-1,1]){
        k.strut([x,y,z],[x+side*.36,y,z],.018,ink.gold);
        const panel=k.cube(x+side*.32,y,z,.27,.19,.025,0x284e73,
          {metalness:.26,roughness:.31});
        panel.rotation.z=i*.1;
        for(let row=0;row<3;row++)k.cube(
          x+side*.32-.09+row*.09,y,z+.021,.012,.185,.009,ink.neon);
      }
      k.strut([x,y,z+.07],[0,-.38,.92],.026,ink.neon,
        {emissive:0x155966,roughness:.17});
    }
    const ring=k.add(new THREE.TorusGeometry(.77,.026,8,44),
      k.mat(ink.sky,{metalness:.65,emissive:0x082e3b}),0,.15,.30);
    ring.rotation.z=.30;ring.rotation.y=.35;
    // Visible city target completes the orbital-to-ground composition.
    for(let i=0;i<5;i++){
      const x=(i-2)*.21;
      k.cube(x,-.66,.88,.15,.16+(i%3)*.08,.16,
        i%2?0x8496a3:0x526678,{metalness:.25});
    }
    for(let i=0;i<3;i++){
      const circle=k.add(new THREE.TorusGeometry(.14+i*.055,.014,6,24),
        k.mat(ink.neon,{emissive:0x165a61}),0,-.48,.99);
      circle.rotation.y=.08;
    }
  };
  const tank=()=>{
    k.cube(-.68,-.55,.75,.52,.17,.30,0x646c5b,{metalness:.24});
    k.cube(-.67,-.43,.76,.25,.13,.24,0x85907b);
    for(const x of [-.89,-.70,-.51])
      k.cyl(x,-.65,.77,.065,.065,.18,ink.midnight,Math.PI/2);
    k.strut([-.66,-.42,.86],[-.28,-.27,1.0],.038,0x7b8b7a);
  };
  const priestesses=()=>{
    for(const x of [-.56,-.29]){
      k.cyl(x,-.61,.76,.045,.074,.28,secondary);
      k.ball(x,-.40,.76,.070,.075,.072,ink.bone);
      k.cone(x,-.28,.76,.082,.13,primary);
    }
  };
  const cables=()=>{
    for(const x of [-.78,.78])
      k.strut([x,-.73,.25],[x,.55,.32],.044,ink.earth);
    for(let i=0;i<(k.high?5:3);i++){
      const y=.20+i*.08;
      k.arc([[-.75,y,.39],[-.2,y-.17,.61],[.2,y-.14,.54],[.76,y,.41]],
        .019,ink.midnight);
    }
  };
  const brain=()=>{
    k.ball(.36,.43,.77,.32,.29,.24,0xc998ab,{roughness:.85});
    for(let i=0;i<(k.high?11:6);i++){
      const x=.12+k.random()*.46,y=.24+k.random()*.39;
      k.arc([[x-.055,y,.96],[x,y+.06,1.0],[x+.06,y,1.0]],
        .018,0x8f6879);
    }
  };
  const camera=()=>{
    k.cube(-.73,-.34,.84,.35,.26,.22,ink.midnight,{metalness:.30});
    k.cyl(-.73,-.33,.98,.12,.09,.14,ink.metal,Math.PI/2);
    k.cyl(-.73,-.55,.82,.027,.025,.3,ink.metal);
    k.strut([-.73,-.67,.83],[-.87,-.76,.85],.018,ink.metal);
    k.strut([-.73,-.67,.83],[-.58,-.76,.85],.018,ink.metal);
  };
  const army=()=>{
    for(let i=0;i<(k.high?4:2);i++){
      const x=-.74+i*.26;
      k.ball(x,-.33,.76,.073,.079,.07,ink.bone);
      k.cyl(x,-.53,.75,.076,.062,.27,ink.earth);
      k.strut([x,-.44,.72],[x+.20,-.45,.94],.022,ink.midnight);
    }
  };
  const pipes=()=>{
    for(const x of [-.76,-.52]){
      k.strut([x,-.71,.28],[x,.34,.27],.065,ink.metal,{metalness:.56});
      k.strut([x,.34,.27],[x+.23,.35,.35],.063,ink.metal,{metalness:.56});
    }
    k.cyl(-.62,.39,.4,.08,.08,.23,secondary,0,0,
      {emissive:0x124b45});
  };
  const blades=()=>{
    for(let i=0;i<(k.high?7:4);i++){
      const theta=i*Math.PI*2/(k.high?7:4);
      k.strut([.52,-.35,.74],[.52+Math.cos(theta)*.36,
        -.35+Math.sin(theta)*.36,.85],.033,primary,{metalness:.65});
      k.cone(.52+Math.cos(theta)*.34,-.35+Math.sin(theta)*.34,.90,
        .06,.18,secondary,theta);
    }
  };
  const spotlight=()=>{
    for(const x of [-.65,.67]){
      k.strut([x,-.55,.34],[x,.31,.40],.037,ink.metal);
      k.cyl(x,.37,.50,.09,.16,.19,ink.midnight,Math.PI/2);
      k.cone(x,.08,.78,.16,.45,secondary,0);
    }
  };
  const stadiumSpotlights=()=>{
    const lights=[[-.74,-.13],[0,.06],[.74,-.13]];
    for(const [x,y] of lights){
      // Move three full lighting towers into the foreground. The previous
      // second rig was hidden behind the winged kaiju at gameplay scale.
      const frontZ=.91;
      k.strut([x,-.70,frontZ-.02],[x,y,frontZ],.035,ink.metal,{metalness:.55});
      for(let i=0;i<4;i++){
        const yy=-.68+i*(y+.68)/4;
        k.strut([x-.07,yy,frontZ-.02],[x+.07,yy+.09,frontZ-.02],
          .015,ink.metal);
      }
      const lamp=k.cyl(x,y+.05,frontZ+.08,.095,.16,.23,ink.midnight,
        Math.PI/2,0,{metalness:.5});
      lamp.rotation.z=(x>0?-.4:x<0?.4:0);
      const glow=k.ball(x,y+.10,frontZ+.22,.13,.08,.065,ink.bone,
        {emissive:0xa79456,roughness:.2});
      glow.material.depthWrite=false;
      const beam=k.cone(x*.48,y+.22,frontZ+.20,.16,.65,0xe2d7ae);
      beam.material.transparent=true;
      beam.material.opacity=.28;
      beam.material.depthWrite=false;
      beam.rotation.z=-x*.32;
    }
    for(let i=0;i<7;i++){
      const theta=i*Math.PI/6;
      const p=[Math.cos(theta)*.91,-.71,Math.sin(theta)*.22+.18];
      k.cube(p[0],p[1],p[2],.16,.10,.16,
        i%2?0x626f71:0x9d8367,{metalness:.14});
    }
  };
  const amphibiousCanal=()=>{
    for(let i=0;i<5;i++){
      const x=-.74+i*.37;
      k.arc([[x,-.48,.54],[x+.14,-.41,.62],[x+.33,-.48,.56]],
        .033,ink.sky,{metalness:.25,roughness:.2});
    }
    for(const side of [-1,1]){
      k.strut([side*.82,-.82,.21],[side*.82,-.28,.26],
        .065,ink.earth);
      k.cube(side*.73,-.27,.26,.38,.08,.18,ink.bone);
    }
    // Arch bridge and two stepped banks provide an actual river-crossing
    // silhouette. Waterline reaches the monster's lower torso.
    for(let segment=0;segment<12;segment++){
      const angle=Math.PI*(segment+.5)/12;
      const x=Math.cos(angle)*.84;
      const y=-.28+Math.sin(angle)*.29;
      k.cube(x,y,.12,.17,.11,.16,
        segment%2?0x9f9482:0xb9a88c,{roughness:.87});
    }
    for(const side of [-1,1])
      for(let step=0;step<3;step++)
        k.cube(side*(.90+step*.095),-.41-step*.16,.30,
          .15,.12,.36,0x948b76,{roughness:.89});
    for(let i=0;i<7;i++){
      const x=(i-3)*.14;
      k.cone(x,-.39,.60,.040,.18,ink.sky,
        ((i%2)*2-1)*.17);
    }
    const surface=k.ball(0,-.22,.35,.94,.055,.51,0x2e8190,
      {transparent:true,opacity:.56,metalness:.25,roughness:.12});
    surface.material.depthWrite=false;
  };
  const net=()=>{
    for(let row=0;row<(k.high?7:4);row++){
      const y=-.22+row*.12;
      k.strut([-.62,y,.83],[.70,y+.10,.74],.012,ink.bone);
    }
    for(let col=0;col<(k.high?7:4);col++){
      const x=-.56+col*.18;
      k.strut([x,-.28,.87],[x+.10,.53,.74],.012,ink.bone);
    }
  };
  const kind=desc.subjectKind;
  if(/city-demolition|urban|city-inferno|city-defense|city-emergency|polluted-city/.test(kind)){
    city(k);if(/demolition/.test(kind))
      k.cube(-.75,-.08,.27,.36,.52,.20,ink.earth).rotation.z=.32;
  }
  if(/rescue-vehicle|city-emergency/.test(kind))ambulance();
  if(/swarm-tech|airlift|robot-rescue-air/.test(kind))drones();
  if(/orbital|satellite|communications/.test(kind))satellite();
  if(/military-vehicle|maser|national/.test(kind))tank();
  if(/fairy|priestess|shobijin|moth-revival/.test(kind))priestesses();
  if(/cable|wire|city-lightning/.test(kind))cables();
  if(/biotech-organ|giant-brain|kaiju-analysis/.test(kind))brain();
  if(/cinema|film/.test(kind))camera();
  if(/military-squad|super-soldier|city-defense/.test(kind))army();
  if(/industrial-energy|inner-core|reactor|power-plant/.test(kind))pipes();
  if(/weaponized|robot-army|robot-fortress|robot-bulwark/.test(kind))blades();
  if(/spotlight|night|searchlight/.test(kind))spotlight();
  if(/searchlight-trap/.test(kind))stadiumSpotlights();
  if(/orbital-laser/.test(kind))orbitalArray();
  if(/kaiju-aquatic|urban-flood/.test(kind))amphibiousCanal();
  if(/communications-outage/.test(kind)){
    for(let i=0;i<4;i++){
      const x=-.68+i*.28;
      k.cube(x,-.63,.58,.21,.18,.25,ink.metal,{metalness:.6});
      k.cyl(x,-.52,.71,.042,.060,.10,primary,Math.PI/2);
      k.strut([x,-.49,.74],[.66,.34,.52],.012,secondary);
    }
  }
  if(/restraint|net/.test(kind))net();
  if(/energy-shield|force-shield|dragon-wing-shield|robot-bulwark/.test(kind))
    k.ball(0,.08,.50,.75,.85,.52,secondary,
      {transparent:true,opacity:.12,metalness:.70,roughness:.10});
  if(/time-lock|portal-device|cosmic-gate|gravity-prison/.test(kind)){
    const hoop=k.add(new THREE.TorusGeometry(.46,.055,8,28),
      k.mat(primary,{emissive:0x182b2e,metalness:.46}),0,.20,.69);
    hoop.rotation.y=.31;
  }
  // Each individual card gets a small sculpted foreground stage describing
  // the card's unique composition. It is actual geometry, not a UV-decal
  // copy of the card name. The deterministic color/shape rhythm is keyed by
  // that card's semantic scene, rather than the generic monster archetype.
  const stageSeed=hash(kind+"|"+desc.id);
  const rhythm=3+(stageSeed%4);
  const variation=((stageSeed>>>5)&255)/255;
  const heightShift=((stageSeed>>>15)&255)/255;
  for(let i=0;i<rhythm;i++){
    const t=i/Math.max(1,rhythm-1);
    const side=i%2?-1:1;
    const x=side*(.65+t*.13+variation*.08);
    const base=-.70+(t*.08)+heightShift*.045;
    if(kind.includes("city")||kind.includes("military")||kind.includes("industrial")){
      k.cube(x,base+.10,.22,.09,.20+t*.13,.11,
        i%2?primary:ink.metal,{metalness:.27});
    }else if(kind.includes("weather")||kind.includes("sonic")||
        kind.includes("wing")||kind.includes("flight")){
      k.arc([[x,base,.33],[x+side*.11,base+.20,.41],
        [x+side*.24,base+.30,.38]],.017,i%2?primary:secondary);
    }else if(kind.includes("mutation")||kind.includes("slime")||
        kind.includes("chemical")||kind.includes("toxic")){
      k.ball(x,base+.08,.33,.075,.09+t*.035,.10,
        i%2?primary:secondary,{roughness:.36});
    }else{
      k.cone(x,base+.10,.30,.05,.18+t*.15,
        i%2?primary:secondary,side*.20);
    }
  }
}

/**
 * Many original miniature parts become a small number of PBR material
 * batches without turning into a billboard. Source vertices, shading
 * normals, depth and real castable silhouette remain three-dimensional.
 */
function mergeByMaterial(THREE,root){
  const meshes=root.children.filter(obj=>obj.isMesh);
  const batches=new Map();
  for(const mesh of meshes){
    mesh.updateMatrix();
    let geometry=mesh.geometry.clone();
    if(geometry.index){
      const nonIndexed=geometry.toNonIndexed();
      geometry.dispose();geometry=nonIndexed;
    }
    geometry.applyMatrix4(mesh.matrix);
    const key=mesh.material;
    let batch=batches.get(key);
    if(!batch){batch=[];batches.set(key,batch);}
    batch.push(geometry);
  }
  for(const mesh of meshes){
    mesh.geometry.dispose();
    root.remove(mesh);
  }
  for(const [material,geometries] of batches){
    const merged=new THREE.BufferGeometry();
    for(const attrName of ["position","normal","uv"]){
      const attributes=geometries.map(g=>g.getAttribute(attrName));
      if(attributes.some(a=>!a))throw new Error("Missing "+attrName+" in 3D scene mesh");
      const count=attributes.reduce((n,a)=>n+a.array.length,0);
      const combined=new Float32Array(count);
      let offset=0;
      for(const attr of attributes){
        combined.set(attr.array,offset);offset+=attr.array.length;
      }
      merged.setAttribute(attrName,new THREE.BufferAttribute(
        combined,attributes[0].itemSize));
    }
    merged.computeBoundingSphere();
    const mesh=new THREE.Mesh(merged,material);
    // Multiple expensive shadow-map passes on miniature detail can double
    // scene calls. The physical card itself casts the grounding shadow.
    mesh.castShadow=false;
    mesh.receiveShadow=true;
    mesh.name="sculpture-material-batch";
    root.add(mesh);
    for(const g of geometries)g.dispose();
  }
  return {parts:meshes.length,batches:root.children.length};
}

/**
 * Generate a distinct 3D illustrated miniature on the scanned card.
 * All sub-objects use world-space geometry; the card scan remains only the
 * underlying readable print, never the subject of the diorama.
 */
export function createCardIllustration3D(THREE,{id,width,height,profile={},quality="preview"}={}){
  if(!(width>0&&height>0))throw new TypeError("Invalid card model dimensions");
  const desc=describeCardIllustration(id,profile);
  const group=new THREE.Group();
  group.name="illustrated-3d:"+id;
  group.userData={cardId:id,descriptor:desc,quality,realGeometry:true};
  const root=new THREE.Group();
  root.name="diorama-model-root";
  root.position.set(0,height*.14,.092);
  root.scale.setScalar(Math.min(width/2.2,height/3.04)*.65);
  group.add(root);
  const k=createKit(THREE,root,{quality,seed:desc.seed});
  const objectOnly=new Set(["orbital-laser","communications-outage"]);
  const monster=objectOnly.has(desc.subjectKind)?null:
    desc.monster??(
      desc.subjectKind==="searchlight-trap"?"rodan":
      desc.motifs.includes("tech")?"mechagodzilla":
      desc.motifs.includes("wings")?"rodan":
      desc.motifs.includes("smoke")?"hedorah":
      desc.motifs.includes("mind")?"mothra":"godzilla");
  if(monster)character(THREE,k,monster);
  props(THREE,k,desc);
  const merge=mergeByMaterial(THREE,root);
  group.userData.subjectMonster=monster;
  group.userData.geometryCount=merge.parts;
  group.userData.drawCallsEstimate=merge.batches;
  group.userData.pieces=root.children.length;
  return group;
}

export function disposeCardIllustration3D(group){
  const geometry=new Set(),materials=new Set();
  group.traverse(obj=>{
    if(obj.geometry)geometry.add(obj.geometry);
    if(obj.material)for(const mat of Array.isArray(obj.material)?obj.material:[obj.material])
      materials.add(mat);
  });
  for(const g of geometry)g.dispose();
  for(const m of materials)m.dispose();
}
