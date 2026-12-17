/** Private desktop config: never write bearer tokens or Steam credentials. */
const {join}=require('node:path');
const {readFileSync,writeFileSync,renameSync,unlinkSync,openSync,fsyncSync,
  closeSync,statSync,existsSync}=require('node:fs');
const {createHash,randomBytes}=require('node:crypto');
const fileName=userData=>join(userData,'connection.json');
function validateRemote(value){
  if(typeof value!=='string'||value.length>280||/[\s\\]/.test(value))
    throw new TypeError('Địa chỉ phòng phải là HTTPS origin hợp lệ');
  let u;
  try{u=new URL(value);}catch{throw new TypeError('Địa chỉ máy chủ không hợp lệ');}
  if(u.protocol!=='https:'||u.origin!==value||u.pathname!=='/'||
     u.username||u.password||u.search||u.hash)
    throw new TypeError('Chỉ chấp nhận origin https://host không kèm đường dẫn hoặc mật khẩu');
  return u.origin;
}
function normalizeConnection(data){
  if(data?.mode==='local')return {mode:'local',remoteOrigin:null};
  if(data?.mode==='remote')return {mode:'remote',remoteOrigin:validateRemote(data.remoteOrigin)};
  throw new TypeError('Connection mode must be local or remote');
}
function loadConnection(userData,environment=process.env){
  if(Object.hasOwn(environment,'KOT_REMOTE_SERVER'))
    return {...normalizeConnection({mode:'remote',remoteOrigin:environment.KOT_REMOTE_SERVER}),managedByEnv:true};
  const file=fileName(userData);
  if(!existsSync(file))return {mode:'local',remoteOrigin:null,managedByEnv:false};
  if(statSync(file).size>4096)throw new Error('Desktop connection config is unexpectedly large');
  const data=JSON.parse(readFileSync(file,'utf8'));
  if(data.schema!==1)throw new Error('Unsupported desktop connection config schema');
  return {...normalizeConnection(data),managedByEnv:false};
}
function saveConnection(userData,data){
  const value=normalizeConnection(data),target=fileName(userData);
  const temp=target+'.tmp-'+randomBytes(6).toString('hex');
  const bytes=Buffer.from(JSON.stringify({schema:1,...value},null,2)+'\n');
  let fd;
  try{
    fd=openSync(temp,'wx',0o600);writeFileSync(fd,bytes);fsyncSync(fd);closeSync(fd);fd=undefined;
    renameSync(temp,target);
  }finally{if(fd!==undefined)closeSync(fd);try{unlinkSync(temp);}catch{}}
  return value;
}
function publicConnection(config,version){
  return {mode:config.mode,remoteOrigin:config.remoteOrigin,
    managedByEnv:!!config.managedByEnv,version,
    configurationWarning:config.configurationWarning??null,
    realm:config.mode==='local'?'local':'remote-'+
      createHash('sha256').update(config.remoteOrigin).digest('hex').slice(0,20)};
}
function loadBoundPort(userData){
  const file=join(userData,'loopback-port.json');
  if(!existsSync(file))return null;
  if(statSync(file).size>1024)throw new Error('Desktop port binding file too large');
  const value=JSON.parse(readFileSync(file,'utf8'));
  if(value.schema!==1||!Number.isSafeInteger(value.port)||
     value.port<1024||value.port>65535)throw new Error('Invalid persistent desktop port');
  return value.port;
}
function saveBoundPort(userData,port){
  if(!Number.isSafeInteger(port)||port<1024||port>65535)
    throw new Error('Cannot persist invalid loopback port');
  const current=loadBoundPort(userData);
  if(current!==null&&current!==port)
    throw new Error('Do not change the fixed localhost port: it owns browser saves and seats');
  const file=join(userData,'loopback-port.json');
  if(current===null){
    const fd=openSync(file,'wx',0o600);
    try{writeFileSync(fd,JSON.stringify({schema:1,port},null,2)+'\n');fsyncSync(fd);}
    finally{closeSync(fd);}
  }
}
module.exports={validateRemote,normalizeConnection,loadConnection,saveConnection,
  publicConnection,loadBoundPort,saveBoundPort};
