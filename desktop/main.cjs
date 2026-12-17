/** Local desktop shell for PRIVATE QA only.
 * Third-party King of Tokyo / Godzilla printed assets are unlicensed for
 * public distribution. This launcher never publishes a Steam depot.
 */
const {app,BrowserWindow,session,dialog,ipcMain}=require('electron');
const {join}=require('node:path');
const {mkdirSync,appendFileSync,statSync,renameSync,existsSync}=require('node:fs');
const {isAbsolute}=require('node:path');
const {loadConnection,saveConnection,normalizeConnection,publicConnection,
  loadBoundPort,saveBoundPort}=require('./connection-config.cjs');
const {verifyPackagedRuntime}=require('./runtime-integrity.cjs');
const {snapshotUpgrade}=require('./user-data-upgrade.cjs');

const slimVisualOnly=existsSync(join(__dirname,'..','QA_SLIM_VISUAL_PROFILE.json'));
// Do NOT reuse the source-IP QA profile; separate Local Storage, S6 room
// HMAC key, seat token and persistent localhost port per product variant.
app.setName(slimVisualOnly?'Geometric Table — Private QA':'Kaiju Tokyo — Private QA');
// Native QA tests use disposable userData, never mutate the player's real
// Application Support files. This hook is gated to explicitly private QA.
if(process.env.KOT_PRIVATE_IP_REVIEW==='1'&&
   isAbsolute(process.env.KOT_QA_USER_DATA_DIR??''))
  app.setPath('userData',process.env.KOT_QA_USER_DATA_DIR);
if(!app.requestSingleInstanceLock())app.quit();

let mainWindow=null;
let localServer=null;
let logFile=null;
let allowedOrigin=null;
let activeConnection=null;
let releaseRoomLock=null;
let userDataDirectory=null;
let shutdownStarted=false;

function log(level,message){
  const text=String(message??'').replace(/Bearer\s+[a-f0-9]{64}/gi,'Bearer [REDACTED]')
    .replace(/kot-godzilla:online:seat:[A-Z0-9]+/g,'room-seat:[REDACTED]')
    .slice(0,2000);
  const line=`${new Date().toISOString()} [${level}] ${text}\n`;
  try{
    if(logFile&&existsSync(logFile)&&statSync(logFile).size>2*1024*1024)
      renameSync(logFile,logFile+'.1');
    if(logFile)appendFileSync(logFile,line,{mode:0o600});
  }catch{/* Never crash game because logging failed. */}
  if(level==='error')process.stderr.write(line);
}
function keepWithinGame(url){
  try{
    const u=new URL(url);
    return allowedOrigin!==null&&u.origin===allowedOrigin&&
      ['http:','https:'].includes(u.protocol);
  }catch{return false;}
}

