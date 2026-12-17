/**
 * Deterministic, gameplay-read-only cinematography for the S7 tabletop.
 *
 * Framing uses real Three.js mesh bounds supplied by the scene. The director
 * itself has no DOM, engine or WebGL dependency, so timings and decision
 * priorities can be regression-tested without driving a fake game.
 *
 * Shot grammar (one camera move per beat; no continuous idle camera):
 *  establish  — high, wide, table + printed-board scale reference
 *  roll       — low oblique dolly/arc along the existing physical dice
 *  result     — cut to legible near-overhead locked dice
 *  market     — controlled push-in to the selected real printed card
 *  tokyo      — medium low-angle follow to the entering standee
 *  damage     — medium focus on the Monster that actually lost health
 *  multi-impact — a readable overhead view containing every damaged Monster
 *  winner     — near-eye-level slow push to the actual surviving winner
 *
 * A later committed event replaces an earlier shot; manual orbit cancels it.
 * Reduced motion always selects the FINAL static frame, never an intermediate
 * position. Units are Three.js world units and seconds.
 */
const PI=Math.PI;
const CLAMP=(n,min,max)=>Math.max(min,Math.min(max,n));
const finite=(v,name)=>{if(!Number.isFinite(v))throw new TypeError("Invalid "+name);return v;};
const smooth=t=>t*t*(3-2*t);

export const SHOT_KINDS=Object.freeze([
  "establish","roll","dice-result","market","tokyo-entry",
  "damage","multi-impact","winner","player","manual",
  "inspect-card","inspect-monster","inspect-book",
]);

export function effectiveCameraBounds(min,max){
  if(!Array.isArray(min)||!Array.isArray(max)||min.length!==3||max.length!==3)
    throw new TypeError("A 3D shot needs a real [min,max] bounding box");
  const lo=min.map((v,i)=>finite(v,"bounds min "+i));
  const hi=max.map((v,i)=>finite(v,"bounds max "+i));
  if(lo.some((v,i)=>v>hi[i]))throw new RangeError("Inverted shot bounds");
  return Object.freeze({min:lo,max:hi});
}

const directions=(az,el)=>({
  // View basis calculated from the polar position of the camera.
  toward:[Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el)],
  right:[Math.cos(az),0,-Math.sin(az)],
  up:[-Math.sin(az)*Math.sin(el),Math.cos(el),-Math.cos(az)*Math.sin(el)],
});
const dot=(p,v)=>p[0]*v[0]+p[1]*v[1]+p[2]*v[2];

/** Exact perspective fit of all 8 bounding-box corners at a fixed camera angle. */
export function fitShotBounds(bounds,{
  azimuth=0,elevation=.8,fov=44,aspect=16/9,
  marginX=.87,marginY=.83,minDistance=6,maxDistance=120,
  verticalBias=0,minElevation=.24,maxElevation=1.34,
}={}){
  const {min,max}=effectiveCameraBounds(bounds.min,bounds.max);
  if(!(aspect>0)||!(fov>15&&fov<100))throw new RangeError("Invalid camera lens");
  const az=finite(azimuth,"azimuth");
  const el=CLAMP(finite(elevation,"elevation"),
    finite(minElevation,"min elevation"),finite(maxElevation,"max elevation"));
  const center=min.map((v,i)=>(v+max[i])/2);
  const basis=directions(az,el);
  const width=max[0]-min[0],height=max[1]-min[1],depth=max[2]-min[2];
  const shift=CLAMP(verticalBias,-.17,.17)*Math.max(width*.5,height,depth*.5);
  for(let i=0;i<3;i++)center[i]-=basis.up[i]*shift;
  const tanV=Math.tan((fov*PI/180)/2),tanH=tanV*aspect;
  const hSafe=CLAMP(marginX,.35,1)*tanH;
  const vSafe=CLAMP(marginY,.35,1)*tanV;
  let required=minDistance;
  for(const x of [min[0],max[0]])for(const y of [min[1],max[1]])
    for(const z of [min[2],max[2]]){
      const delta=[x-center[0],y-center[1],z-center[2]];
      const near=dot(delta,basis.toward);
      required=Math.max(required,
        near+Math.abs(dot(delta,basis.right))/hSafe,
        near+Math.abs(dot(delta,basis.up))/vSafe);
    }
  return Object.freeze({
    azimuth:az,elevation:el,
    distance:CLAMP(required,minDistance,maxDistance),
    center,fov,
    fittedDistance:required,
    subjectSize:[width,height,depth],
  });
}

/** One-tap inspection looks square at the actual PRINTED surface.
 *  Flat cards/books lie in the XZ tabletop plane, thus their readable face
 *  is viewed from nearly +Y. Die-cut standees are vertical and face +Z.
 *  Fit the true subject bbox, not the full table or an HTML card inspector.
 */
