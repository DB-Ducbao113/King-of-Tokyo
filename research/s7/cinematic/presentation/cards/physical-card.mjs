/**
 * Physical card construction for the tabletop.
 *
 * The scan is printed into a recessed lacquer surface. Thickness, bevel,
 * layered cardstock, embossed foiled border, inlay and rear medallion are
 * separate, genuinely illuminated 3D geometry. Scans do not become geometry
 * or magically acquire detail from a 4K resample.
 *
 * The front collision mesh is kept separate from the detail objects so a
 * click always selects the same authoritative game card ID.
 */

const SWATCHES=Object.freeze({
  event:{edge:0x673f34,foil:0xc88c65,ink:"#823d32",paper:"#f2d3ac"},
  evolution:{edge:0x37535b,foil:0x9cbabe,ink:"#284854",paper:"#d5e6df"},
  keep:{edge:0x514032,foil:0xd5b277,ink:"#59432f",paper:"#f0dfb6"},
});

export const CARD_MODEL_VERSION="s7-layered-physical-v1";
export const CARD_MODEL_LAYERS=Object.freeze([
  "cardstock-core","foiled-edge","printed-inlay","raised-border",
  "embossed-corners","rear-medallion",
]);

function roundedPath(THREE,width,height,radius){
  const x=-width/2,y=-height/2;
  const r=Math.min(radius,width*.16,height*.16);
  const s=new THREE.Shape();
  s.moveTo(x+r,y);
  s.lineTo(x+width-r,y);
  s.quadraticCurveTo(x+width,y,x+width,y+r);
  s.lineTo(x+width,y+height-r);
  s.quadraticCurveTo(x+width,y+height,x+width-r,y+height);
  s.lineTo(x+r,y+height);
  s.quadraticCurveTo(x,y+height,x,y+height-r);
  s.lineTo(x,y+r);
  s.quadraticCurveTo(x,y,x+r,y);
  return s;
}

function framedShape(THREE,width,height,radius,inset){
  const shape=roundedPath(THREE,width,height,radius);
  const w=width-2*inset,h=height-2*inset;
  const hole=roundedPath(THREE,w,h,Math.max(.008,radius-inset));
  // Shape holes must be wound clockwise for the extruder.
  const points=hole.getPoints(8).reverse();
  const cut=new THREE.Path();
  cut.setFromPoints(points);
  shape.holes.push(cut);
  return shape;
}

/** A shared 1K rear pattern is real procedural artwork, never scan-mirrored.
 * The scene table flips the card over its X axis, whereas the gallery shows
 * its long edge using Y. The reverse UV orientation must match that axis:
 * 180-degree UV spin for X only; a Y-flipped card already faces upright.
 */
export function createCardBackTexture(THREE,canvas,kind="keep",flipAxis="x"){
  const swatch=SWATCHES[kind]??SWATCHES.keep;
  const ctx=canvas.getContext("2d");
  if(!ctx)throw new Error("Card back texture requires a Canvas2D context");
  canvas.width=1024;canvas.height=1024;
  ctx.fillStyle=swatch.ink;ctx.fillRect(0,0,1024,1024);
  const grad=ctx.createRadialGradient(512,512,45,512,512,650);
  grad.addColorStop(0,"#735b48");grad.addColorStop(.6,swatch.ink);
  grad.addColorStop(1,"#211e1b");
  ctx.fillStyle=grad;ctx.fillRect(0,0,1024,1024);
  ctx.strokeStyle="rgba(241,214,166,.22)";
  for(let i=0;i<28;i++){
    const a=i*Math.PI/14;
    ctx.beginPath();
    ctx.moveTo(512+Math.cos(a)*178,512+Math.sin(a)*178);
    ctx.lineTo(512+Math.cos(a)*650,512+Math.sin(a)*650);
    ctx.stroke();
  }
  for(const inset of [45,64]){
    ctx.strokeStyle=inset===45?"#f1c98d":"#967550";
    ctx.lineWidth=inset===45?7:3;
    ctx.strokeRect(inset,inset,1024-inset*2,1024-inset*2);
  }
  ctx.beginPath();ctx.arc(512,512,174,0,Math.PI*2);
  ctx.lineWidth=14;ctx.strokeStyle="#e0bc83";ctx.stroke();
  ctx.beginPath();ctx.arc(512,512,151,0,Math.PI*2);
  ctx.lineWidth=3;ctx.strokeStyle="#e0bc83";ctx.stroke();
  ctx.font="900 136px Georgia,serif";
  ctx.fillStyle="#f4d79e";
  ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.fillText(kind==="event"?"火":kind==="evolution"?"進":"怪",512,508);
  ctx.font="bold 32px system-ui";
  ctx.letterSpacing="6px";
  ctx.fillText("TOKYO",512,742);
  const tex=new THREE.CanvasTexture(canvas);
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.anisotropy=4;
  tex.generateMipmaps=true;
  if(flipAxis==="x"){
    tex.center.set(.5,.5);
    tex.rotation=Math.PI;
  }else if(flipAxis!=="y"){
    throw new TypeError("Card reverse flip axis must be x or y");
  }
  return tex;
}

