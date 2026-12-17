/**
 * Original procedural game cues. No user audio is started before an explicit
 * gesture. One shared AudioContext, no music/third-party samples.
 */
const PRESETS=Object.freeze({
  roll:{notes:[188,146,116],duration:.22,shape:"triangle",volume:.36},
  hold:{notes:[460],duration:.09,shape:"sine",volume:.19},
  resolve:{notes:[390,570],duration:.20,shape:"triangle",volume:.26},
  damage:{notes:[122,74],duration:.23,shape:"sawtooth",volume:.40},
  blocked:{notes:[510,810],duration:.23,shape:"triangle",volume:.26},
  heal:{notes:[360,520],duration:.33,shape:"sine",volume:.30},
  vp:{notes:[535,715,940],duration:.42,shape:"triangle",volume:.30},
  energy:{notes:[320,460],duration:.19,shape:"sine",volume:.24},
  token:{notes:[200,320],duration:.15,shape:"triangle",volume:.25},
  tokyo:{notes:[164,246,330],duration:.40,shape:"triangle",volume:.30},
  card:{notes:[230,310],duration:.22,shape:"triangle",volume:.23},
  evolution:{notes:[250,375,550],duration:.48,shape:"sine",volume:.30},
  elimination:{notes:[220,145,85],duration:.64,shape:"sawtooth",volume:.32},
  victory:{notes:[260,390,520,780],duration:.85,shape:"triangle",volume:.40},
  turn:{notes:[330],duration:.12,shape:"triangle",volume:.18},
});
const ACTION_CUES=Object.freeze({roll:"roll",hold:"hold",resolveRoll:"resolve"});
const toRange=(value,min,max,fallback)=>
  Number.isFinite(value)?Math.max(min,Math.min(max,value)):fallback;
const cueFor=event=>{
  if(!event||typeof event!=="object")return null;
  switch(event.kind){
    case "hit":return "damage";
    case "defense":return "blocked";
    case "heal":return "heal";
    case "vp":return "vp";
    case "energy":return "energy";
    case "token":return "token";
    case "tokyo":return "tokyo";
    case "card":return "card";
    case "evolution":return "evolution";
    case "elimination":return "elimination";
    case "victory":return "victory";
    case "turn":return "turn";
    default:return null;
  }
};
const findCtor=()=>typeof window!=="undefined"?
  (window.AudioContext??window.webkitAudioContext??null):null;

export function createAudioDirector({AudioContextCtor=null,enabled=false,volume=.55}={}){
  let context=null,unlocked=false,muted=!enabled;
  let master=toRange(volume,0,1,.55),disposed=false,played=0,dropped=0;
  const active=new Set();
  const stopAll=()=>{
    for(const item of active){
      try{item.oscillator.onended=null;item.oscillator.stop();}catch{}
      try{item.oscillator.disconnect();item.gain.disconnect();}catch{}
    }
    active.clear();
  };
  const sound=(cue,offset=0)=>{
    if(disposed||muted||!unlocked||!context||context.state!=="running")return false;
    const settings=PRESETS[cue];
    if(!settings)return false;
    if(active.size>=16){dropped++;return false;}
    const now=context.currentTime+toRange(offset,0,1,0);
    const duration=settings.duration;
    try{
      settings.notes.forEach((frequency,i)=>{
        if(active.size>=16)return;
        const oscillator=context.createOscillator();
        const gain=context.createGain();
        oscillator.type=settings.shape;
        oscillator.frequency.setValueAtTime(frequency,now);
        const start=now+i*duration/(settings.notes.length*2.8);
        const stop=start+duration/Math.max(1,settings.notes.length*.85);
        gain.gain.setValueAtTime(0,start);
        gain.gain.linearRampToValueAtTime(
          settings.volume*master/Math.sqrt(settings.notes.length),start+.014);
        gain.gain.exponentialRampToValueAtTime(.0001,stop);
        oscillator.connect(gain);
        gain.connect(context.destination);
        const record={oscillator,gain};
        active.add(record);
        oscillator.onended=()=>{
          active.delete(record);
          oscillator.disconnect();
          gain.disconnect();
        };
        oscillator.start(start);
        oscillator.stop(stop+.01);
      });
      played++;
      return true;
    }catch{
      dropped++;
      return false;
    }
  };
  return Object.freeze({
    async unlockFromGesture(){
      if(disposed)return false;
      if(!context){
        const Ctor=AudioContextCtor??findCtor();
        if(!Ctor)return false;
        try{context=new Ctor();}catch{return false;}
      }
      try{
        if(context.state==="suspended")await context.resume();
        unlocked=context.state==="running";
        return unlocked;
      }catch{return false;}
    },
    setMuted(value){
      muted=Boolean(value);
      if(muted)stopAll();
    },
    setVolume(value){master=toRange(value,0,1,master);},
    play:cue=>sound(String(cue??"")),
    handleAction(action){
      const cue=action&&typeof action==="object"?ACTION_CUES[action.type]:null;
      return cue?sound(cue):false;
    },
    handle(events){
      const batch=Array.isArray(events)?events:[events];
      // Preserve causal beats in a committed packet: lethal impact must
      // remain audible before knockout and victory. Cap to three distinct
      // cues, suppress routine turn chimes when more important events exist.
      const unique=[...new Set(batch.map(cueFor).filter(Boolean))];
      if(!unique.length)return false;
      const cues=unique.length>1?unique.filter(cue=>cue!=="turn"):unique;
      const win=cues.includes("victory");
      let selected=cues.slice(0,3);
      if(win){
        // The finish cue is always the last beat, even if earlier effects
        // produced several resource receipts.
        selected=cues.filter(cue=>cue!=="victory").slice(0,2);
        selected.push("victory");
      }
      let scheduled=false;
      selected.forEach((cue,index)=>{
        if(sound(cue,index*.24))scheduled=true;
      });
      return scheduled;
    },
    reset:stopAll,
    async dispose(){
      if(disposed)return;
      disposed=true;
      stopAll();
      try{await context?.close();}catch{}
      context=null;unlocked=false;
    },
    getDiagnostics:()=>Object.freeze({
      unlocked,muted,volume:master,contextCount:context?1:0,
      activeNodes:active.size,played,dropped,disposed,
    }),
  });
}
