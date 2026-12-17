/** Targeted packaged-file integrity at startup. A signed updater would also
 * need code signatures and an authenticated manifest provenance chain.
 *
 * Here the self-reported SHA manifest detects accidental/bystander asset
 * corruption, NOT a malicious actor who can replace both manifest and app.
 */
const {readFileSync,lstatSync,existsSync,readdirSync}=require('node:fs');
const {resolve,sep,join}=require('node:path');
const {createHash}=require('node:crypto');
const {verifyGeometricPack}=require('./pack-content-integrity.cjs');
const {verifyPackageMetadata}=require('./package-metadata-integrity.cjs');

const CORE=[
  'index.html','landing.mjs','landing.css',
  'server/http-server.mjs','server/room-service.mjs','server/remote-room-proxy.mjs',
  'research/s7/cinematic/index.html','research/s7/cinematic/scene.mjs',
  'research/s7/cinematic/asset-preflight.mjs',
  'research/s5/engine.mjs','research/s2/card-mechanics.json',
  'research/s4/ui-directions/3d/vendor/three.module.js',
  'research/s4/ui-directions/3d/physical-assets/board/tokyo-physical-board-2048.webp',
  'assets/dice/godzilla-2026/wood-1.webp',
  'assets/rulebook-model/s7/vi/page-01.webp',
  'visual-packs/selector.mjs','visual-packs/geometric-qa/manifest.json',
];
const PRIVATE_SIDE_FILES=new Set([
  'PRIVATE_QA_MANIFEST.json','package.json','DO_NOT_DISTRIBUTE.txt',
]);
const BAD_ART=/\.(?:png|jpe?g|webp|avif|gif|pdf|glb|gltf|obj|mtl|hdr|ogg|mp3|wav|woff2?|ttf)$/i;
const fileHash=data=>createHash('sha256').update(data).digest('hex');
/** Validate the entire slim runtime, including every optional module,
 * instead of just the handful of CORE files verified in S13. A game may
 * still execute a tampered non-core source after a clean entrypoint.
 * This is accidental corruption detection, NOT signed provenance.
 */
function verifySlimFiles(dir,manifest){
  if(manifest.visualProfile!=='geometric-qa-only'||
    !Number.isSafeInteger(manifest.sourceCount)||
    !Number.isSafeInteger(manifest.sourceBytes)||
    manifest.sourceCount!==manifest.files.length||
    manifest.sourceBytes<0||manifest.sourceBytes>10*1024*1024)
    throw new Error('Slim profile and source inventory invalid');
  const files=new Set();
  let totalBytes=0;
  for(const record of manifest.files){
    const name=record.path;
    if(typeof name!=='string'||name.startsWith('/')||name.includes('\\')||
      name.split('/').some(part=>!part||part==='.'||part==='..'||part.startsWith('.'))||
      files.has(name)||name.startsWith('assets/')||name.includes('/physical-assets/')||
      name.includes('/qa/')||BAD_ART.test(name)||
      !Number.isSafeInteger(record.size)||record.size<0||
      !/^[a-f0-9]{64}$/.test(record.sha256))
      throw new Error('Untrusted or original-content path in slim package: '+name);
    files.add(name);
    const file=resolve(dir,name);
    if(!file.startsWith(dir+sep)||!existsSync(file)||lstatSync(file).isSymbolicLink()||
       !lstatSync(file).isFile())
      throw new Error('Slim runtime source missing or linked: '+name);
    const content=readFileSync(file);
    if(content.length!==record.size||fileHash(content)!==record.sha256)
      throw new Error('Slim runtime SHA-256 integrity failure: '+name);
    totalBytes+=content.length;
  }
  if(totalBytes!==manifest.sourceBytes)
    throw new Error('Slim runtime source byte total mismatch');
  function visit(folder,prefix=''){
    for(const item of readdirSync(folder,{withFileTypes:true})){
      const name=prefix?prefix+'/'+item.name:item.name;
      if(item.isSymbolicLink())throw new Error('Slim runtime symlink: '+name);
      if(item.isDirectory())visit(join(folder,item.name),name);
      else if(!item.isFile()||!files.has(name)&&!PRIVATE_SIDE_FILES.has(name))
        throw new Error('Unlisted file in slim runtime package: '+name);
    }
  }
  visit(dir);
  return {count:files.size,bytes:totalBytes};
}