export function planDirectInspectShot(kind,bounds,{aspect=16/9,faceAngle=0}={}){
  if(!["card","monster","book"].includes(kind))
    throw new RangeError("Unknown inspection subject: "+kind);
  const flat=kind!=="monster";
  // A physical two-page book contains far more small print than a card.
  // Its spread needs almost the whole canvas; selecting one printed page
  // then fits that page independently for reading on a narrow phone.
  const book=kind==="book";
  const target=fitShotBounds(bounds,{
    aspect,
    azimuth:flat?0:CLAMP(finite(faceAngle,"face angle"),-.5,.5),
    elevation:flat?(book?1.532:1.525):.19,
    minElevation:.10,maxElevation:1.535,
    fov:book?34:flat?37:39,
    marginX:book?.94:flat?.79:.82,
    marginY:book?.90:flat?.78:.82,
    minDistance:book?.9:flat?1.9:3.6,
    maxDistance:70,
  });
  return Object.freeze({...target,kind:"inspect-"+kind});
}

/** The selected shot is semantic; its actual bounds come from visible meshes. */
export function planShot(kind,bounds,{aspect=16/9,mobile=aspect<.8,angleOverride=null}={}){
  if(!SHOT_KINDS.includes(kind))throw new RangeError("Unknown camera shot: "+kind);
  const presets={
    // Align the long tabletop edge with the portrait screen. Keep enough
    // perspective to see physical cardboard standees instead of a flat map.
    // Wide monitors have room to let the actual tabletop own more of the
    // viewport. The previous .76 safety margin made a 6-Monster table feel
    // like a small decorative thumbnail; keep a stricter full-bounds fit on
    // portrait, but use the available landscape lens area without clipping.
    establish:{az:mobile?-1.52:-.30,el:mobile?1.18:.84,fov:mobile?53:46,
      min:mobile?12:17,pad:mobile?.90:aspect>2?.86:.82,bias:mobile?-.03:0},
    roll:{az:-.65,el:.43,fov:mobile?56:45,min:mobile?7.8:9.2,pad:mobile?.83:.64,bias:-.07},
    "dice-result":{az:.13,el:1.19,fov:mobile?57:46,min:mobile?7.5:9,pad:mobile?.81:.65,bias:mobile?-.06:0},
    market:{az:.16,el:.93,fov:mobile?52:41,min:mobile?6.2:7.2,pad:.77,bias:mobile?-.10:-.04},
    "tokyo-entry":{az:-.40,el:.48,fov:mobile?53:42,min:mobile?7.4:8.1,pad:.78,bias:-.10},
    damage:{az:.37,el:.55,fov:mobile?53:41,min:mobile?7.8:8.5,pad:.78,bias:-.09},
    "multi-impact":{az:-.34,el:1.04,fov:mobile?57:46,
      min:mobile?11.5:12,pad:.82,bias:mobile?-.04:0},
    winner:{az:-.18,el:.42,fov:mobile?47:39,min:mobile?6.2:7,pad:.70,bias:-.10},
    player:{az:.18,el:.92,fov:mobile?53:43,min:mobile?8:9,pad:.83,bias:mobile?-.05:0},
    manual:{az:.25,el:.85,fov:mobile?53:44,min:mobile?9:12,pad:.87,bias:0},
  };
  const v=presets[kind];
  const az=angleOverride?.azimuth??v.az,el=angleOverride?.elevation??v.el;
  const fitted=fitShotBounds(bounds,{
    azimuth:az,elevation:el,fov:v.fov,aspect,
    minDistance:v.min,marginX:v.pad,marginY:v.pad,
    verticalBias:v.bias,
  });
  // Roll dolly never crops the actual physical extra black dice. A single
  // selected market card intentionally fills substantially more of the frame.
  return Object.freeze({...fitted,kind});
}

/** Detect only committed transitions; no card-rules guessing or log rewrite. */
export function classifyShotEvent(before,after,action=null){
  if(!before||!after)return null;
  if(after.phase==="finished"&&before.phase!=="finished"){
    return {kind:"winner",playerId:after.winnerId??null,priority:100};
  }
  const previous=new Map(before.players.map(p=>[p.id,p]));
  const entries=after.players.filter(p=>p.tokyo!=null&&
    previous.get(p.id)?.tokyo!==p.tokyo);
  if(entries.length)return {kind:"tokyo-entry",playerId:entries[0].id,priority:90};
  const damaged=after.players.map(p=>({
    id:p.id,loss:Math.max(0,(previous.get(p.id)?.hp??p.hp)-p.hp),
  })).filter(p=>p.loss>0).sort((a,b)=>b.loss-a.loss);
  if(damaged.length>1)return {
    kind:"multi-impact",targetIds:damaged.map(p=>p.id),
    damage:damaged.reduce((sum,p)=>sum+p.loss,0),priority:85,
  };
  if(damaged.length)return {
    kind:"damage",playerId:damaged[0].id,damage:damaged[0].loss,priority:80,
  };
  if(before.phase==="setup"&&after.phase!=="setup"&&after.phase!=="finished")
    return {kind:"establish",priority:20};
  if(action?.type==="roll"||action?.type==="specialReroll")
    return {kind:"roll",priority:50};
  if(action?.type==="resolveRoll")
    return {kind:"dice-result",priority:45};
  if(action?.type==="buy"&&
     after.players.some(p=>p.keeps.length>(previous.get(p.id)?.keeps.length??0))){
    const acquired=after.players.flatMap(p=>p.keeps.filter(id=>
      !(previous.get(p.id)?.keeps??[]).includes(id)));
    return {kind:"market",cardId:acquired[0]??null,priority:30};
  }
  return null;
}

