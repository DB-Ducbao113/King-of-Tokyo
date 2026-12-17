/**
 * Tiny open printed rulebook on the wooden table. It is a visible, physical
 * affordance for reading all eight pages directly on the same 3D table.
 * The game engine and 3D cards do not depend on this display prop.
 */
import * as THREE from "../../../../s4/ui-directions/3d/vendor/three.module.js";
import {TABLE_SURFACE} from "../../../../s4/ui-directions/3d/dice-motion.mjs";

const PAGE=1.08;
const pagePath=(number,language)=>"assets/rulebook-model/s7/"+
  (language==="vi"?"vi/":"")+"page-"+String(number).padStart(2,"0")+".webp";

export function createTableRulebook({scene,assetTexture,language="en"}){
  if(!scene?.add||typeof assetTexture!=="function")
    throw new TypeError("Table rulebook needs a scene and page textures");
  if(!["vi","en"].includes(language))throw new TypeError("Unsupported rulebook language");
  let currentLanguage=language,firstPage=1;
  const group=new THREE.Group();
  group.name="open-printed-rulebook-on-table";
  group.userData={
    type:"open-two-page-paper-rulebook",
    pages:[1,2],totalPages:8,language,
    inspectable:true,changesGameplay:false,
  };
  group.position.set(10.55,TABLE_SURFACE,.18);
  // The miniature looks like a small physical book, not an invented 3D
  // character or flat UI hotspot. Its real page textures are unchanged.
  const cover=new THREE.Mesh(
    new THREE.BoxGeometry(2.38,.052,1.31),
    new THREE.MeshStandardMaterial({
      color:0x684b34,roughness:.88,metalness:0,
    }),
  );
  cover.position.y=.028;
  cover.castShadow=true;cover.receiveShadow=true;
  group.add(cover);
  const spine=new THREE.Mesh(
    new THREE.CylinderGeometry(.045,.045,1.23,12),
    new THREE.MeshStandardMaterial({color:0x98795c,roughness:.9}),
  );
  spine.rotation.x=Math.PI/2;
  spine.position.set(0,.073,0);
  spine.castShadow=true;
  group.add(spine);
  const pages=[];
  for(let i=0;i<2;i++){
    const x=(i===0?-1:1)*.56;
    const stock=new THREE.Mesh(
      new THREE.BoxGeometry(1.10,.036,1.13),
      new THREE.MeshStandardMaterial({color:0xf1e7d4,roughness:.96}),
    );
    stock.position.set(x,.079,0);
    stock.castShadow=true;stock.receiveShadow=true;
    group.add(stock);
    const image=new THREE.Mesh(
      new THREE.PlaneGeometry(PAGE,PAGE),
      new THREE.MeshStandardMaterial({
        map:assetTexture(pagePath(i+1,currentLanguage)),
        color:0xffffff,roughness:.97,metalness:0,
        side:THREE.DoubleSide,
      }),
    );
    image.rotation.x=-Math.PI/2;
    image.position.set(x,.099,0);
    image.name="rulebook-printed-page-"+(i+1);
    image.userData.pageNumber=i+1;
    image.receiveShadow=true;
    group.add(image);
    pages.push(image);
  }
  // Printed edge label is its own geometry, visible without opening a HUD.
  const label=new THREE.Mesh(
    new THREE.BoxGeometry(1.24,.028,.16),
    new THREE.MeshStandardMaterial({
      color:0x8b6546,roughness:.91,metalness:0,
    }),
  );
  label.name="rulebook-bottom-tab";
  label.position.set(0,.048,.70);
  label.castShadow=true;group.add(label);
  scene.add(group);
  function updatePages(){
    for(let i=0;i<pages.length;i++){
      pages[i].material.map=assetTexture(pagePath(firstPage+i,currentLanguage));
      pages[i].material.needsUpdate=true;
      pages[i].userData.pageNumber=firstPage+i;
    }
    group.userData.pages=[firstPage,firstPage+1];
    group.userData.language=currentLanguage;
  }
  function showPage(number){
    if(!Number.isInteger(number)||number<1||number>8)
      throw new RangeError("Printed rulebook page must be 1–8");
    const next=number%2===1?number:number-1;
    if(next!==firstPage){firstPage=next;updatePages();}
    return pages[number-firstPage];
  }
  function setLanguage(next){
    if(next!=="vi"&&next!=="en")throw new TypeError("Unsupported rulebook language");
    if(next!==currentLanguage){currentLanguage=next;updatePages();}
  }
  return {group,pages,showPage,setLanguage,pickables:group.children.filter(child=>child.isMesh)};
}
