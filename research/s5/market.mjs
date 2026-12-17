import {getCard} from "./registry.mjs";
import {RULES,requirePlayable} from "./rules.mjs";
import {active,player,living,otherIds,nextLivingIndex,job,emit,choice,option,damage,log} from "./model.mjs";
import {shuffle} from "./evolution.mjs";

const CIRCE="event-circe-s-mutation", SCARED="energy-easily-scared",
  ALPHA="energy-alpha-scavenger";
function draw(s,random){
  if(!s.drawPile.length&&s.discardPile.length){
    s.drawPile=shuffle(s.discardPile,random);s.discardPile=[];
  }
  return s.drawPile.shift()??null;
}
function removeAt(array,id){
  const i=array.indexOf(id);
  if(i<0)throw new RangeError("Card is not in expected zone: "+id);
  array.splice(i,1);
}
function discardMarket(s,slot){
  const id=s.market[slot];
  if(!id)return;
  s.market[slot]=null;
  s.discardPile.push(id);
  delete s.eventStoredEnergy[id];
}
export function makeMarketHandlers(random){
  return {
    fillMarket(s,j,api){
      if(s.market.includes(CIRCE))return;
      const slot=s.market.findIndex(id=>id===null);
      if(slot<0)return;
      const id=draw(s,random);
      if(!id)return;
      api.prepend([job("revealCard",{cardId:id,slot}),job("fillMarket")]);
    },
    revealCard(s,j,api){
      requirePlayable(j.cardId);
      if(!Number.isInteger(j.slot)||j.slot<0||j.slot>2||s.market[j.slot]!==null)
        throw new Error("Market reveal requires a vacant slot");
      s.market[j.slot]=j.cardId;
      log(s,"reveal",{cardId:j.cardId,slot:j.slot});
      api.prepend([emit("reveal",active(s).id,{cardId:j.cardId,slot:j.slot})]);
    },
    lockCirce(s,j){
      if(!s.market.includes(CIRCE))throw new Error("Circe must be in market");
      for(let slot=0;slot<3;slot++)if(s.market[slot]!==CIRCE)discardMarket(s,slot);
    },
    purchase(s,j,api){
      const p=player(s,j.playerId);
      const slot=j.slot;
      // Current S7 controls also bind a purchase to its turn and preceding
      // purchase count. This prevents an action replay even if a physical
      // Event cycles back to the same market slot after deck exhaustion.
      if((j.expectedTurn!==undefined&&j.expectedTurn!==s.turn)||
         (j.expectedBoughtCount!==undefined&&j.expectedBoughtCount!==s.turnData.bought))
        throw new Error("Stale market purchase: turn or purchase count changed");
      // S6 Alpha Scavenger exposes an additional, explicit purchase source
      // while retaining the original 0..2 market slot public dispatch API:
      // dispatch({type:"buy", actorId, slot:{zone:"discard",cardId}}).
      const fromDiscard=slot!==null&&typeof slot==="object"&&!Array.isArray(slot)
        &&slot.zone==="discard"&&typeof slot.cardId==="string";
      if(!fromDiscard&&(!Number.isInteger(slot)||slot<0||slot>=3||!s.market[slot]))
        throw new RangeError("Invalid market slot");
      if(fromDiscard&&(!p.keeps.includes(ALPHA)||!s.discardPile.includes(slot.cardId)))
        throw new RangeError("Alpha Scavenger requires an owned Keep and a discarded Power card");
      const id=fromDiscard?slot.cardId:s.market[slot],card=requirePlayable(id);
      // A UI purchase references both slot and the card that was displayed.
      // Older S5 test/diagnostic clients can omit expectedCardId. When it is
      // supplied, reject stale snapshots before charging or changing zones.
      if(j.expectedCardId!==undefined&&j.expectedCardId!==id)
        throw new Error("Stale market purchase: expected card changed");
      if(fromDiscard&&card.type==="event")
        throw new RangeError("Alpha Scavenger cannot buy discarded Events");
      const cost=fromDiscard?Math.max(0,card.cost-2):card.cost;
      if(!living(p)||p.energy<cost)throw new RangeError("Insufficient Energy or eliminated buyer");
      const exclusive=s.market.filter(Boolean).map(id=>RULES[id]?.modifiers?.buyExclusive).filter(Boolean);
      if(exclusive.some(value=>value!==id))throw new Error("An active Event prevents this purchase");
      // Remove continuous Event rules before purchase rewards.
      p.energy-=cost;
      if(fromDiscard)removeAt(s.discardPile,id);
      else s.market[slot]=null;
      s.turnData.bought++;
      if(card.type==="keep")p.keeps.push(id);
      else s.pendingPower.push(id);
      log(s,"purchase_paid",{playerId:p.id,cardId:id,cost,
        ...(fromDiscard?{zone:"discard"}:{})});
      const jobs=[emit("purchase",p.id,{cardId:id,slot})];
      // Resolve Discard/Event purchase and move the physical card into the
      // discard pile before recycling an exhausted deck for replacement.
      // Circe / Freezing Rain choice jobs run ahead of this continuation.
      if(card.type!=="keep")jobs.push(job("settlePower",{
        cardId:id,playerId:p.id,bought:true,
      }));
      jobs.push(job("fillMarket"));
      api.prepend(jobs);
    },
    settlePower(s,j){
      if(s.pendingPower.includes(j.cardId)){
        removeAt(s.pendingPower,j.cardId);
        // Alpha: every BOUGHT Discard Power is returned to the bottom of the
        // Power deck. Free plays (Circe / Freezing Rain) are not purchases.
        if(j.bought&&getCard(j.cardId).type==="discard"&&
           player(s,j.playerId).keeps.includes(ALPHA))
          s.drawPile.push(j.cardId);
        else s.discardPile.push(j.cardId);
      }
      delete s.eventStoredEnergy[j.cardId];
    },
    sweepMarket(s,j,api){
      const p=player(s,j.playerId);
      const slots=s.market.map((id,i)=>id&&getCard(id).type!=="event"?i:-1).filter(i=>i>=0);
      if(!slots.length||p.energy<2)throw new RangeError("Cannot sweep: need 2 Energy and ordinary Power cards");
      p.energy-=2;
      for(const slot of slots)discardMarket(s,slot);
      log(s,"sweep",{playerId:p.id});
      api.prepend([job("fillMarket")]);
    },
    circeChoice(s,j,api){
      if(!s.pendingPower.includes(CIRCE))throw new Error("No Circe purchase");
      if(!s.discardPile.length)return;
      api.prepend([choice(j.playerId,"Circe's Mutation: play one Power from discard for free",
        s.discardPile.map(id=>option(id,getCard(id).name,
          [job("chooseFreePower",{playerId:j.playerId,cardId:id,zone:"discard",slot:j.slot})])))]);
    },
    freezingRainChoice(s,j,api){
      if(s.peek.length)throw new Error("Another Power offer is pending");
      for(let i=0;i<3;i++){const id=draw(s,random);if(!id)break;s.peek.push(id);}
      if(!s.peek.length)return;
      api.prepend([choice(j.playerId,"Freezing Rain: choose one of the top three Power cards",
        s.peek.map(id=>option(id,getCard(id).name,
          [job("chooseFreePower",{playerId:j.playerId,cardId:id,zone:"peek",slot:j.slot})])))]);
    },
    chooseFreePower(s,j,api){
      if(j.zone==="discard")removeAt(s.discardPile,j.cardId);
      else if(j.zone==="peek"){
        removeAt(s.peek,j.cardId);s.discardPile.push(...s.peek);s.peek=[];
      }else throw new RangeError("Unknown Power offer");
      const card=requirePlayable(j.cardId),p=player(s,j.playerId);
      log(s,"free_play",{playerId:p.id,cardId:card.id});
      if(card.type==="keep")p.keeps.push(card.id);
      else if(card.type==="discard"){
        s.pendingPower.push(card.id);
        api.prepend([emit("play",p.id,{cardId:card.id,free:true,slot:j.slot}),
          job("settlePower",{cardId:card.id})]);
      }else if(card.type==="event"){
        const slot=s.market[j.slot]===null?j.slot:s.market.findIndex(id=>id===null);
        if(slot<0)throw new Error("No vacancy for free Event");
        api.prepend([job("revealCard",{cardId:card.id,slot})]);
      }else throw new Error("Free play requires a Power card");
    },
    easilyScared(s,j,api){
      if(!s.pendingPower.includes(SCARED))throw new Error("No Easily Scared card in flight");
      const p=player(s,j.playerId);
      if(!living(p)){
        const next=nextLivingIndex(s,p.seat);
        if(next>=0)api.prepend([job("easilyScared",{playerId:s.players[next].id})]);
        return;
      }
      api.prepend([choice(p.id,"Easily Scared: discard or damage the others and pass left",[
        option("discard","Discard",[]),
        option("pass","Damage and pass",[
          damage(otherIds(s,p.id),1,p.id,SCARED),job("passScared",{playerId:p.id})]),
      ])]);
    },
    passScared(s,j,api){
      const next=nextLivingIndex(s,player(s,j.playerId).seat);
      if(next>=0)api.prepend([job("easilyScared",{playerId:s.players[next].id})]);
    },
  };
}
