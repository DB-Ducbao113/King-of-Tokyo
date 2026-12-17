/**
 * Full-print inspector: gesture-only viewer, never an action on the game.
 * Zoom/pan the 4032px derived scan while a dedicated 3D link leads to the
 * separately lit physical card. No game-engine, market or choice mutations.
 */
export function bindCardPrintInspector({stage,image,zoomIn,zoomOut,fit,status}){
  if(!stage||!image||!zoomIn||!zoomOut||!fit||!status)
    throw new TypeError("Print inspector needs stage, image and controls");
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  let scale=1,panX=0,panY=0,gesture=null;
  const pointers=new Map();
  const display=()=>{
    const rect=stage.getBoundingClientRect();
    const maxX=rect.width*Math.max(0,scale-1)*.5;
    const maxY=rect.height*Math.max(0,scale-1)*.5;
    panX=clamp(panX,-maxX,maxX);
    panY=clamp(panY,-maxY,maxY);
    image.style.transform="translate3d("+panX+"px,"+panY+"px,0) scale("+scale+")";
    status.textContent=Math.round(scale*100)+"%";
  };
  const setZoom=value=>{
    scale=clamp(value,1,4);
    if(scale===1){panX=0;panY=0;}
    display();
  };
  const reset=()=>{scale=1;panX=0;panY=0;pointers.clear();gesture=null;display();};
  zoomIn.addEventListener("click",()=>setZoom(scale*1.35));
  zoomOut.addEventListener("click",()=>setZoom(scale/1.35));
  fit.addEventListener("click",reset);
  stage.addEventListener("wheel",event=>{
    event.preventDefault();
    setZoom(scale*Math.exp(clamp(-event.deltaY,-250,250)*.0018));
  },{passive:false});
  function pair(){
    const [a,b]=[...pointers.values()];
    return a&&b?{
      x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,
      length:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),
    }:null;
  }
  function start(){
    if(pointers.size>=2){
      const p=pair();
      gesture={mode:"pinch",span:p.length,scale,x:p.x,y:p.y};
    }else if(pointers.size===1){
      const p=[...pointers.values()][0];
      gesture={mode:"pan",x:p.x,y:p.y};
    }else gesture=null;
  }
  stage.addEventListener("pointerdown",event=>{
    if(event.button!==0)return;
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    try{stage.setPointerCapture(event.pointerId);}catch{/* expired pointer */}
    start();
  });
  stage.addEventListener("pointermove",event=>{
    if(!pointers.has(event.pointerId))return;
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(pointers.size>=2){
      if(gesture?.mode!=="pinch")start();
      const next=pair();
      scale=clamp(gesture.scale*next.length/gesture.span,1,4);
      panX+=next.x-gesture.x;panY+=next.y-gesture.y;
      gesture.x=next.x;gesture.y=next.y;
    }else if(gesture){
      if(scale>1){panX+=event.clientX-gesture.x;panY+=event.clientY-gesture.y;}
      gesture.x=event.clientX;gesture.y=event.clientY;
    }
    display();
  });
  const release=event=>{
    if(!pointers.has(event.pointerId))return;
    pointers.delete(event.pointerId);
    start();
  };
  for(const type of ["pointerup","pointercancel","lostpointercapture"])
    stage.addEventListener(type,release);
  stage.addEventListener("dblclick",reset);
  stage.addEventListener("keydown",event=>{
    const commands={
      "+":()=>setZoom(scale*1.3),
      "=":()=>setZoom(scale*1.3),
      "-":()=>setZoom(scale/1.3),
      "0":reset,
      ArrowLeft:()=>{panX+=36;display();},
      ArrowRight:()=>{panX-=36;display();},
      ArrowUp:()=>{panY+=36;display();},
      ArrowDown:()=>{panY-=36;display();},
    };
    const action=commands[event.key];
    if(!action)return;
    event.preventDefault();action();
  });
  display();
  return Object.freeze({
    reset,
    get snapshot(){return {scale,panX,panY,pointers:pointers.size};},
  });
}