/** Scanned ink relief, built only for the card currently in focus.
 * Three-dimensional vertex displacement remains within the illustration
 * area. Borders, title, card cost and rules text remain perfectly planar,
 * readable and unwarped. This is embossing, not reconstructed 3D character
 * geometry; the source's actual resolution is unchanged.
 */
export function buildPrintedReliefGeometry(THREE,{
  pixels,pixelWidth,pixelHeight,width,height,kind="keep",
  segmentsX=52,segmentsY=72,
}={}){
  if(!(pixels?.length>=pixelWidth*pixelHeight*4)||
      !(pixelWidth>1&&pixelHeight>1&&width>0&&height>0))
    throw new TypeError("Relief requires valid RGBA image data and dimensions");
  const geo=new THREE.PlaneGeometry(width,height,segmentsX,segmentsY);
  const xyz=geo.attributes.position;
  const uv=geo.attributes.uv;
  const range=kind==="evolution"?[.08,.75]:kind==="event"?[.14,.69]:[.16,.64];
  const smooth=(t)=>{const u=Math.max(0,Math.min(1,t));return u*u*(3-2*u);};
  const margin=(value,min,max,fade)=>
    smooth((value-min)/fade)*smooth((max-value)/fade);
  let maxHeight=0;
  for(let i=0;i<xyz.count;i++){
    const u=uv.getX(i),v=uv.getY(i);
    const top=1-v;
    const mask=margin(top,range[0],range[1],.085)*
      margin(u,.095,.905,.085);
    if(mask<.0001)continue;
    const x=Math.min(pixelWidth-1,Math.round(u*(pixelWidth-1)));
    const y=Math.min(pixelHeight-1,Math.round(top*(pixelHeight-1)));
    let brightness=0,chroma=0;
    // Average a 3x3 patch to reduce jagged relief from scan typography.
    for(let oy=-1;oy<=1;oy++)for(let ox=-1;ox<=1;ox++){
      const xx=Math.max(0,Math.min(pixelWidth-1,x+ox));
      const yy=Math.max(0,Math.min(pixelHeight-1,y+oy));
      const p=(yy*pixelWidth+xx)*4;
      const r=pixels[p]/255,g=pixels[p+1]/255,b=pixels[p+2]/255;
      brightness+=(.2126*r+.7152*g+.0722*b)/9;
      chroma+=(Math.max(r,g,b)-Math.min(r,g,b))/9;
    }
    // Dark character silhouettes and chromatic colored ink rise above the
    // paper. The displacement stays below 3% of a world unit.
    const depth=mask*(.009+.020*(
      .66*Math.max(0,.78-brightness)/.78+.34*chroma));
    xyz.setZ(i,depth);
    maxHeight=Math.max(maxHeight,depth);
  }
  xyz.needsUpdate=true;
  geo.computeVertexNormals();
  geo.userData={relief:true,maxHeight,kind};
  return geo;
}

/**
 * @returns {object} {group,mesh,frame,front,back,metrics}
 * Every resource is owned by the card except a supplied shared backTexture.
 */
