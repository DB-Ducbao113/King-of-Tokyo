/**
 * S15 visual pack completeness and provenance validation. Entirely read-only:
 * it checks the true staged files against their procedural SVG catalog and
 * against the umbrella private QA source SHA manifest before starting HTTP.
 * No grant of authorship, external signature or game content rights.
 */
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
const hash=data=>createHash('sha256').update(data).digest('hex');
const ROOT='visual-packs/geometric-qa/';

function verifyGeometricPack(root,sourceManifest){
  const byPath=new Map(sourceManifest.files.map(entry=>[entry.path,entry]));
  const visualManifestName=ROOT+'manifest.json';
  const entry=byPath.get(visualManifestName);
  if(!entry)throw new Error('Geometric visual source manifest missing');
  const bytes=readFileSync(join(root,visualManifestName));
  if(entry.size!==bytes.length||entry.sha256!==hash(bytes))
    throw new Error('Geometric visual manifest SHA-256 failure');
  const catalog=JSON.parse(bytes.toString('utf8'));
  if(catalog.schema!==2||catalog.id!=='geometric-qa'||
     catalog.assetNamespace!=='neutral-seat-01-to-06'||
     catalog.rightsCleared!==false||
     catalog.commercialDistributionAuthorized!==false||
     !Array.isArray(catalog.generated)||catalog.generated.length!==133||
     !Array.isArray(catalog.companionPages)||catalog.companionPages.length!==2)
    throw new Error('Unverified/incomplete S15 geometric artwork catalog');

  const expected=new Set([
    ROOT+'board.svg',ROOT+'cover.svg',ROOT+'seal.svg',
    ...Array.from({length:6},(_,i)=>ROOT+'monster-boards/seat-'+
      String(i+1).padStart(2,'0')+'.svg'),
    ...Array.from({length:6},(_,i)=>ROOT+'standees/seat-'+
      String(i+1).padStart(2,'0')+'.svg'),
    ...Array.from({length:98},(_,i)=>ROOT+'cards/card-'+
      String(i+1).padStart(3,'0')+'.svg'),
    ...Array.from({length:8},(_,i)=>ROOT+'rulebook/page-'+
      String(i+1).padStart(2,'0')+'.svg'),
    ...['wood','black'].flatMap(material=>
      ['1','2','3','energy','claw','heart'].map(face=>
        ROOT+'dice/'+material+'-'+face+'.svg')),
  ]);
  if(expected.size!==133)throw new Error('Internal geometric slot inventory mismatch');
  const listed=new Set();
  const policy=/(?:<\s*(?:image|script|foreignObject|iframe|use)\b|(?:xlink:)?href\s*=|\b(?:url|@import)\s*\(|\bdata:\s*image|<\s*style\b)/i;
  for(const asset of catalog.generated){
    if(typeof asset.path!=='string'||!expected.has(asset.path)||listed.has(asset.path)||
      !Number.isSafeInteger(asset.bytes)||asset.bytes<100||
      !/^[a-f0-9]{64}$/.test(asset.sha256))
      throw new Error('Unapproved generated geometric asset path: '+asset.path);
    listed.add(asset.path);
    const expectedSource=byPath.get(asset.path);
    if(!expectedSource||expectedSource.size!==asset.bytes||
       expectedSource.sha256!==asset.sha256)
      throw new Error('Visual provenance and source manifest diverged: '+asset.path);
    const svg=readFileSync(join(root,asset.path));
    if(svg.length!==asset.bytes||hash(svg)!==asset.sha256||
       !svg.toString('utf8').startsWith('<svg ')||policy.test(svg.toString('utf8')))
      throw new Error('Geometric SVG integrity/embedded resource violation: '+asset.path);
  }
  if(expected.size!==listed.size)
    throw new Error('Geometric pack has missing visual slots');
  // Two copies of guide.html must never be accepted as a "two-file"
  // companion inventory. guide.html loads guide.css at runtime, so both
  // physical files and both independent manifest entries are mandatory.
  const expectedCompanions=new Set([ROOT+'guide.html',ROOT+'guide.css']);
  const actualCompanions=new Set();
  for(const companion of catalog.companionPages){
    if(!expectedCompanions.has(companion.path)||
      actualCompanions.has(companion.path)||
      !Number.isSafeInteger(companion.bytes)||companion.bytes<=0||
      !/^[a-f0-9]{64}$/.test(companion.sha256))
      throw new Error('Incomplete or duplicated geometric guide companion set');
    actualCompanions.add(companion.path);
    const source=byPath.get(companion.path);
    if(!source||source.sha256!==companion.sha256||
      source.size!==companion.bytes||
      hash(readFileSync(join(root,companion.path)))!==companion.sha256)
      throw new Error('Geometric QA guide provenance mismatch');
  }
  if(actualCompanions.size!==expectedCompanions.size||
     [...expectedCompanions].some(path=>!actualCompanions.has(path)))
    throw new Error('Incomplete or duplicated geometric guide companion set');
  for(const item of sourceManifest.files){
    if(item.path.startsWith(ROOT)&&item.path.endsWith('.svg')&&
       !listed.has(item.path))
      throw new Error('Unlisted SVG slipped into private geometric pack: '+item.path);
  }
  return Object.freeze({verifiedSVG:133,neutralAvatarSlots:6,cardSlots:98,
    nonAuthoritativeGuidePages:8,externalArtwork:false,rightsCleared:false});
}
module.exports={verifyGeometricPack};
