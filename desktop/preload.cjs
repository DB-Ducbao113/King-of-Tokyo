/* No Node primitives, secrets or arbitrary IPC exposed to the web page. */
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('kaijuDesktop',Object.freeze({
  getConnection:()=>ipcRenderer.invoke('desktop:connection:get'),
  setConnection:config=>ipcRenderer.invoke('desktop:connection:set',config),
}));
