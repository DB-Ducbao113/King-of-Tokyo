import {getCard} from "./registry.mjs";
import {RULES,modifiers} from "./rules.mjs";
import {active,player,living,survivors,has,job,gain,emit,choice,option,optional,
  nextLivingIndex,log} from "./model.mjs";
import {newDice} from "./dice.mjs";
import {offerEvolution,chooseEvolution,activateEvolution} from "./evolution.mjs";
import {checkpointVictory} from "../s2/house_rule_core.mjs";
import {COMBAT_IDS,combatHas,combatState} from "./s6-combat-rules.mjs";

const AMPH="evo-godzilla-amphibious",AIRLIFT="evo-mechagodzilla-airlift",
  CANNON="evo-mechagodzilla-absolute-zero-cannon";

export function discardEvolution(s,playerId,cardId){
  const p=player(s,playerId);
  const zone=["hand","active"].find(z=>p.evolution[z].includes(cardId));
  if(!zone)throw new Error("Evolution not owned in playable zone: "+cardId);
  p.evolution[zone].splice(p.evolution[zone].indexOf(cardId),1);
  p.evolution.discard.push(cardId);
  log(s,"discard_evolution",{playerId,cardId});
}
export function returnAttachments(s,endedId=null){
  s.attachments=s.attachments.filter(a=>{
    const owner=player(s,a.ownerId),holder=player(s,a.holderId);
    if(!living(owner)){
      owner.evolution.discard.push(a.cardId);return false;
    }
    if(!living(holder)||a.holderId===endedId){
      owner.evolution.active.push(a.cardId);
      log(s,"return_evolution",{cardId:a.cardId,ownerId:a.ownerId});return false;
    }
    return true;
  });
}
export function finishGame(s,{winnerId,reason}){
  s.phase="finished";s.winnerId=winnerId;s.endReason=reason;
  s.queue.length=0;s.pendingChoice=null;s.damageBatch=null;
  s.pendingYields=[];s.pendingExtraTurns=[];
  if(s.combat)s.combat.yieldIntent={};
  // A last-survivor checkpoint discards the queued elimination events. Apply
  // their card-zone cleanup here too, not only in engine.emit("elimination").
  // This also handles a simultaneous all-dead packet deterministically.
  for(const p of s.players){
    if(!living(p)&&p.keeps.length){
      s.discardPile.push(...p.keeps);
      p.keeps=[];
    }
    if(!living(p)&&s.combat?.teleporterEnergy)
      delete s.combat.teleporterEnergy[p.id];
  }
  s.discardPile.push(...s.pendingPower,...s.peek);s.pendingPower=[];s.peek=[];
  // A purchased Event may still be awaiting its settlement when another
  // effect ends the game. After its physical card is discarded, no stored
  // Event balance may remain linked to that absent market Event.
  for(const id of Object.keys(s.eventStoredEnergy))
    if(!s.market.includes(id))delete s.eventStoredEnergy[id];
  for(const p of s.players){
    if(s.evolutionOffers[p.id])p.evolution.discard.push(...s.evolutionOffers[p.id]);
  }
  s.evolutionOffers={};
  returnAttachments(s);
  log(s,"finished",{winnerId,reason});
}
export function syncDiceRules(s){
  const p=active(s);
  const maxRolls=Math.max(1,3+Number(modifiers(s,p.id,"rerollDelta")||0)
    +Number(s.turnData.extraRerolls??0));
  s.maxRolls=maxRolls;
  if(s.rollCount===0){
    const penalty=s.attachments.filter(a=>a.holderId===p.id).length;
    const flooded=survivors(s).some(owner=>owner.id!==p.id&&
      combatHas(s,owner.id,COMBAT_IDS.flooded))?1:0;
    const count=Math.max(0,Math.min(8,6+s.tokensSpent+
      Number(modifiers(s,p.id,"diceDelta")||0)-penalty-flooded));
    s.dice=Array(count).fill(null);s.held=Array(count).fill(false);
  }
}
function tokyoReward(s,id,entry){
  // Official p6: the two-player Energy replacement is optional. Historic
  // snapshots without this flag keep the previous enabled behavior.
  if(s.players.length===2&&s.twoPlayerTokyoEnergy!==false)
    return gain(id,"energy",1,"tokyo");
  return gain(id,"vp",entry&&modifiers(s,id,"entryVPBlocked")?0:entry?1:2,"tokyo");
}
function start(s,api){
  const p=active(s);
  s.phase="starting";s.window="start_turn";s.roll=null;s.pendingYields=[];
  s.turnData={bought:0,damageBy:{},lostBy:{},smashesBy:{},smashTargets:[],
    extraRerolls:0,rerolledFaces:{},criticalSmashLoss:{},shobijinUsed:false};
  const combat=combatState(s);
  combat.yieldIntent={};
  // Rugged Armor returns face up at the beginning of Godzilla's own turn.
  combat.ruggedDown=combat.ruggedDown.filter(id=>id!==p.id);
  Object.assign(s,newDice());
  if(has(p,AMPH)){
    api.prepend([choice(p.id,"Amphibious: skip this turn and recover 3 HP, or discard",[
      option("skip","Skip and heal",[gain(p.id,"hp",3,AMPH),job("advanceTurn")]),
      option("discard","Discard Amphibious",[job("discardEvolution",{playerId:p.id,cardId:AMPH}),
        job("startRewards")]),
    ])]);
  }else api.prepend([job("startRewards")]);
}
export function makeLifecycleHandlers(random){
  return {
    offerEvolution(s,j,api){
      const p=player(s,j.playerId);
      if(!living(p))return;
      if(s.evolutionOffers[p.id])throw new Error("Evolution offer already open");
      const offer=offerEvolution(p.evolution,random);
      if(!offer.length)return;
      s.evolutionOffers[p.id]=offer;
      api.prepend([choice(p.id,j.setup?"Choose starting Evolution":"Three Hearts: choose an Evolution",
        offer.map(id=>option(id,getCard(id).name,[
          job("chooseEvolution",{playerId:p.id,cardId:id,setup:!!j.setup})])))]);
    },
    chooseEvolution(s,j){
      const p=player(s,j.playerId);
      const offer=s.evolutionOffers[p.id];
      chooseEvolution(p.evolution,offer,j.cardId,{setup:j.setup,random});
      delete s.evolutionOffers[p.id];
      log(s,"evolution_chosen",{playerId:p.id,cardId:j.cardId,setup:j.setup});
    },
    discardEvolution(s,j){discardEvolution(s,j.playerId,j.cardId);},
    activateEvolution(s,j,api){
      const p=player(s,j.playerId),card=getCard(j.cardId),rule=RULES[j.cardId];
      if(!living(p)||!card||card.monster!==p.id||!rule||!p.evolution.hand.includes(card.id))
        throw new Error("Evolution unavailable");
      const activation=rule.activation;
      if(card.type==="temporary"&&activation?.event!=="manual")
        throw new Error("Temporary Evolution requires its printed reaction window");
      if(activation?.canActivate&&!activation.canActivate(s,p.id))
        throw new Error("Evolution cannot be activated in this window");
      activateEvolution(p.evolution,card.id,card.type);
      log(s,"activate_evolution",{playerId:p.id,cardId:card.id});
      if(activation?.jobs)api.prepend(activation.jobs(s,p.id));
    },
    activateReaction(s,j,api){
      const p=player(s,j.playerId),rule=RULES[j.cardId];
      if(!living(p)||!p.evolution.hand.includes(j.cardId)||
         rule?.activation?.window!==j.window)throw new Error("Invalid Evolution reaction");
      const jobs=rule.reactions?.[j.window]?.(s,p.id,j.event)??[];
      if(!jobs.length)throw new Error("Evolution reaction is not eligible");
      activateEvolution(p.evolution,j.cardId,getCard(j.cardId).type);
      api.prepend(jobs);
    },
    reactionWindow(s,j,api){
      const seen=j.seen??[];
      const entries=survivors(s).flatMap(p=>p.evolution.hand.map(cardId=>({p,cardId})))
        .filter(({p,cardId})=>!seen.includes(cardId)&&RULES[cardId]?.activation?.window===j.event.name&&
          RULES[cardId].reactions?.[j.event.name]?.(s,p.id,j.event)?.length);
      if(!entries.length)return;
      const {p,cardId}=entries[0];
      const next=job("reactionWindow",{event:j.event,seen:[...seen,cardId]});
      api.prepend([choice(p.id,"Activate "+getCard(cardId).name+"?",[
        option("use","Use",[job("activateReaction",{playerId:p.id,cardId,
          window:j.event.name,event:j.event}),next]),
        option("decline","Decline",[next]),
      ])]);
    },
    startTurn(s,j,api){start(s,api);},
    startRewards(s,j,api){
      const p=active(s);
      if(!living(p)){api.prepend([job("advanceTurn")]);return;}
      const event=emit("startTurn",p.id);
      api.prepend([
        ...(p.tokyo?[tokyoReward(s,p.id,false)]:[]),
        event,job("reactionWindow",{event}),job("openRollPhase"),
      ]);
    },
    openRollPhase(s,j,api){
      if(!living(active(s))){api.prepend([job("advanceTurn")]);return;}
      s.phase="roll";s.window="roll";syncDiceRules(s);
      log(s,"turn_started",{playerId:active(s).id});
    },
    extraTurn(s,j){
      if(!living(player(s,j.playerId)))return;
      const extra={playerId:j.playerId,source:j.source};
      if(j.immediate||j.source==="and_action")s.pendingExtraTurns.unshift(extra);
      else s.pendingExtraTurns.push(extra);
      log(s,"extra_turn",{...extra,immediate:!!j.immediate});
    },
    skipToEnd(s,j,api){
      if(active(s).id!==j.playerId)throw new Error("Only active turn can end");
      // And... Action! skips dice resolution but has already locked a real
      // physical Roll. The non-resolved faces still qualify High Altitude at
      // the end-turn checkpoint; a turn with no Roll never qualifies.
      s.turnData.s6SkippedRollUnresolved=Boolean(s.roll?.results?.some(
        d=>d.status!=="resolved"));
      s.queue.length=0;s.roll=null;s.pendingYields=[];
      api.prepend([job("endTurn",{takeEnergy:false})]);
    },
    endTurn(s,j,api){
      const p=active(s);
      s.phase="ending";s.window="end_turn";
      if(!living(p)){api.prepend([job("advanceTurn")]);return;}
      const swoop=survivors(s).some(other=>other.id!==p.id&&
        other.evolution.hand.includes("evo-rodan-swoop"));
      api.prepend([
        ...(!s.turnData.bought&&j.takeEnergy?[gain(p.id,"energy",1,"no_purchase")]:[]),
        emit("endTurn",p.id),
        ...(swoop?[job("finalCombatSwoopWindow")]:[]),
        job("endCheckpoint"),
      ]);
    },
    endCheckpoint(s,j,api){
      const result=checkpointVictory({players:s.players,activeId:active(s).id,checkpoint:"end_of_turn"});
      if(result.status!=="continue"){finishGame(s,result);return;}
      api.prepend([job("advanceTurn")]);
    },
    advanceTurn(s,j,api){
      const previous=s.activeIndex;
      returnAttachments(s,active(s).id);
      const live=survivors(s);
      if(live.length<=1){finishGame(s,{winnerId:live[0]?.id??null,
        reason:live.length?"last_survivor":"all_eliminated_draw"});return;}
      let next=-1,extra=false;
      while(s.pendingExtraTurns.length){
        const turn=s.pendingExtraTurns.shift();
        const p=player(s,turn.playerId);
        if(living(p)){next=p.seat;extra=true;break;}
      }
      if(next<0)next=nextLivingIndex(s,previous);
      if(!extra&&next<=previous)s.round++;
      s.activeIndex=next;s.turn++;
      api.prepend([job("startTurn")]);
    },
    offerCannon(s,j,api){
      const owner=active(s);
      if(!living(owner)||!owner.evolution.active.includes(CANNON))return;
      const targets=(s.turnData.smashTargets??[]).filter(id=>id!==owner.id&&living(player(s,id)));
      if(!targets.length)return;
      api.prepend([choice(owner.id,"Absolute Zero Cannon: choose a smashed Monster",
        targets.map(id=>option(id,player(s,id).name,[job("attachCannon",{ownerId:owner.id,holderId:id})])))]);
    },
    attachCannon(s,j){
      const owner=player(s,j.ownerId),holder=player(s,j.holderId);
      if(!living(owner)||!living(holder)||owner.id===holder.id||
         !owner.evolution.active.includes(CANNON)||
         !(s.turnData.smashTargets??[]).includes(holder.id))throw new Error("Illegal Cannon attachment");
      owner.evolution.active.splice(owner.evolution.active.indexOf(CANNON),1);
      s.attachments.push({cardId:CANNON,ownerId:owner.id,holderId:holder.id});
      log(s,"attach_evolution",{cardId:CANNON,ownerId:owner.id,holderId:holder.id});
    },
    offerYield(s,j,api){
      const id=s.pendingYields.shift();
      if(!id)return;
      const p=player(s,id);
      if(living(p)&&p.tokyo){
        const ghidorah=s.players.find(p=>p.id==="ghidorah"&&living(p)&&
          combatHas(s,p.id,COMBAT_IDS.flux));
        if(ghidorah&&ghidorah.id!==p.id&&p.hp>active(s).hp){
          api.prepend([choice(ghidorah.id,"Gravity Flux: prevent "+p.name+" yielding Tokyo?",[
            option("block","Prevent yield",[job("recordGravityFluxDecision",{
              ownerId:ghidorah.id,targetId:p.id,attackerId:active(s).id,
              decision:"block",timing:"after_hit",defenderHP:p.hp,attackerHP:active(s).hp,
            }),job("offerYield")]),
            option("allow","Allow yield",[job("recordGravityFluxDecision",{
              ownerId:ghidorah.id,targetId:p.id,attackerId:active(s).id,
              decision:"allow",timing:"after_hit",defenderHP:p.hp,attackerHP:active(s).hp,
            }),job("combatOfferBaseYield",{playerId:p.id}),
              job("offerYield")]),
          ])]);
        }else api.prepend([job("combatOfferBaseYield",{playerId:p.id}),job("offerYield")]);
      }else api.prepend([job("offerYield")]);
    },
    recordGravityFluxDecision(s,j){
      // Both the before-hit Wings interrupt and ordinary post-hit Tokyo
      // Yield are mandatory player-visible decisions. Record the specific
      // owner, target, health comparison and legal option exactly once at
      // the same transactional checkpoint as the authorized S6 choice.
      // No UI is allowed to infer BLOCK merely from an absent Yield event.
      const owner=player(s,j.ownerId),defender=player(s,j.targetId),
        attacker=player(s,j.attackerId);
      if(owner.id!=="ghidorah"||owner.id===defender.id||
        !living(owner)||!living(defender)||!defender.tokyo||
        !combatHas(s,owner.id,COMBAT_IDS.flux)||
        !["block","allow"].includes(j.decision)||
        !["before_hit","after_hit"].includes(j.timing)||
        defender.hp!==j.defenderHP||attacker.hp!==j.attackerHP||
        defender.hp<=attacker.hp)
        throw new Error("Invalid Gravity Flux decision receipt");
      log(s,"combat_gravity_flux_decision",{
        playerId:owner.id,targetId:defender.id,actorId:attacker.id,
        cardId:COMBAT_IDS.flux,decision:j.decision,timing:j.timing,
        defenderHP:j.defenderHP,attackerHP:j.attackerHP,
      });
    },
    combatOfferBaseYield(s,j,api){
      const p=player(s,j.playerId);
      if(!living(p)||!p.tokyo)return;
      const event={name:"stayTokyo",actorId:active(s).id,targetId:p.id,
        amount:s.turnData.criticalSmashLoss?.[p.id]??0};
      api.prepend([choice(p.id,"Yield Tokyo?",[
        option("stay","Stay",[job("reactionWindow",{event})]),
        option("leave","Leave Tokyo",[job("yieldTokyo",{playerId:p.id})]),
      ])]);
    },
    yieldTokyo(s,j,api){
      const p=player(s,j.playerId);
      if(!p.tokyo||!living(p))return;
      p.tokyo=null;
      log(s,"yield",{playerId:p.id});
      const event={name:"yield",actorId:active(s).id,targetId:p.id};
      api.prepend([emit("yield",active(s).id,{targetId:p.id}),
        job("reactionWindow",{event})]);
    },
    enterTokyo(s,j,api){
      const p=active(s);
      if(!living(p)||p.tokyo)return;
      const occupied=survivors(s).map(p=>p.tokyo);
      const spot=!occupied.includes("city")?"city":
        survivors(s).length>=5&&!occupied.includes("bay")?"bay":null;
      if(!spot)return;
      const mecha=survivors(s).find(p=>p.id==="mechagodzilla");
      if(mecha&&mecha.id!==p.id&&!mecha.tokyo&&mecha.evolution.hand.includes(AIRLIFT)){
        api.prepend([choice(mecha.id,"Airlift: enter "+spot+" instead of "+p.name+"?",[
          option("use","Use Airlift",[
            job("discardEvolution",{playerId:mecha.id,cardId:AIRLIFT}),
            job("commitTokyo",{playerId:mecha.id,spot})]),
          option("decline","Decline",[job("commitTokyo",{playerId:p.id,spot})]),
        ])]);
      }else api.prepend([job("commitTokyo",{playerId:p.id,spot})]);
    },
    commitTokyo(s,j,api){
      const p=player(s,j.playerId);
      if(!living(p)||p.tokyo||survivors(s).some(p=>p.tokyo===j.spot)||
         !["city","bay"].includes(j.spot)||(j.spot==="bay"&&survivors(s).length<5))
        throw new Error("Invalid Tokyo entry");
      p.tokyo=j.spot;
      log(s,"enter_tokyo",{playerId:p.id,spot:j.spot});
      const event={name:"enterTokyo",actorId:p.id,enteredId:p.id,spot:j.spot};
      api.prepend([tokyoReward(s,p.id,true),
        emit("enterTokyo",p.id,{enteredId:p.id,spot:j.spot}),
        job("reactionWindow",{event})]);
    },
    openBuy(s,j,api){
      if(!living(active(s))){api.prepend([job("advanceTurn")]);return;}
      s.phase="buy";s.window="buy";
    },
  };
}
