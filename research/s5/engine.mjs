/**
 * S5 renderer-independent, local hot-seat engine. Only registered, enabled
 * card adapters enter a game; unsupported print records remain discoverable.
 * Each public action clones the committed state, drains a serializable effect
 * queue, validates conservation/invariants, then commits or rejects atomically.
 * RNG is supplied by caller; a rejected action never publishes draft state.
 */
import {EffectRuntime} from "./runtime.mjs";
import {CATALOG,getCard} from "./registry.mjs";
import {RULES,CARD_HANDLERS,SUPPORTED_IDS,BASE_SUPPORTED_IDS,supportedCards,requirePlayable,
  modifiers,hookJobs,hookStillPresent} from "./rules.mjs";
import {createState,validateS5State,cardLocations,RULESET,LEGACY_RULESET} from "./state.mjs";
import {effectAudit,initializeAudit} from "./trace.mjs";
import {active,player,living,MONSTERS,nonnegative,job,damage,emit,log} from "./model.mjs";
import {spendDiceTokens,rollDice,toggleHeld,specialReroll} from "./dice.mjs";
import {makeDamageHandlers} from "./damage.mjs";
import {makeMarketHandlers} from "./market.mjs";
import {makeLifecycleHandlers,finishGame,discardEvolution,returnAttachments,syncDiceRules} from "./lifecycle.mjs";
import {makeRollHandlers} from "./roll.mjs";
import {makeFirstPlayerHandlers} from "./first-player.mjs";

export {CATALOG,getCard,SUPPORTED_IDS,validateS5State,cardLocations};
export {ADAPTER_IDS,PARTIAL_RULES} from "./rules.mjs";
const resourceKey = r=>r==="dice_token"?"diceTokens":r;
const RESOURCE_KEYS=new Set(["hp","vp","energy","diceTokens"]);
function resource(j){
  const key=resourceKey(j.resource);
  if(!RESOURCE_KEYS.has(key))throw new RangeError("Unknown resource: "+j.resource);
  nonnegative(j.amount,"Resource amount");
  return key;
}
function discardKeep(s,playerId,cardId){
  const p=player(s,playerId),index=p.keeps.indexOf(cardId);
  if(index<0)throw new Error("Keep is not owned: "+cardId);
  p.keeps.splice(index,1);s.discardPile.push(cardId);
  if(cardId==="energy-quantum-teleporter"&&s.combat?.teleporterEnergy)
    delete s.combat.teleporterEnergy[playerId];
  log(s,"discard_keep",{playerId,cardId});
}
function makeRuntime(random){
  const damageHandlers=makeDamageHandlers({modifiers,finish:finishGame,discardEvolution,
    reactionJobs:(_s,event)=>[job("reactionWindow",{event})]});
  const handlers={
    ...CARD_HANDLERS,...makeRollHandlers(random),...makeMarketHandlers(random),
    ...makeLifecycleHandlers(random),...makeFirstPlayerHandlers(random),...damageHandlers,
    damage(s,j,api){
      // Card-specific sources retain attribution in the log; the damage
      // pipeline uses only rolled Smash versus non-Smash for Yield/defense.
      log(s,"damage_packet",{actorId:j.actorId,targets:j.targets,amount:j.amount,source:j.source});
      damageHandlers.damage(s,{...j,source:j.source==="smash"?"smash":"card"},api);
    },
    choice(s,j,api){
      // Mandatory and optional decisions expose only their actual actor.
      api.choice({actorId:j.actorId,prompt:j.prompt,options:j.options});
    },
    emit(s,event,api){
      if(event.name==="afterDamage"&&event.source==="smash"&&event.amount>0&&
         event.actorId===active(s).id&&!s.turnData.smashTargets.includes(event.targetId))
        s.turnData.smashTargets.push(event.targetId);
      if(event.name==="elimination"){
        const defeated=player(s,event.targetId);
        s.discardPile.push(...defeated.keeps);defeated.keeps=[];
        returnAttachments(s);
      }
      log(s,event.name,{actorId:event.actorId,...(event.cardId?{cardId:event.cardId}:{}),
        ...(event.targetId?{targetId:event.targetId}:{}),
        ...(event.amount!==undefined?{amount:event.amount}:{})});
      api.prepend(hookJobs(s,event));
    },
    cardHook(s,j,api){
      if(!hookStillPresent(s,j.cardId,j.ownerId,j.event))return;
      const handler=RULES[j.cardId]?.hooks?.[j.event.name];
      if(!handler)throw new Error("Unregistered card hook");
      const jobs=handler(s,j.ownerId,j.event);
      if(!Array.isArray(jobs))throw new TypeError("Card hook must produce jobs");
      if(jobs.length)log(s,"card_effect",{cardId:j.cardId,ownerId:j.ownerId,window:j.event.name});
      api.prepend(jobs);
    },
    gain(s,j,api){
      const key=resource(j),p=player(s,j.playerId);
      if(!living(p)||j.amount===0)return;
      let amount=j.amount;
      if(key==="hp"){
        if(modifiers(s,p.id,"healBlocked")||(j.source==="rolled_heart"&&p.tokyo))return;
        amount=Math.min(s.healthCap-p.hp,amount+Number(modifiers(s,p.id,"healingBonus")||0));
      }
      const next=p[key]+amount;nonnegative(next,key);p[key]=next;
      if(!amount)return;
      log(s,"gain",{playerId:p.id,resource:key,amount,source:j.source??"card"});
      if(key==="vp"){
        const linked=Number(modifiers(s,p.id,"damageOnVPGain")||0)*amount;
        if(linked)api.prepend([damage([p.id],linked,p.id,"event-type-66-maser-beam-tank")]);
      }
    },
    loss(s,j,api){
      const key=resource(j),p=player(s,j.playerId);
      if(!living(p)||j.amount===0)return;
      if(key==="hp"){api.prepend([damage([p.id],j.amount,p.id,j.source??"card")]);return;}
      const lost=Math.min(j.amount,p[key]);p[key]-=lost;
      log(s,"loss",{playerId:p.id,resource:key,amount:lost});
    },
    pay(s,j){
      const key=resource(j),p=player(s,j.playerId);
      if(key==="hp"||!living(p)||p[key]<j.amount)throw new RangeError("Unaffordable payment");
      p[key]-=j.amount;
      log(s,"payment",{playerId:p.id,resource:key,amount:j.amount});
    },
    setHealth(s,j,api){
      const p=player(s,j.playerId);
      nonnegative(j.amount,"Health");
      if(j.amount>s.healthCap||!living(p))throw new RangeError("Invalid Health assignment");
      if(j.amount<p.hp)api.prepend([damage([p.id],p.hp-j.amount,p.id,"card")]);
      else if(j.amount>p.hp)api.prepend([job("gain",{playerId:p.id,resource:"hp",amount:j.amount-p.hp,source:"card"})]);
    },
    discardKeep(s,j){discardKeep(s,j.playerId,j.cardId);},
  };
  return new EffectRuntime({handlers,maxSteps:4000,audit:effectAudit});
}

