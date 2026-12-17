/** Transactional, private, upgrade snapshots of independent Electron userData.
 * No room keys/seat tokens/saved game content go into the app bundle.
 * A backup only occurs on a genuine version transition or first observation
 * of older unversioned data, while the application is NOT serving requests.
 */
const {join,relative,resolve,sep,dirname}=require('node:path');
const {readdirSync,existsSync,lstatSync,readFileSync,mkdirSync,copyFileSync,
  writeFileSync,openSync,closeSync,fsyncSync,renameSync,rmSync}=require('node:fs');
const {randomBytes,createHash,createHmac,timingSafeEqual}=require('node:crypto');
const CURRENT_SCHEMA=1;
const FILES=['connection.json','loopback-port.json'];
const DIRECTORIES=['room-snapshots','Local Storage/leveldb'];
const ROOM=/^[A-HJ-NP-Z2-9]{8}\.json$/;
const MAX_BACKUP_BYTES=512*1024*1024;
const VERSION_FILE='desktop-data-version.json';

function version(value){
  if(typeof value!=='string'||!/^[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?$/.test(value))
    throw new Error('Invalid desktop application version');
  return value;
}
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const normalized=(path)=>path.split(sep).join('/');
function selectedFiles(userData){
  const selected=[];
  for(const f of FILES){
    if(existsSync(join(userData,f)))selected.push(f);
  }
  function enumerate(root,rel){
    if(!existsSync(root))return;
    if(lstatSync(root).isSymbolicLink())throw new Error('Symlink in private data cannot be backed up');
    if(!lstatSync(root).isDirectory())throw new Error('Expected user data directory: '+rel);
    for(const entry of readdirSync(root,{withFileTypes:true})){
      const name=normalized(join(rel,entry.name)),full=join(root,entry.name);
      if(entry.isSymbolicLink())throw new Error('Symlink in private user data: '+name);
      if(entry.isDirectory())enumerate(full,name);
      else if(entry.isFile()&&entry.name!=='.standalone-server.lock'&&
        !entry.name.includes('.tmp-'))selected.push(name);
    }
  }
  for(const dir of DIRECTORIES)enumerate(join(userData,dir),dir);
  return selected.sort();
}
function atomicPrivateJson(path,data){
  const tmp=path+'.new-'+randomBytes(6).toString('hex');
  let fd;
  try{
    fd=openSync(tmp,'wx',0o600);
    writeFileSync(fd,JSON.stringify(data,null,2)+'\n');
    fsyncSync(fd);closeSync(fd);fd=undefined;
    renameSync(tmp,path);
  }finally{if(fd!==undefined)closeSync(fd);try{rmSync(tmp,{force:true});}catch{}}
}
function verifyRoomHmac(dataFolder,files){
  const keyPath=join(dataFolder,'room-snapshots/.room-integrity-key');
  const hasRooms=files.some(f=>f.startsWith('room-snapshots/')&&ROOM.test(f.split('/').at(-1)));
  if(!hasRooms)return;
  if(!existsSync(keyPath))throw new Error('Room snapshots have no matching HMAC key: refusing backup');
  const key=readFileSync(keyPath);
  if(key.length!==32)throw new Error('Invalid signed room HMAC key');
  for(const name of files.filter(f=>f.startsWith('room-snapshots/')&&ROOM.test(f.split('/').at(-1)))){
    const doc=JSON.parse(readFileSync(join(dataFolder,name),'utf8'));
    if(doc.schema!==2||doc.code!==name.split('/').at(-1).slice(0,8)||
       typeof doc.integrity!=='string'||!/^[a-f0-9]{64}$/.test(doc.integrity))
      throw new Error('Unsigned or corrupted room cannot be certified for recovery: '+name);
    const {integrity,...payload}=doc;
    if(!timingSafeEqual(Buffer.from(integrity,'hex'),
      createHmac('sha256',key).update(JSON.stringify(payload)).digest()))
      throw new Error('Room signature mismatch during desktop upgrade: '+name);
  }
}
function verifyBackup(directory){
  if(lstatSync(directory).isSymbolicLink()||lstatSync(join(directory,'data')).isSymbolicLink())
    throw new Error('Symlink in desktop backup root');
  const manifest=JSON.parse(readFileSync(join(directory,'manifest.json'),'utf8'));
  if(manifest.kind!=='private-electron-upgrade-backup'||manifest.schema!==1||
     !Array.isArray(manifest.files))throw new Error('Unsupported desktop backup manifest');
  const files=[],seen=new Set();
  for(const entry of manifest.files){
    const name=entry.path;
    if(typeof name!=='string'||name.startsWith('/')||name.includes('\\')||
       name.split('/').some(p=>!p||p==='.'||p==='..')||
       !(FILES.includes(name)||DIRECTORIES.some(dir=>name.startsWith(dir+'/')))||
       seen.has(name))throw new Error('Unsafe or repeated backup path');
    seen.add(name);
    const file=resolve(directory,'data',name);
    let parent=dirname(file);
    const dataRoot=resolve(directory,'data');
    while(parent!==dataRoot){
      if(lstatSync(parent).isSymbolicLink())throw new Error('Symlink in backup directory tree');
      parent=dirname(parent);
    }
    if(!file.startsWith(resolve(directory,'data')+sep)||!lstatSync(file).isFile()||
       lstatSync(file).isSymbolicLink())throw new Error('Backup file missing: '+name);
    const bytes=readFileSync(file);
    if(bytes.length!==entry.bytes||digest(bytes)!==entry.sha256)
      throw new Error('Tampered desktop backup: '+name);
    files.push(name);
  }
  verifyRoomHmac(join(directory,'data'),files);
  return manifest;
}
function snapshotUpgrade(userData,nextVersion){
  version(nextVersion);
  mkdirSync(userData,{recursive:true,mode:0o700});
  const metadata=join(userData,VERSION_FILE);
  let oldVersion=null;
  if(existsSync(metadata)){
    const value=JSON.parse(readFileSync(metadata,'utf8'));
    if(value.schema!==CURRENT_SCHEMA)throw new Error('Unsupported desktop userData schema; refusing migration');
    oldVersion=version(value.version);
  }
  if(oldVersion===nextVersion)return {upgraded:false,version:nextVersion};
  const files=selectedFiles(userData);
  const oldData=files.length>0;
  let backup=null;
  if(oldData){
    verifyRoomHmac(userData,files);
    const root=join(userData,'private-upgrade-backups');
    mkdirSync(root,{recursive:true,mode:0o700});
    const id='from-'+(oldVersion??'legacy')+'-to-'+nextVersion+'-'+Date.now()+'-'+
      randomBytes(4).toString('hex');
    const tmp=join(root,'.staging-'+randomBytes(6).toString('hex'));
    const destination=join(root,id);
    let completed=false;
    let total=0;
    try{
      mkdirSync(tmp,{mode:0o700});
      const entries=[];
      for(const name of files){
        const src=join(userData,name),dst=join(tmp,'data',name);
        if(!lstatSync(src).isFile()||lstatSync(src).isSymbolicLink())
          throw new Error('Unsafe source file in desktop backup');
        const bytes=readFileSync(src);
        total+=bytes.length;
        if(total>MAX_BACKUP_BYTES)throw new Error('Desktop data exceeds private upgrade backup cap');
        mkdirSync(dirname(dst),{recursive:true,mode:0o700});
        // 0600 on all backed-up files, including Chromium LevelDB data.
        const fd=openSync(dst,'wx',0o600);
        try{writeFileSync(fd,bytes);fsyncSync(fd);}finally{closeSync(fd);}
        entries.push({path:name,bytes:bytes.length,sha256:digest(bytes)});
      }
      atomicPrivateJson(join(tmp,'manifest.json'),{
        schema:1,kind:'private-electron-upgrade-backup',
        previousVersion:oldVersion??'unversioned',nextVersion,
        createdAt:new Date().toISOString(),files:entries,
        rightsCleared:false,containsPrivateUserData:true});
      verifyBackup(tmp);
      renameSync(tmp,destination);
      completed=true;backup=destination;
    }finally{if(!completed)rmSync(tmp,{recursive:true,force:true});}
  }
  atomicPrivateJson(metadata,{schema:CURRENT_SCHEMA,version:nextVersion,
    lastUpgradedAt:new Date().toISOString(),backup:backup?relative(userData,backup):null});
  return {upgraded:true,version:nextVersion,previousVersion:oldVersion,backup,
    files:files.length};
}
function restoreUpgradeBackup(backup,destination){
  const source=resolve(backup),target=resolve(destination);
  if(existsSync(target)||target===source||target.startsWith(source+sep)||
     source.startsWith(target+sep))throw new Error('Recovery destination must be a NEW separate directory');
  const manifest=verifyBackup(source);
  // Verify first, then write into private temp and atomically commit.
  const staging=target+'.restore-'+randomBytes(6).toString('hex');
  try{
    mkdirSync(staging,{recursive:true,mode:0o700});
    for(const item of manifest.files){
      const file=join(staging,item.path);
      mkdirSync(dirname(file),{recursive:true,mode:0o700});
      const bytes=readFileSync(join(source,'data',item.path));
      const fd=openSync(file,'wx',0o600);
      try{writeFileSync(fd,bytes);fsyncSync(fd);}finally{closeSync(fd);}
    }
    verifyRoomHmac(staging,manifest.files.map(f=>f.path));
    atomicPrivateJson(join(staging,VERSION_FILE),{schema:1,
      version:version(manifest.previousVersion==='unversioned'?
        manifest.nextVersion:manifest.previousVersion),
      recoverySource:'verified-private-upgrade-backup'});
    if(existsSync(target))throw new Error('Destination appeared while restoring');
    renameSync(staging,target);
    return {restored:manifest.files.length,target};
  }finally{rmSync(staging,{recursive:true,force:true});}
}
module.exports={snapshotUpgrade,verifyBackup,restoreUpgradeBackup,VERSION_FILE};
