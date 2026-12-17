// Shared, renderer-independent S5 state queries.
export const FACES = Object.freeze(["1","2","3","energy","claw","heart"]);
export const MONSTERS = Object.freeze([
  ["mechagodzilla","Mechagodzilla"],["godzilla","Godzilla"],
  ["mothra","Mothra"],["rodan","Rodan"],["hedorah","Hedorah"],
  ["ghidorah","King Ghidorah"],
].map(([id,name])=>Object.freeze({id,name})));
export const living = p=>p.alive && p.hp>0;
export const player = (s,id)=>{
  const p=s.players.find(p=>p.id===id);
  if(!p)throw new RangeError("Unknown Monster: "+id);
  return p;
};
export const active = s=>s.players[s.activeIndex];
export const survivors = s=>s.players.filter(living);
export const otherIds = (s,id)=>survivors(s).filter(p=>p.id!==id).map(p=>p.id);
export const has = (p,id)=>p.keeps.includes(id)||p.evolution.active.includes(id);
export const eventActive = (s,id)=>s.market.includes(id);
export const count = (s,face)=>s.roll?.counts[face]??0;
export const matching = (s,n,exact=false)=>FACES.some(f=>{
  const amount=count(s,f)+(f==="claw"?(s.roll?.virtualSmashes??0):0);
  return exact?amount===n:amount>=n;
});
export const job = (kind,props={})=>({kind,...props});
export const gain = (playerId,resource,amount,source="card")=>job("gain",{playerId,resource,amount,source});
export const loss = (playerId,resource,amount)=>job("loss",{playerId,resource,amount});
export const damage = (targets,amount,actorId,source="card")=>job("damage",{targets,amount,actorId,source});
export const emit = (name,actorId,props={})=>job("emit",{name,actorId,...props});
export const option = (id,label,jobs=[])=>({id,label,jobs});
export const choice = (actorId,prompt,options)=>job("choice",{actorId,prompt,options});
export const optional = (actorId,prompt,jobs)=>choice(actorId,prompt,[
  option("use","Use",jobs),option("decline","Decline"),
]);
export const nextLivingIndex = (s,from)=>{
  for(let i=1;i<=s.players.length;i++){
    const j=(from+i)%s.players.length;
    if(living(s.players[j]))return j;
  }
  return -1;
};
export const nonnegative = (n,label)=>{
  if(!Number.isSafeInteger(n)||n<0)throw new RangeError(label+" must be a nonnegative integer");
  return n;
};
export const log = (s,kind,details={})=>{
  s.log.push({turn:s.turn,kind,...details});
  if(s.log.length>300)s.log.shift();
};
