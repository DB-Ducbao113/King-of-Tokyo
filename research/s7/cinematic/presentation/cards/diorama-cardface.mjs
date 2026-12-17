/**
 * Authored print surface for the 3D sculpture edition of every card.
 *
 * The original reference scan is not flattened behind a floating miniature.
 * Instead, this draws a clean true-resolution PBR printable structure:
 * title, cost, type, a dark sculpture well and a readable rules panel.
 * The kaiju, objects, and event details above this face are actual geometry.
 */
export const SCULPTURE_FACE_VERSION="s7-sculpture-face-4k-v1";

const paletteFor=(profile,kind)=>({
  power:["#2b2020","#c59461","#eddbc2"],
  event:["#1f2830","#c56d55","#f6d8b9"],
  evolution:["#172d34","#8ab4b8","#ebded0"],
})[kind]??["#232422","#c6a77f","#e3dbcc"];

export function createSculptureCardFace(THREE,canvas,{meta,profile,quality="4k"}={}){
  if(!meta?.id||!profile?.id)throw new TypeError("3D card face needs card and profile");
  const kind=profile.kind??(meta.deck==="evolution"?"evolution":
    meta.type==="event"?"event":"power");
  const ratio=meta.ratio??(kind==="event"?1.4:.72);
  const long=quality==="4k"?4032:1024;
  canvas.width=ratio>=1?long:Math.round(long*ratio);
  canvas.height=ratio>=1?Math.round(long/ratio):long;
  const ctx=canvas.getContext("2d");
  if(!ctx)throw new Error("2D context unavailable for sculpture card face");
  const w=canvas.width,h=canvas.height;
  const [dark,metal,ivory]=paletteFor(profile,kind);
  const accent=profile.palette?.[1]??metal;
  const pad=w*.046;
  const titleH=h*.135;
  const rulesY=h*.755;
  const rulesH=h*.195;
  const frameRadius=Math.min(w,h)*.029;
  const round=(x,y,ww,hh,r)=>{
    ctx.beginPath();ctx.roundRect(x,y,ww,hh,r);
  };
  ctx.fillStyle=dark;ctx.fillRect(0,0,w,h);
  const bg=ctx.createLinearGradient(0,0,w,h);
  bg.addColorStop(0,"#38413e");
  bg.addColorStop(.46,dark);
  bg.addColorStop(1,"#151817");
  ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
  ctx.strokeStyle=metal;ctx.lineWidth=w*.018;
  round(pad*.35,pad*.35,w-pad*.7,h-pad*.7,frameRadius);
  ctx.stroke();
  ctx.strokeStyle=accent;ctx.lineWidth=w*.004;
  round(pad*.75,pad*.75,w-pad*1.5,h-pad*1.5,frameRadius*.7);
  ctx.stroke();
  // Active sculpture stage. The geometric character is always rendered as
  // real PBR geometry on top of this independently lit print surface.
  const well=ctx.createRadialGradient(w*.5,h*.42,w*.03,
    w*.5,h*.42,w*.60);
  well.addColorStop(0,"#36443f");
  well.addColorStop(.50,"#232d2c");
  well.addColorStop(1,"#0b1417");
  ctx.fillStyle=well;
  round(pad*1.20,titleH,w-pad*2.4,rulesY-titleH-h*.028,frameRadius*.7);
  ctx.fill();
  ctx.strokeStyle=metal;ctx.lineWidth=w*.004;
  ctx.stroke();
  const beam=ctx.createLinearGradient(w*.5,h*.20,w*.5,h*.75);
  beam.addColorStop(0,"#b3d8c5");
  beam.addColorStop(.55,"rgba(169,227,204,.07)");
  beam.addColorStop(1,"rgba(166,215,185,0)");
  ctx.globalAlpha=.12;
  ctx.fillStyle=beam;
  ctx.beginPath();ctx.moveTo(w*.5,h*.19);
  ctx.lineTo(w*.86,rulesY-h*.03);ctx.lineTo(w*.14,rulesY-h*.03);
  ctx.closePath();ctx.fill();ctx.globalAlpha=1;
  // Art direction identity in physical 4K vector strokes.
  for(let i=0;i<17;i++){
    const a=i*Math.PI*2/17;
    const x=w*.5+Math.cos(a)*w*.44;
    const y=h*.42+Math.sin(a)*h*.235;
    ctx.strokeStyle=i%2?accent:metal;ctx.globalAlpha=.13;
    ctx.lineWidth=w*.002;
    ctx.beginPath();ctx.moveTo(w*.5,h*.44);ctx.lineTo(x,y);ctx.stroke();
  }
  ctx.globalAlpha=1;
  ctx.fillStyle="#202723";
  round(pad*1.10,pad*.90,w-pad*2.2,titleH-pad*.48,frameRadius*.6);
  ctx.fill();
  ctx.strokeStyle=metal;ctx.lineWidth=w*.006;ctx.stroke();
  const cost=meta.cost===null||meta.cost===undefined?"EVOLUTION":
    String(meta.cost)+" ENERGY";
  ctx.font="700 "+Math.max(13,Math.floor(w*.025))+"px system-ui,sans-serif";
  ctx.textBaseline="middle";ctx.fillStyle=accent;
  ctx.fillText(kind.toUpperCase()+"  /  "+cost,pad*1.58,titleH*.35);
  const title=String(meta.name).toUpperCase();
  const titleY=titleH*.71;
  let fontSize=Math.min(w*.075,h*.075);
  do{
    ctx.font="900 "+Math.floor(fontSize)+"px system-ui,sans-serif";
    if(ctx.measureText(title).width<=w-pad*3.0)break;
    fontSize*=.91;
  }while(fontSize>w*.029);
  ctx.fillStyle=ivory;
  ctx.fillText(title,pad*1.58,titleY,w-pad*3.1);
  // Rule panel stays flat and high contrast while the relief rises above.
  ctx.fillStyle="#e4d9c2";
  round(pad*1.08,rulesY,w-pad*2.16,rulesH,frameRadius*.5);
  ctx.fill();
  ctx.strokeStyle=metal;ctx.lineWidth=w*.005;ctx.stroke();
  ctx.fillStyle="#393b32";
  const body=String(meta.description??"No additional rule text");
  let bodySize=Math.max(16,Math.floor(Math.min(w*.047,h*.028)));
  const maxWidth=w-pad*3.0;
  const maxLines=kind==="event"?4:5;
  const buildLines=font=>{
    ctx.font="500 "+font+"px system-ui,sans-serif";
    const words=body.split(/\s+/);
    const lines=[];let line="";
    for(const word of words){
      const next=line?line+" "+word:word;
      if(ctx.measureText(next).width>maxWidth&&line){
        lines.push(line);line=word;
      }else line=next;
    }
    if(line)lines.push(line);
    return lines;
  };
  let lines=buildLines(bodySize);
  while(lines.length>maxLines&&bodySize>Math.floor(w*.022)){
    bodySize=Math.max(10,Math.floor(bodySize*.92));lines=buildLines(bodySize);
  }
  ctx.textBaseline="top";
  const lineHeight=bodySize*1.35;
  let textY=rulesY+h*.022;
  for(const line of lines.slice(0,maxLines)){
    ctx.fillText(line,pad*1.55,textY,maxWidth);
    textY+=lineHeight;
  }
  ctx.fillStyle=metal;
  ctx.textBaseline="bottom";
  ctx.font="600 "+Math.max(13,Math.floor(w*.021))+"px system-ui,sans-serif";
  ctx.fillText(profile.monster?profile.monster.toUpperCase():
    kind.toUpperCase(),pad*1.5,h-pad*.45);
  ctx.textAlign="right";
  ctx.fillText("3D ATELIER",w-pad*1.5,h-pad*.45);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  texture.generateMipmaps=true;
  return texture;
}
