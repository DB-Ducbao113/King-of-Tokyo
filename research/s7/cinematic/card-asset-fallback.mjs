/** Image fallback path selection. Never fabricate a replacement card face. */
export function originalCardPrint(path){
  if(typeof path!=="string"||!path.startsWith("assets/card-scans/"))return null;
  const filename=path.match(/\/([a-z0-9-]+)\.(?:webp|png)$/i)?.[1];
  if(!filename)return null;
  const original=`assets/card-scans/atlas-cards/native/${filename}.png`;
  return path===original?null:original;
}

/** Final accessible placeholder if the original scan is missing too. */
export function missingCardCanvas(id,documentRef=globalThis.document){
  const canvas=documentRef.createElement("canvas");
  canvas.width=512;canvas.height=720;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="#d9c8ab";ctx.fillRect(0,0,512,720);
  ctx.strokeStyle="#694d38";ctx.lineWidth=15;ctx.strokeRect(16,16,480,688);
  ctx.textAlign="center";ctx.fillStyle="#32251e";
  ctx.font="bold 30px system-ui";ctx.fillText("KING OF TOKYO",256,100);
  ctx.font="26px system-ui";ctx.fillText("HÌNH IN KHÔNG KHẢ DỤNG",256,324);
  ctx.font="18px system-ui";
  const safe=String(id??"card").slice(0,38);
  ctx.fillText(safe,256,375);
  ctx.font="18px system-ui";ctx.fillText("Đọc hiệu ứng trong bộ thẻ",256,610);
  return canvas;
}
