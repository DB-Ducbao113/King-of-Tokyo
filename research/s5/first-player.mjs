/**
 * Official 2026 p5: every Monster rolls six brown dice for first player.
 * Only tied leaders reroll, until one Monster has the most Smash faces.
 * The public rollForFirst action makes ties finite and replayable with any RNG.
 */
import {FACES,job,log} from "./model.mjs";

const own = (value,key)=>Object.prototype.hasOwnProperty.call(value,key);
const record=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const MAX_HISTORY=64;

export const FIRST_PLAYER_MODES=Object.freeze(["seat_order","smash_contest"]);

function rollSix(random){
  const faces=[];
  for(let i=0;i<6;i++){
    const value=random();
    if(typeof value!=="number"||!Number.isFinite(value)||value<0||value>=1)
      throw new RangeError("First-player RNG must return a number in [0, 1)");
    faces.push(FACES[Math.floor(value*FACES.length)]);
  }
  return faces;
}

export function makeFirstPlayerHandlers(random){
  if(typeof random!=="function")throw new TypeError("First-player contest requires RNG");
  return {
    beginFirstPlayerContest(s){
      if(s.phase!=="setup"||s.firstPlayerMode!=="smash_contest"||
         s.firstPlayerContest!==null)throw new Error("First-player contest cannot begin");
      s.phase="first_player";s.window="first_player";
      s.firstPlayerContest={round:1,contenders:s.players.map(p=>p.id),
        rolls:[],history:[],winnerId:null};
      log(s,"first_player_started",{contenders:[...s.firstPlayerContest.contenders]});
    },
    firstPlayerRoll(s,j,api){
      const c=s.firstPlayerContest;
      if(s.phase!=="first_player"||!c||c.winnerId!==null)
        throw new Error("First-player contest is not open");
      const expected=c.contenders[c.rolls.length];
      if(j.playerId!==expected)throw new Error("Wrong Monster for first-player contest roll");
      // Generate the complete physical roll before touching any state.
      const faces=rollSix(random);
      const smashes=faces.filter(face=>face==="claw").length;
      const result={playerId:j.playerId,faces,smashes};
      c.rolls.push(result);
      log(s,"first_player_roll",{round:c.round,...result});
      if(c.rolls.length<c.contenders.length)return;
      const highest=Math.max(...c.rolls.map(r=>r.smashes));
      const leaders=c.rolls.filter(r=>r.smashes===highest).map(r=>r.playerId);
      c.history.push({round:c.round,rolls:c.rolls,highest,leaders});
      if(c.history.length>MAX_HISTORY)c.history.shift();
      c.rolls=[];
      c.contenders=leaders;
      if(leaders.length>1){
        log(s,"first_player_tie",{round:c.round,smashes:highest,contenders:leaders});
        c.round++;
        return;
      }
      c.winnerId=leaders[0];
      s.activeIndex=s.players.findIndex(p=>p.id===c.winnerId);
      log(s,"first_player_winner",{playerId:c.winnerId,round:c.round,smashes:highest});
      api.prepend([job("startTurn")]);
    },
  };
}

export function validateFirstPlayerState(s){
  const mode=s.firstPlayerMode??"seat_order";
  if(!FIRST_PLAYER_MODES.includes(mode)||
     (s.twoPlayerTokyoEnergy!==undefined&&typeof s.twoPlayerTokyoEnergy!=="boolean"))
    throw new Error("Invalid first-player or two-player Tokyo rule configuration");
  const c=s.firstPlayerContest??null;
  if(mode==="seat_order"){
    if(c!==null||s.phase==="first_player")throw new Error("Unexpected first-player contest");
    return true;
  }
  if(s.phase==="setup"){
    if(c!==null)throw new Error("First-player contest started before setup completed");
    return true;
  }
  if(!record(c)||!Number.isSafeInteger(c.round)||c.round<1||
     !Array.isArray(c.contenders)||!c.contenders.length||
     new Set(c.contenders).size!==c.contenders.length||
     c.contenders.some(id=>!s.players.some(p=>p.id===id))||
     !Array.isArray(c.rolls)||c.rolls.length>=c.contenders.length||
     !Array.isArray(c.history)||c.history.length>MAX_HISTORY)
    throw new Error("Invalid first-player contest state");
  const seen=new Set();
  for(const [index,result] of c.rolls.entries()){
    if(!record(result)||result.playerId!==c.contenders[index]||
       seen.has(result.playerId)||!Array.isArray(result.faces)||result.faces.length!==6||
       result.faces.some(face=>!FACES.includes(face))||
       result.smashes!==result.faces.filter(face=>face==="claw").length)
      throw new Error("Invalid first-player roll");
    seen.add(result.playerId);
  }
  let previousRound=0;
  for(const h of c.history){
    if(!record(h)||!Number.isSafeInteger(h.round)||h.round<=previousRound||
       !Array.isArray(h.rolls)||h.rolls.length<2||
       new Set(h.rolls.map(r=>r.playerId)).size!==h.rolls.length||
       h.rolls.some(r=>!record(r)||!s.players.some(p=>p.id===r.playerId)||
         !Array.isArray(r.faces)||r.faces.length!==6||
         r.faces.some(face=>!FACES.includes(face))||
         r.smashes!==r.faces.filter(face=>face==="claw").length)||
       h.highest!==Math.max(...h.rolls.map(r=>r.smashes))||
       !Array.isArray(h.leaders)||
       JSON.stringify(h.leaders)!==JSON.stringify(h.rolls
         .filter(r=>r.smashes===h.highest).map(r=>r.playerId)))
      throw new Error("Invalid first-player contest history");
    previousRound=h.round;
  }
  if(s.phase==="first_player"){
    if(c.winnerId!==null||s.pendingChoice||s.turn!==1||s.round!==1||
       c.contenders.length<2||
       (c.history.length&&c.history.at(-1).round!==c.round-1)||
       (c.history.length&&c.contenders.length!==c.history.at(-1).leaders.length))
      throw new Error("Invalid active first-player contest");
  }else if(!own(c,"winnerId")||!s.players.some(p=>p.id===c.winnerId)||
           (s.turn===1&&s.players[s.activeIndex].id!==c.winnerId)||
           c.rolls.length!==0||c.contenders.length!==1||
           c.contenders[0]!==c.winnerId||!c.history.length||
           c.history.at(-1).round!==c.round||c.history.at(-1).leaders.length!==1)
    throw new Error("Unfinished first-player contest");
  return true;
}