export function createPhysicalCard(THREE,{id,kind="keep",width,height,texture,
  backTexture=null,detail=true}={}){
  if(!id||!(width>0)||!(height>0)||!texture)
    throw new TypeError("Physical card requires ID, dimensions and front scan");
  const swatch=SWATCHES[kind]??SWATCHES.keep;
  const group=new THREE.Group();
  group.name="3d-card:"+id;
  const elements=[];
  const attach=(mesh,role)=>{
    mesh.name="card-"+role;
    mesh.userData.role=role;
    group.add(mesh);
    elements.push(mesh);
    return mesh;
  };
  const coreShape=roundedPath(THREE,width,height,.075);
  const coreGeo=new THREE.ExtrudeGeometry(coreShape,{
    depth:.068,steps:1,curveSegments:8,
    bevelEnabled:true,bevelThickness:.010,bevelSize:.012,bevelSegments:3,
  });
  coreGeo.translate(0,0,-.034);
  const paper=new THREE.MeshStandardMaterial({
    color:0xe2d1b7,roughness:.93,metalness:0,
  });
  const edge=new THREE.MeshStandardMaterial({
    color:swatch.edge,roughness:.57,metalness:.16,
  });
  const mesh=attach(new THREE.Mesh(coreGeo,[paper,edge]),"cardstock-core");
  mesh.castShadow=true;mesh.receiveShadow=true;
  mesh.userData.cardId=id;

  // A tiny raised outer foil rail follows the shaped card silhouette.
  const railShape=framedShape(THREE,width*.99,height*.99,.067,.028);
  const railGeo=new THREE.ExtrudeGeometry(railShape,{
    depth:.010,steps:1,curveSegments:6,
    bevelEnabled:true,bevelThickness:.004,bevelSize:.003,bevelSegments:2,
  });
  railGeo.translate(0,0,.040);
  const railMaterial=new THREE.MeshPhysicalMaterial({
    color:swatch.foil,metalness:.62,roughness:.32,
    clearcoat:.58,clearcoatRoughness:.20,
  });
  const frame=attach(new THREE.Mesh(railGeo,railMaterial),"raised-border");
  frame.receiveShadow=true;

  const frontMat=new THREE.MeshPhysicalMaterial({
    map:texture,color:0xffffff,roughness:.63,metalness:.015,
    clearcoat:.22,clearcoatRoughness:.3,
    bumpMap:texture,bumpScale:.0006,
    side:THREE.FrontSide,
  });
  const front=attach(new THREE.Mesh(
    new THREE.PlaneGeometry(width*.946,height*.946),frontMat),"printed-inlay");
  // Slightly below the foil rim, above the cardstock's raised paper face.
  front.position.z=.045;

  const rearMat=new THREE.MeshStandardMaterial({
    map:backTexture??null,color:backTexture?0xffffff:swatch.edge,
    metalness:.12,roughness:.68,
  });
  const back=attach(new THREE.Mesh(new THREE.PlaneGeometry(
    width*.923,height*.923),rearMat),"rear-medallion");
  back.rotation.y=Math.PI;back.position.z=-.050;

  if(detail){
    const corners=new THREE.InstancedMesh(
      new THREE.CylinderGeometry(.018,.020,.009,10,1),
      new THREE.MeshStandardMaterial({
        color:swatch.foil,metalness:.73,roughness:.24,
      }),4);
    const matrix=new THREE.Matrix4();
    const q=new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1,0,0),Math.PI/2);
    const coords=[
      [-width*.467,-height*.469],[width*.467,-height*.469],
      [-width*.467,height*.469],[width*.467,height*.469],
    ];
    coords.forEach(([x,y],i)=>{
      matrix.compose(new THREE.Vector3(x,y,.057),q,
        new THREE.Vector3(1,1,1));
      corners.setMatrixAt(i,matrix);
    });
    corners.instanceMatrix.needsUpdate=true;
    attach(corners,"embossed-corners");
  }

  const info=Object.freeze({
    version:CARD_MODEL_VERSION,realDepth:.088,
    baseTriangles:coreGeo.index?coreGeo.index.count/3:coreGeo.attributes.position.count/3,
    layers:CARD_MODEL_LAYERS.slice(),source:"printed-scanned-artwork",
  });
  return Object.freeze({group,mesh,frame,front,back,elements,metrics:info});
}