function verifyPackagedRuntime(root){
  const dir=resolve(root);
  const bytes=readFileSync(resolve(dir,'PRIVATE_QA_MANIFEST.json'),'utf8');
  const manifest=JSON.parse(bytes);
  if(manifest.kind!=='private-qa-unlicensed-assets'||
     manifest.rightsCleared!==false||manifest.SteamUploadAuthorized!==false||
     !Array.isArray(manifest.files))
    throw new Error('Invalid private QA asset manifest: not safe for startup');
  const byPath=new Map(manifest.files.map(item=>[item.path,item]));
  const slim=existsSync(resolve(dir,"QA_SLIM_VISUAL_PROFILE.json"));
  const complete=slim?verifySlimFiles(dir,manifest):null;
  // package.json is intentionally outside the source-file table, but can
  // select an entirely different Electron main module. Always validate the
  // exact startup contract; schema2 also checks its raw bytes against the
  // separately declared checksum before opening the local HTTP server.
  if(slim)verifyPackageMetadata(dir,manifest);
  const slimBlocked=path=>path.startsWith("assets/")||path.includes("/physical-assets/");
  const required=slim?[
    ...CORE.filter(path=>!slimBlocked(path)),
    "QA_SLIM_VISUAL_PROFILE.json","visual-packs/geometric-qa/board.svg",
    "visual-packs/geometric-qa/cards/card-001.svg",
    "visual-packs/geometric-qa/rulebook/page-01.svg",
    "visual-packs/geometric-qa/guide.html",
    "content-packs/registry.mjs","content-packs/geometric-qa/manifest.json",
  ]:CORE;
  let checked=0,totalBytes=0;
  for(const path of required){
    const record=byPath.get(path);
    if(!record)throw new Error('Required runtime file is missing from manifest: '+path);
    const target=resolve(dir,path);
    if(!target.startsWith(dir+sep)||!existsSync(target)||!lstatSync(target).isFile())
      throw new Error('Required runtime file is missing/invalid: '+path);
    const content=readFileSync(target);
    if(content.length!==record.size||
       fileHash(content)!==record.sha256)
      throw new Error('Required runtime asset integrity failure: '+path);
    checked++;totalBytes+=content.length;
  }
  if(slim&&manifest.files.some(entry=>slimBlocked(entry.path)||
      entry.path.startsWith("assets/card-scans/")))
    throw new Error("Geometric-only packaged runtime contains forbidden original asset families");
  if(slim){
    const pack=JSON.parse(readFileSync(resolve(dir,
      "content-packs/geometric-qa/manifest.json"),"utf8"));
    if(pack.id!=="geometric-qa"||
      pack.build?.rightsCleared!==false||
      pack.build?.SteamUploadAuthorized!==false||
      pack.steam?.uploadAllowed!==false||
      pack.build?.gameSpecificMechanicsAndCardTextStillProtected!==true)
      throw new Error("Untrusted packaged content rights profile");
    if(pack.gameplayContentManifest==="game-content/private-s6/manifest.json"){
      const content=JSON.parse(readFileSync(resolve(dir,
        pack.gameplayContentManifest),"utf8"));
      if(content.profile!=="private-s6-gameplay-content"||
        content.canonicalEnglishCards!==98||
        content.presentationTranslationsVi!==98||
        content.independentGameRulesProvided!==false||
        content.rightsCleared!==false||content.SteamUploadAuthorized!==false||
        !Array.isArray(content.files))
        throw new Error("S6 protected gameplay dependency profile missing or invalid");
      for(const entry of content.files){
        const source=byPath.get(entry.path);
        if(!source||source.sha256!==entry.sha256||source.size!==entry.bytes)
          throw new Error("S6 protected gameplay source SHA-256 mismatch: "+entry.path);
      }
    }
  }
  // Follow the ACTUAL declared visual schema, never just one hardcoded app
  // version. An attacker must not bypass schema2 validation by setting the
  // package version to an unrecognized future number. Historical schema1
  // compatibility is deliberately restricted to *specific* S13/S14 private
  // archives and cannot be used for any new build.
  if(slim){
    const pack=JSON.parse(readFileSync(resolve(dir,
      "content-packs/geometric-qa/manifest.json"),"utf8"));
    const visual=JSON.parse(readFileSync(resolve(dir,
      "visual-packs/geometric-qa/manifest.json"),"utf8"));
    if(visual.schema===2){
      if(pack.visualAssetManifest!=="visual-packs/geometric-qa/manifest.json"||
         pack.visualAssetManifestSchema!==2)
        throw new Error("Schema-2 visual pack declaration missing/mismatched");
      verifyGeometricPack(dir,manifest);
    }else if(visual.schema===1){
      const legacy=new Set(["0.1.5","0.1.6"]);
      if(!legacy.has(manifest.version)||pack.visualAssetManifestSchema!==undefined||
         pack.visualAssetManifest!==undefined)
        throw new Error("Legacy schema-1 assets are not allowed in this version/profile");
    }else throw new Error("Unsupported geometric visual manifest schema");
  }
  return {checked:complete?.count??checked,totalBytes:complete?.bytes??totalBytes,
    coverage:slim?'all declared packaged runtime files':'essential runtime files only',
    visualOnly:slim,fullCommercialTrust:false,rightsCleared:false};
}
module.exports={verifyPackagedRuntime,CORE};
