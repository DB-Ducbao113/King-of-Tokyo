/** Bounded startup checks for the small, indispensable local 3D resources.
 * Large/4K card images stay lazy so startup memory does not scale with 98 cards.
 */
import {resolveVisualAssetPath} from "../../../visual-packs/selector.mjs";
export const ESSENTIAL_ASSETS=Object.freeze([
  {label:"3D renderer",path:"../../s4/ui-directions/3d/vendor/three.module.js"},
  {label:"Bàn vật lý",path:"../../s4/ui-directions/3d/physical-table.mjs"},
  {label:"Bản đồ Tokyo",path:"../../s4/ui-directions/3d/physical-assets/board/tokyo-physical-board-2048.webp"},
  {label:"Mặt xúc xắc",path:"../../../assets/dice/godzilla-2026/wood-1.webp"},
  {label:"Bản in sách",path:"../../../assets/rulebook-model/s7/page-01.webp"},
  {label:"Bản dịch",path:"./i18n/cards.vi.json"},
]);

export function createAssetPreflight({documentRef=globalThis.document,fetcher=globalThis.fetch,visualPack=null}={}){
  const host=documentRef?.getElementById("loading");
  let resolved=0,total=ESSENTIAL_ASSETS.length,failed=[];
  let hashedAssets=0;
  let settled=false;
  if(host&&!host.querySelector("#assetBootProgress")){
    const panel=documentRef.createElement("div");
    panel.id="assetBootProgress";
    panel.className="asset-boot-progress";
    panel.innerHTML=`<div class="asset-boot-row"><span id="assetBootPhase">KIỂM TRA TÀI NGUYÊN</span><strong id="assetBootPercent">0%</strong></div>
      <div class="asset-boot-track" role="progressbar" aria-label="Tiến độ nạp tài nguyên" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="assetBootBar"><span id="assetBootFill"></span></div>
      <span id="assetBootDetail" class="asset-boot-detail">Đang kiểm tra các thành phần bắt buộc</span>`;
    host.querySelector("#loadingMessage")?.after(panel);
  }
  const setStage=(message,percent,detail="")=>{
    if(settled&&percent!==100)return;
    const p=Math.round(Math.min(100,Math.max(0,percent)));
    const phase=documentRef?.getElementById("assetBootPhase");
    const label=documentRef?.getElementById("assetBootPercent");
    const bar=documentRef?.getElementById("assetBootBar");
    const fill=documentRef?.getElementById("assetBootFill");
    const info=documentRef?.getElementById("assetBootDetail");
    if(phase)phase.textContent=message;
    if(label)label.textContent=`${p}%`;
    if(bar)bar.setAttribute("aria-valuenow",String(p));
    if(fill)fill.style.width=`${p}%`;
    if(info&&detail)info.textContent=detail;
    if(host)host.dataset.loadStage=message;
  };
  // HEAD alone can report 200 and a plausible Content-Length while the
  // resource body is corrupt, HTML error content or a stale SVG. For the
  // isolated geometric pack, verify real streamed bytes AND the manifest's
  // exact original SHA before allowing the WebGL startup to proceed.
  const geometric=visualPack==="geometric-qa";
  const rootUrl=new URL("../../../",import.meta.url);
  const shaHex=async bytes=>{
    if(!globalThis.crypto?.subtle)throw new Error("WebCrypto SHA-256 unavailable");
    const digest=await globalThis.crypto.subtle.digest("SHA-256",bytes);
    return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
  };
  const limitedBody=async(response,limit)=>{
    const reader=response.body?.getReader?.();
    if(!reader)throw new Error("Resource response has no readable body");
    const parts=[];let size=0;
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>limit){await reader.cancel();throw new Error("Resource too large");}
      parts.push(value);
    }
    const bytes=new Uint8Array(size);
    let offset=0;
    for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
    if(!size)throw new Error("Resource body is empty");
    return bytes;
  };
  const geometricManifest=geometric?(async()=>{
    const url=new URL("visual-packs/geometric-qa/manifest.json",rootUrl);
    const response=await fetcher(url,{method:"GET",cache:"no-store"});
    if(!response.ok)throw new Error("Geometric asset manifest unavailable");
    const bytes=await limitedBody(response,256*1024);
    const manifest=JSON.parse(new TextDecoder().decode(bytes));
    if(manifest.schema!==2||manifest.id!=="geometric-qa"||
       manifest.rightsCleared!==false||
       !Array.isArray(manifest.generated)||manifest.generated.length!==133)
      throw new Error("Geometric pack manifest schema/inventory is invalid");
    return new Map(manifest.generated.map(entry=>[entry.path,entry]));
  })():null;
  const head=async asset=>{
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),3500);
    try{
      const original=new URL(asset.path,import.meta.url);
      const logical=original.pathname.startsWith(rootUrl.pathname)?
        original.pathname.slice(rootUrl.pathname.length):null;
      const mapped=logical?resolveVisualAssetPath(logical,visualPack):null;
      const url=mapped&&mapped!==logical?new URL(mapped,rootUrl):original;
      if(globalThis.location&&url.origin!==globalThis.location.origin)
        throw new Error("Cross-origin asset blocked");
      const response=await fetcher(url,{method:geometric?"GET":"HEAD",
        signal:controller.signal,cache:"no-store"});
      if(!response.ok)throw new Error(`HTTP ${response.status}`);
      if(geometric){
        const bytes=await limitedBody(response,8*1024*1024);
        const textStart=new TextDecoder().decode(bytes.subarray(0,256));
        if(/<html[\s>]|<!doctype\s+html/i.test(textStart))
          throw new Error("Resource served an HTML error document");
        if(url.pathname.endsWith(".svg")){
          if(!/<svg[\s>]/i.test(textStart))
            throw new Error("Geometric asset SVG body is invalid");
          const source=await geometricManifest;
          const relative=url.pathname.startsWith(rootUrl.pathname)?
            url.pathname.slice(rootUrl.pathname.length):null;
          const declared=source.get(relative);
          if(!declared||declared.bytes!==bytes.byteLength||
             declared.sha256!==await shaHex(bytes))
            throw new Error("Geometric asset SHA-256/provenance mismatch");
          hashedAssets++;
        }else if(url.pathname.endsWith(".json")){
          try{JSON.parse(new TextDecoder().decode(bytes));}
          catch{throw new Error("Required localization JSON corrupt");}
        }
        return {label:asset.label,ok:true,bytes:bytes.byteLength,bodyVerified:true};
      }
      return {label:asset.label,ok:true,bytes:Number(response.headers.get("content-length"))||0};
    }catch(error){return {label:asset.label,ok:false,error:String(error?.message||error)};}
    finally{clearTimeout(timeout);}
  };
  async function verify(){
    setStage("KIỂM TRA TÀI NGUYÊN",10,"Kiểm tra renderer, bản đồ, sách, xúc xắc và bản dịch");
    const results=await Promise.all(ESSENTIAL_ASSETS.map(async asset=>{
      const result=await head(asset);
      resolved++;
      setStage("KIỂM TRA TÀI NGUYÊN",10+Math.round(resolved/total*36),
        `${resolved}/${total} tài nguyên · ${asset.label}`);
      return result;
    }));
    failed=results.filter(item=>!item.ok);
    const diagnostic={checked:total,available:total-failed.length,
      verifiedBodies:geometric?total-failed.length:0,shaVerifiedGeometric:hashedAssets,
      totalBytes:results.reduce((sum,item)=>sum+(item.bytes||0),0),failed};
    if(typeof window!=="undefined")window.__s7AssetPreflight=diagnostic;
    if(failed.length){
      setStage("CẦN KHÔI PHỤC TÀI NGUYÊN",46,
        `${failed.length} tài nguyên không sẵn sàng: ${failed.map(item=>item.label).join(", ")}`);
      const recovery=documentRef?.getElementById("loadingRecovery");
      if(recovery){recovery.hidden=false;}
      throw new Error(`Thiếu tài nguyên bắt buộc: ${failed.map(item=>item.label).join(", ")}`);
    }
    setStage("KHỞI TẠO ENGINE",50,`${total} thành phần thiết yếu đã sẵn sàng`);
    return diagnostic;
  }
  function ready(){
    settled=true;
    setStage("SẴN SÀNG",100,"Bàn chơi 3D đã khởi tạo");
  }
  return {verify,setStage,ready,get failed(){return failed.slice();}};
}