async function boot(){
  const userData=app.getPath('userData');
  userDataDirectory=userData;
  mkdirSync(userData,{recursive:true,mode:0o700});
  const logDirectory=join(userData,'logs');
  mkdirSync(logDirectory,{recursive:true,mode:0o700});
  logFile=join(logDirectory,'desktop.log');
  log('info','Desktop private QA starting');
  if(app.isPackaged){
    const audit=verifyPackagedRuntime(join(__dirname,'..'));
    log('info',`Verified ${audit.checked} essential packaged assets before serving`);
  }
  // All user data is backed up BEFORE the new application writes anything to
  // Electron's localStorage profile or S6 snapshot directory on a version
  // change. Corrupt HMAC/manifest is fail-closed, never silently overwritten.
  const upgrade=snapshotUpgrade(userData,app.getVersion());
  if(upgrade.backup)log('info','Verified userData upgrade backup prepared');
  try{activeConnection=loadConnection(userData);}
  catch(error){
    log('error','Invalid connection settings: '+error.message);
    // A corrupted config never silently redirects to a different server.
    activeConnection={mode:'local',remoteOrigin:null,managedByEnv:false,
      configurationWarning:'Cấu hình phòng bị lỗi; đã dùng server cục bộ. File gốc chưa bị sửa.'};
  }
  // Always use the packaged local origin for JS, textures and localStorage.
  // Remote S6 API only is forwarded through the strict HTTPS room bridge.
  const module=await import('../server/http-server.mjs');
  const lockModule=await import('../server/process-lock.mjs');
  const roomDirectory=join(userData,'room-snapshots');
  const fixedPort=loadBoundPort(userData);
  releaseRoomLock=lockModule.lockRoomDirectory(roomDirectory);
  try{
    localServer=module.createGameServer({
      directory:roomDirectory,host:'127.0.0.1',port:fixedPort??0,
      remoteRoomsOrigin:activeConnection.remoteOrigin,
    });
    const address=await localServer.start();
    // Origin stability is mandatory: localStorage hotseat saves and private
    // online seat tokens are keyed by (host,port). Port 0 on EVERY boot was
    // silently losing access to prior saves despite userData persistence.
    saveBoundPort(userData,address.port);
    allowedOrigin=`http://127.0.0.1:${address.port}`;
  }catch(error){
    if(localServer){try{await localServer.close();}catch{}localServer=null;}
    releaseRoomLock?.();releaseRoomLock=null;
    if(error.code==='EADDRINUSE')throw new Error(
      'Cổng desktop đã lưu đang được sử dụng. Đóng tiến trình chiếm cổng rồi khởi động lại; không xóa loopback-port.json vì sẽ mất origin bản lưu.');
    throw error;
  }
  const startUrl=allowedOrigin+(slimVisualOnly?'/?visualPack=geometric-qa':'/');
  log('info',activeConnection.mode==='remote'?
    'Packaged app is local; multiplayer API uses configured HTTPS service':
    'Embedded local S6 room service started');
  // One permission origin, no Node access and no untrusted navigation.
  session.defaultSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
  session.defaultSession.setPermissionCheckHandler(()=>false);
  mainWindow=new BrowserWindow({
    width:1360,height:880,minWidth:840,minHeight:640,show:false,
    backgroundColor:'#211914',title:slimVisualOnly?
      'Geometric Table · Private QA':'Kaiju Tokyo · Private QA',
    autoHideMenuBar:true,
    webPreferences:{
      nodeIntegration:false,contextIsolation:true,sandbox:true,
      preload:join(__dirname,'preload.cjs'),
      webSecurity:true,allowRunningInsecureContent:false,
      devTools:!app.isPackaged,
    },
  });
  mainWindow.removeMenu();
  mainWindow.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  mainWindow.webContents.on('will-navigate',(event,url)=>{
    if(!keepWithinGame(url)){event.preventDefault();log('error','Blocked navigation outside permitted game origin');}
  });
  mainWindow.webContents.on('will-redirect',(event,url)=>{
    if(!keepWithinGame(url)){event.preventDefault();log('error','Blocked redirect outside permitted game origin');}
  });
  mainWindow.webContents.on('render-process-gone',(_event,details)=>{
    log('error',`Renderer terminated: ${details.reason}`);
    dialog.showMessageBox(mainWindow,{type:'error',title:'Bàn chơi bị gián đoạn',
      message:'Trình dựng 3D đã dừng. Ván đã lưu vẫn còn trong dữ liệu ứng dụng.',
      buttons:['Đóng','Tải lại'],defaultId:1}).then(({response})=>{
      if(response===1&&!mainWindow.isDestroyed())mainWindow.reload();
    }).catch(()=>{});
  });
  mainWindow.webContents.on('did-fail-load',(_event,code,description,url,isMainFrame)=>{
    if(isMainFrame){
      log('error',`Main page load error ${code}: ${description}`);
      if(mainWindow&&!mainWindow.isDestroyed())
        dialog.showMessageBox(mainWindow,{type:'warning',
          message:'Không tải được giao diện cục bộ',
          detail:'Tài nguyên được giữ trong ứng dụng. Kiểm tra nhật ký và thử lại.',
          buttons:['Thoát','Thử lại'],defaultId:1}).then(({response})=>{
          if(response===1&&!mainWindow?.isDestroyed())mainWindow.loadURL(startUrl).catch(
            error=>log('error',error.message));
          else if(response===0)app.quit();
        }).catch(()=>{});
    }
  });
  mainWindow.once('ready-to-show',()=>mainWindow?.show());
  mainWindow.on('closed',()=>{mainWindow=null;});
  await mainWindow.loadURL(startUrl);
  log('info','Desktop game shell loaded');
}

app.on('second-instance',()=>{
  if(mainWindow){if(mainWindow.isMinimized())mainWindow.restore();mainWindow.focus();}
});
function mainPageSender(event){
  if(!mainWindow||event.sender!==mainWindow.webContents)return false;
  try{
    const url=new URL(event.sender.getURL());
    return url.origin===allowedOrigin&&
      (url.pathname==='/'||url.pathname==='/index.html');
  }catch{return false;}
}
ipcMain.handle('desktop:connection:get',event=>{
  if(!mainPageSender(event))throw new Error('Settings are available only on the local desktop landing');
  return publicConnection(activeConnection,app.getVersion());
});
ipcMain.handle('desktop:connection:set',async(event,input)=>{
  if(!mainPageSender(event))throw new Error('Connection settings require the desktop landing');
  if(activeConnection.managedByEnv)throw new Error('KOT_REMOTE_SERVER overrides user settings');
  const next=normalizeConnection(input);
  // Persist before switching; a write failure must never change server mode.
  saveConnection(userDataDirectory,next);
  localServer.setRemoteRoomsOrigin(next.remoteOrigin);
  activeConnection={...next,managedByEnv:false};
  log('info',next.mode==='remote'?'Remote S6 API origin selected':'Local S6 API selected');
  return publicConnection(activeConnection,app.getVersion());
});
app.whenReady().then(boot).catch(error=>{
  log('error',error?.message??error);
  dialog.showErrorBox('Không thể khởi động game',String(error?.message??error));
  app.quit();
});
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',event=>{
  if(shutdownStarted)return;
  if(!localServer){releaseRoomLock?.();return;}
  event.preventDefault();
  shutdownStarted=true;
  // Wait for in-flight HTTP/SSE sockets to close and data to flush before
  // allowing Electron to exit. Local persistent userData is never deleted.
  Promise.race([localServer.close(),new Promise((_,reject)=>
    setTimeout(()=>reject(new Error('Shutdown deadline exceeded')),5000))])
    .catch(error=>log('error','Backend shutdown: '+error.message))
    .finally(()=>{localServer=null;releaseRoomLock?.();releaseRoomLock=null;app.quit();});
});
process.on('unhandledRejection',error=>log('error',error?.stack??error));
process.on('uncaughtException',error=>log('error',error?.stack??error));
