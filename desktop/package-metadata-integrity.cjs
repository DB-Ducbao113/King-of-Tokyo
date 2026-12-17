/** Electron bootstrap is security-critical, even though package.json is
 * deliberately excluded from the 227 web runtime-file entries. This helper
 * validates the raw bytes AND the startup contract, not only the version.
 * Local SHA-256 does not establish publisher authentication.
 */
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const SAFE_KEYS=Object.freeze([
  'name','version','private','type','main','description','author',
]);
const BOOTSTRAP=Object.freeze({
  name:'geometric-table-private-qa',
  private:true,
  type:'module',
  main:'desktop/main.cjs',
});
function packageMetadata(bytes,version,{allowSanitized=false}={}){
  let parsed;
  try{parsed=JSON.parse(bytes.toString('utf8'));}catch{
    throw new Error('Electron package metadata JSON is invalid');
  }
  const sanitized=allowSanitized&&!Object.hasOwn(parsed??{},'private');
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||
     Object.keys(parsed).length!==SAFE_KEYS.length-(sanitized?1:0)||
     Object.keys(parsed).some(key=>!SAFE_KEYS.includes(key))||
     !Object.entries(BOOTSTRAP).every(([key,value])=>
       (key==='private'&&sanitized)?true:parsed[key]===value)||
     parsed.version!==version||
     typeof parsed.description!=='string'||parsed.description.length>320||
     typeof parsed.author!=='string'||parsed.author.length>320)
    throw new Error('Electron bootstrap package.json main/type/config is unsafe');
  const normalized=Object.fromEntries(SAFE_KEYS.map(key=>[key,
    key==='private'&&sanitized?true:parsed[key]]));
  return Object.freeze({sha256:sha(bytes),
    canonicalSHA256:sha(Buffer.from(JSON.stringify(normalized))),
    metadata:normalized,sanitized});
}
function readPackageMetadata(directory,version,options){
  return packageMetadata(readFileSync(join(directory,'package.json')),version,options);
}
function verifyPackageMetadata(directory,manifest){
  const info=readPackageMetadata(directory,manifest.version,{allowSanitized:true});
  const legacy=manifest.version==='0.1.8'||manifest.version==='0.1.7'||
    manifest.version==='0.1.6'||manifest.version==='0.1.5';
  if(manifest.schema===2){
    if(!/^[a-f0-9]{64}$/.test(manifest.packageSourceSHA256??'')||
       !/^[a-f0-9]{64}$/.test(manifest.packageBundleSHA256??'')||
       (info.sanitized?manifest.packageBundleSHA256:manifest.packageSourceSHA256)!==info.sha256||
       manifest.packageCanonicalSHA256!==info.canonicalSHA256)
      throw new Error('Electron package.json SHA-256 / startup config mismatch');
  }else if(manifest.schema!==1||!legacy){
    throw new Error('Current geometric runtime requires package metadata schema2');
  }
  return info;
}
module.exports={BOOTSTRAP,SAFE_KEYS,packageMetadata,readPackageMetadata,verifyPackageMetadata};