const mix=(a,b,t)=>a+(b-a)*t;
function interpolatePose(from,to,t){
  const eased=smooth(CLAMP(t,0,1));
  return {
    azimuth:mix(from.azimuth,to.azimuth,eased),
    elevation:mix(from.elevation,to.elevation,eased),
    distance:mix(from.distance,to.distance,eased),
    fov:mix(from.fov,to.fov,eased),
    center:from.center.map((v,i)=>mix(v,to.center[i],eased)),
  };
}

/**
 * A short, interruptible shot sequence. Every shot stops at a readable
 * composed final frame. It never owns the engine, camera, DOM, or RAF.
 */
export function createShotDirector(){
  let stages=null,stageIndex=0,stageTime=0;
  let lastKind="manual",interruptReason=null,interruptCount=0,shotCount=0;
  let lastPose=null,lastPlan=null,lastCompleted=null,subjectId=null;
  function start(sequence,{kind=null,subject=null,reducedMotion=false}={}){
    if(!Array.isArray(sequence)||!sequence.length)
      throw new TypeError("Shot sequence must contain stages");
    for(const stage of sequence){
      if(!stage?.to||!(stage.duration>0)||!stage.from)
        throw new TypeError("Camera stage requires from, to, positive duration");
    }
    stages=sequence.map(s=>({...s}));
    stageIndex=0;stageTime=0;
    lastPlan=stages.at(-1).to;
    lastKind=kind??stages[0].kind??"manual";
    subjectId=subject;
    interruptReason=null;shotCount++;
    lastCompleted=null;
    if(reducedMotion){
      lastPose=stages.at(-1).to;
      lastCompleted=stages.at(-1).kind??lastKind;
      stages=null;
    }
    return lastPose;
  }
  function sample(dt,{reducedMotion=false}={}){
    if(!stages)return null;
    if(reducedMotion){
      lastPose=stages.at(-1).to;
      lastCompleted=stages.at(-1).kind??lastKind;
      stages=null;
      return lastPose;
    }
    let remaining=Math.max(0,Math.min(finite(dt,"shot dt"),.15));
    while(stages){
      const stage=stages[stageIndex];
      const span=stage.duration+(stage.hold??0);
      const advance=Math.min(remaining,Math.max(0,span-stageTime));
      stageTime+=advance;
      remaining-=advance;
      const t=Math.min(1,stageTime/stage.duration);
      lastPose=interpolatePose(stage.from,stage.to,t);
      if(stageTime<span-1e-7 || remaining<=1e-7){
        if(stageTime>=span-1e-7){
          if(stageIndex+1>=stages.length){
            lastCompleted=stage.kind??lastKind;stages=null;
          }else{
            stageIndex++;stageTime=0;
          }
        }
        return lastPose;
      }
      if(stageIndex+1>=stages.length){
        lastCompleted=stage.kind??lastKind;stages=null;
      }else{
        stageIndex++;stageTime=0;
      }
    }
    return lastPose;
  }
  function cancel(reason="manual-orbit"){
    if(stages)interruptCount++;
    stages=null;stageIndex=0;stageTime=0;
    interruptReason=reason;
    return lastPose;
  }
  function info(){
    const stage=stages?.[stageIndex];
    return Object.freeze({
      kind:lastKind,
      stage:stage?.kind??lastCompleted??lastKind,
      active:Boolean(stage),
      progress:stage?CLAMP(stageTime/stage.duration,0,1):1,
      remainingStages:stages?stages.length-stageIndex:0,
      subjectId,shotsPlayed:shotCount,
      interruptions:interruptCount,interruptReason,
      lastCompleted,
      target:(stage?.to??lastPlan)
        ?{...(stage?.to??lastPlan),center:[...(stage?.to??lastPlan).center]}
        :null,
    });
  }
  return Object.freeze({
    start,sample,cancel,info,
    get active(){return stages!==null;},
  });
}
