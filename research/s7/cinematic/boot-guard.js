/* Classic blocking script: available even if the WebGL ES-module graph fails.
 * Runs before scene.mjs to preserve import/load diagnostics. */
window.__s7BootDiagnostics={startedAt:Date.now(),errors:[]};
window.addEventListener("error",event=>{
  window.__s7BootDiagnostics.errors.push({
    type:"error",message:String(event.message||"Resource import failed"),
    file:String(event.filename||event.target?.src||""),
  });
},true);
window.addEventListener("unhandledrejection",event=>{
  window.__s7BootDiagnostics.errors.push({
    type:"unhandledrejection",
    message:String(event.reason?.stack||event.reason||""),
  });
});
// Deliberately scheduled before DOMContentLoaded. A stalled ES-module fetch
// can delay DOMContentLoaded itself, so registering the timeout there would
// recreate the infinite splash that this independent guard prevents.
window.setTimeout(()=>{
  const splash=document.querySelector("#loading");
  if(!splash||document.body.dataset.webglReady==="true")return;
  const message=document.querySelector("#loadingMessage");
  const recovery=document.querySelector("#loadingRecovery");
  if(message)message.textContent="CHƯA KHỞI TẠO ĐƯỢC BÀN 3D";
  if(recovery)recovery.hidden=false;
},15000);