function defaultEvolutionDecks(ids,enabled){
  return Object.fromEntries(ids.map(id=>[id,enabled.filter(cardId=>{
    const c=getCard(cardId);return c.deck==="evolution"&&c.monster===id;
  })]));
}

export class S5Game{
  #state;#runtime;#random;
  constructor({playerCount=3,monsterIds=null,scenario="standard",random=Math.random,
    powerDeck=null,evolutionDecks=null,shuffleDecks=true,snapshot=null,catalogMode="baseline",
    healthCap=10,firstPlayerMode="seat_order",twoPlayerTokyoEnergy=true}={}){
    if(typeof random!=="function")throw new TypeError("RNG function required");
    this.#random=random;this.#runtime=makeRuntime(random);
    // Local save/QA scenario restoration validates state before allowing
    // any action. It does not execute arbitrary queued work on load.
    if(snapshot!==null){
      const s=structuredClone(snapshot);
      initializeAudit(s);
      // Trusted prior checkpoints can be resumed under the documented v2
      // interpretation; unknown rulesets remain rejected by validation.
      if(s.ruleset===LEGACY_RULESET)s.ruleset=RULESET;
      s.healthCap??=10;
      s.combat??={teleporterEnergy:{},ruggedDown:[],shieldUntilTurn:{},yieldIntent:{}};
      s.combat.yieldIntent??={};
      if(s.turnData){
        s.turnData.extraRerolls??=0;
        s.turnData.rerolledFaces??={};
        s.turnData.criticalSmashLoss??={};
        s.turnData.shobijinUsed??=false;
      }
      validateS5State(s);
      this.#runtime.validateSnapshot(s);
      this.#state=s;return;
    }
    if(monsterIds===null){
      if(!Number.isInteger(playerCount)||playerCount<2||playerCount>6)
        throw new RangeError("S5 requires 2–6 seated Monsters");
      monsterIds=MONSTERS.slice(0,playerCount).map(m=>m.id);
    }
    if(!["baseline","expanded"].includes(catalogMode))throw new RangeError("Invalid catalog mode");
    const enabled=catalogMode==="expanded"?SUPPORTED_IDS:BASE_SUPPORTED_IDS;
    const s=createState({monsterIds,scenario,random,shuffleDecks,healthCap,
      firstPlayerMode,twoPlayerTokyoEnergy,
      powerDeck:powerDeck??enabled.filter(id=>getCard(id).deck==="energy"),
      evolutionDecks:evolutionDecks??defaultEvolutionDecks(monsterIds,enabled)});
    this.#runtime.run(s,[
      ...s.players.map(p=>job("offerEvolution",{playerId:p.id,setup:true})),
      job("fillMarket"),job(firstPlayerMode==="smash_contest"?
        "beginFirstPlayerContest":"startTurn"),
    ]);
    this.#commit(s);
  }
  get snapshot(){return structuredClone(this.#state);}
  get cardLocations(){return cardLocations(this.#state);}
  get activeId(){return active(this.#state).id;}
  get firstPlayerActorId(){
    const s=this.#state,c=s.firstPlayerContest;
    return s.phase==="first_player"?c.contenders[c.rolls.length]:null;
  }
  #commit(s){
    // Elimination/terminal cleanup may discard a Keep without a separate
    // discardKeep job. Stored Energy cannot outlive the physical Teleporter.
    if(s.combat?.teleporterEnergy)
      for(const id of Object.keys(s.combat.teleporterEnergy))
        if(!s.players.some(p=>p.id===id&&p.keeps.includes("energy-quantum-teleporter")))
          delete s.combat.teleporterEnergy[id];
    if(s.pendingChoice)s.choiceVersion++;
    validateS5State(s);
    this.#runtime.validateSnapshot(s);
    this.#state=s;return this.snapshot;
  }
  #drainDeadTurn(s){
    if(s.phase!=="finished"&&!s.pendingChoice&&!living(active(s)))
      this.#runtime.run(s,[job("advanceTurn")]);
  }
  /**
   * Action interface is shared by future 2D/3D renderers and test/bot clients.
   * A choice is valid only for its actor, option and monotonically changing
   * choiceVersion, preventing accidentally replayed UI events.
   */
  dispatch(action){
    if(!action||typeof action!=="object"||typeof action.type!=="string")
      throw new TypeError("Action object required");
    const s=structuredClone(this.#state),{type,actorId}=action;
    if(s.phase==="finished")throw new Error("Game already finished");
    if(type==="choose"){
      if(!s.pendingChoice||action.choiceVersion!==s.choiceVersion)
        throw new Error("Stale or missing choice version");
      this.#runtime.choose(s,actorId,action.optionId);
      this.#drainDeadTurn(s);return this.#commit(s);
    }
    if(s.pendingChoice)throw new Error("Resolve pending choice first");
    const p=player(s,actorId);
    if(!living(p))throw new Error("Eliminated Monster cannot act");
    if(type==="rollForFirst"){
      if(s.phase!=="first_player")throw new Error("First-player contest is not open");
      this.#runtime.run(s,[job("firstPlayerRoll",{playerId:p.id})]);
      return this.#commit(s);
    }
    if(type==="activateEvolution"){
      if(!["roll","buy"].includes(s.phase))throw new Error("No open Evolution activation window");
      this.#runtime.run(s,[job("activateEvolution",{playerId:p.id,cardId:action.cardId})]);
      if(s.phase==="roll"&&!s.pendingChoice&&living(active(s)))syncDiceRules(s);
    }else{
      if(p.id!==active(s).id)throw new Error("Only active Monster can take this action");
      if(["roll","hold","spendDiceTokens","resolveRoll","specialReroll"].includes(type)){
        if(s.phase!=="roll")throw new Error("Action requires Roll Dice phase");
        syncDiceRules(s);
        if(type==="roll"){
          rollDice(s,this.#random);log(s,"roll",{playerId:p.id,faces:[...s.dice]});
          if(s.turnData.lastRerolledFaces)
            this.#runtime.run(s,[job("s6RerollRewards",{playerId:p.id})]);
        }
        else if(type==="specialReroll"){
          specialReroll(s,this.#random,action.cardId,p.id,action.indices);
          log(s,"special_reroll",{playerId:p.id,cardId:action.cardId,indices:[...action.indices],faces:[...s.dice]});
          if(s.turnData.lastRerolledFaces)
            this.#runtime.run(s,[job("s6RerollRewards",{playerId:p.id})]);
        }
        else if(type==="hold")toggleHeld(s,action.index);
        else if(type==="spendDiceTokens")spendDiceTokens(s,p,action.amount);
        else this.#runtime.run(s,[job("openFinalRoll")]);
      }else if(["buy","sweep","endTurn"].includes(type)){
        if(s.phase!=="buy")throw new Error("Action requires Buy phase");
        if(type==="buy")this.#runtime.run(s,[job("purchase",{
          playerId:p.id,slot:action.slot,
          ...(action.expectedCardId!==undefined?{expectedCardId:action.expectedCardId}:{}),
          ...(action.expectedTurn!==undefined?{expectedTurn:action.expectedTurn}:{}),
          ...(action.expectedBoughtCount!==undefined?
            {expectedBoughtCount:action.expectedBoughtCount}:{}),
        })]);
        else if(type==="sweep")this.#runtime.run(s,[job("sweepMarket",{playerId:p.id})]);
        else{
          if(action.takeEnergy!==undefined&&typeof action.takeEnergy!=="boolean")
            throw new TypeError("takeEnergy must be boolean");
          this.#runtime.run(s,[job("endTurn",{takeEnergy:action.takeEnergy??true})]);
        }
      }else throw new RangeError("Unknown action: "+type);
    }
    this.#drainDeadTurn(s);
    return this.#commit(s);
  }
}

/** S6 diagnostic games opt into the expanded, explicitly enabled subset.
 * The original S5 default decks remain a stable regression fixture. */
export class S6Game extends S5Game{
  constructor(options={}){super({...options,catalogMode:"expanded"});}
}
