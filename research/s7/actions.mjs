/**
 * S7 presentation-only legal action projection for an S6Game snapshot.
 *
 * Usage:
 *   const controls = buildControls(game.snapshot);
 *   game.dispatch(controls.actions[0].action);
 *
 * Pure: no DOM, game instance, random sampling, state mutation or engine jobs.
 * Every enabled control exposes an exact S6Game.dispatch payload under
 * `action`. A `pendingChoice` is authoritative and suppresses every other
 * action, including off-turn Evolutions; its actor and choiceVersion must
 * be forwarded unchanged.
 *
 * Shape:
 * {
 *   phase, window, turn, activePlayerId,
 *   choice: null | {actorId,prompt,choiceVersion,options:[{id,label,action}]},
 *   actions: [{id,kind,label,actorId,action,...kindSpecificMetadata}],
 *   market: [{slot,cardId,name,type,cost,canBuy}], // empty slot has nulls
 *   discardBuys: [{cardId,name,type,cost,action}], // eligible Alpha buys
 *   specialRerolls: [{cardId,name,eligibleIndices,allMatching,selection,action}],
 *   dice: {faces,held,rollCount,maxRolls,tokensSpent},
 *   players: [{id,name,seat,alive,active,tokyo,hp,vp,energy,diceTokens,
 *      cards:{keeps,evolution:{hand,active,draw,discard,offer},attachments:{owned,held}}}]
 * }
 *
 * Special reroll actions always include a valid initial `indices` selection.
 * `selection` specifies legal user-editable subsets: mode "subset" permits
 * any nonempty subset of eligibleIndices, while "all" requires all indices.
 * The renderer may replace action.indices with a permitted selection.
 *
 * Event/Evolution reactive choices use choice.options (not actions); never
 * infer a separate manual activation from a reaction-only Evolution.
 */
import {getCard} from "../s5/registry.mjs";
import {RULES} from "../s5/rules.mjs";
import {availableSpecialRerolls} from "../s5/reroll-actions.mjs";

const ALPHA="energy-alpha-scavenger";

const alive=p=>p.alive&&p.hp>0;
const copyIds=ids=>[...ids];
const action=(type,actorId,fields={})=>({type,actorId,...fields});
const labelFor=id=>getCard(id)?.name??id;
const cardFor=id=>{
  if(id===null)return {cardId:null,name:null,type:null,cost:null};
  const card=getCard(id);
  return {cardId:id,name:card?.name??id,type:card?.type??null,cost:card?.cost??null};
};

function projectPlayers(s){
  return s.players.map((p,i)=>{
    const owned=s.attachments.filter(a=>a.ownerId===p.id).map(a=>({...a}));
    const held=s.attachments.filter(a=>a.holderId===p.id).map(a=>({...a}));
    return {
      id:p.id,name:p.name,seat:p.seat,alive:alive(p),active:i===s.activeIndex,
      tokyo:p.tokyo,hp:p.hp,vp:p.vp,energy:p.energy,diceTokens:p.diceTokens,
      cards:{
        keeps:copyIds(p.keeps),
        evolution:{
          hand:copyIds(p.evolution.hand),active:copyIds(p.evolution.active),
          draw:copyIds(p.evolution.draw),discard:copyIds(p.evolution.discard),
          offer:copyIds(s.evolutionOffers?.[p.id]??[]),
        },
        attachments:{owned,held},
      },
    };
  });
}

function canActivateEvolution(s,p,cardId){
  const meta=getCard(cardId),rule=RULES[cardId];
  if(!meta||meta.deck!=="evolution"||meta.monster!==p.id||!rule)return false;
  const activation=rule.activation;
  if(meta.type==="temporary"&&activation?.event!=="manual")return false;
  // A Permanent Evolution can be played manually during any roll or buy
  // phase, even when its effects are passive. Temporary Evolutions require
  // an explicit manual adapter; reactive cards enter pendingChoice instead.
  return !activation?.canActivate||activation.canActivate(s,p.id);
}

function marketAllowed(s,cardId){
  return s.market.filter(Boolean)
    .map(id=>RULES[id]?.modifiers?.buyExclusive).filter(Boolean)
    .every(id=>id===cardId);
}

/** Return only current legal public actions, plus the state needed to render. */
export function buildControls(s){
  if(!s||!Array.isArray(s.players)||!s.players[s.activeIndex]||
      !Array.isArray(s.market)||!Array.isArray(s.discardPile)||
      !Array.isArray(s.dice)||!Array.isArray(s.held)||!Array.isArray(s.attachments))
    throw new TypeError("buildControls requires an S6Game snapshot");
  const active=s.players[s.activeIndex],activePlayerId=active.id;
  const players=projectPlayers(s);
  const pending=s.pendingChoice;
  const choice=pending?{
    actorId:pending.actorId,prompt:pending.prompt,choiceVersion:s.choiceVersion,
    options:pending.options.map(o=>({
      id:o.id,label:o.label,
      action:action("choose",pending.actorId,{
        optionId:o.id,choiceVersion:s.choiceVersion,
      }),
    })),
  }:null;
  const controls={
    phase:s.phase,window:s.window??null,turn:s.turn,activePlayerId,choice,
    actions:[],market:[],discardBuys:[],specialRerolls:[],
    dice:{
      faces:[...s.dice],held:[...s.held],rollCount:s.rollCount,
      maxRolls:s.maxRolls,tokensSpent:s.tokensSpent,
    },
    players,
  };

  const ready=!pending&&s.phase!=="finished"&&alive(active);
  const buy=ready&&s.phase==="buy";
  const roll=ready&&s.phase==="roll";
  const buyAllowed=id=>marketAllowed(s,id);
  controls.market=s.market.map((id,slot)=>{
    const info=cardFor(id);
    const canBuy=id!==null&&buy&&buyAllowed(id)&&active.energy>=info.cost;
    if(canBuy){
      controls.actions.push({
        id:`buy:market:${slot}`,kind:"buy",label:`Buy ${info.name}`,actorId:activePlayerId,
        source:"market",slot,cardId:id,cost:info.cost,
        // Market slots refill immediately. Binding the expected identity
        // prevents a delayed/double-submitted click from buying the new card.
        action:action("buy",activePlayerId,{
          slot,expectedCardId:id,expectedTurn:s.turn,
          expectedBoughtCount:s.turnData.bought,
        }),
      });
    }
    return {slot,...info,canBuy};
  });

  if(buy&&active.keeps.includes(ALPHA)){
    for(const id of s.discardPile){
      const info=cardFor(id);
      if(info.type==="event"||!buyAllowed(id))continue;
      const cost=Math.max(0,info.cost-2);
      if(active.energy<cost)continue;
      const payload=action("buy",activePlayerId,{
        slot:{zone:"discard",cardId:id},expectedCardId:id,
        expectedTurn:s.turn,expectedBoughtCount:s.turnData.bought,
      });
      controls.discardBuys.push({
        cardId:id,name:info.name,type:info.type,cost,action:payload,
      });
      controls.actions.push({
        id:`buy:discard:${id}`,kind:"buy",label:`Buy discarded ${info.name}`,
        actorId:activePlayerId,source:"discard",cardId:id,cost,action:payload,
      });
    }
  }

  if(roll){
    if(s.rollCount<s.maxRolls)controls.actions.push({
      id:"roll",kind:"roll",label:s.rollCount===0?"Roll dice":"Reroll dice",
      actorId:activePlayerId,action:action("roll",activePlayerId),
    });
    if(s.rollCount>0&&s.rollCount<s.maxRolls){
      s.dice.forEach((face,index)=>{
        controls.actions.push({
          id:`hold:${index}`,kind:"hold",
          label:`${s.held[index]?"Release":"Hold"} die ${index+1}`,
          actorId:activePlayerId,index,face,held:s.held[index],
          action:action("hold",activePlayerId,{index}),
        });
      });
    }
    if(s.rollCount===0&&active.diceTokens>0&&s.tokensSpent<2){
      const remaining=Math.min(active.diceTokens,2-s.tokensSpent,8-s.dice.length);
      for(let amount=1;amount<=remaining;amount++)controls.actions.push({
        id:`token:${amount}`,kind:"spendDiceTokens",
        label:`Spend ${amount} Dice Token${amount===1?"":"s"}`,
        actorId:activePlayerId,amount,
        action:action("spendDiceTokens",activePlayerId,{amount}),
      });
    }
    if(s.rollCount>0)controls.actions.push({
      id:"resolve-roll",kind:"resolveRoll",label:"Resolve Roll",
      actorId:activePlayerId,action:action("resolveRoll",activePlayerId),
    });
    for(const offer of availableSpecialRerolls(s)){
      const metadata={
        cardId:offer.cardId,name:labelFor(offer.cardId),
        eligibleIndices:[...offer.indices],allMatching:Boolean(offer.allMatching),
        selection:{
          mode:offer.allMatching?"all":"subset",
          eligibleIndices:[...offer.indices],
          minSelected:offer.allMatching?offer.indices.length:1,
          maxSelected:offer.indices.length,
        },
        action:action("specialReroll",activePlayerId,{
          cardId:offer.cardId,indices:[...offer.indices],
        }),
      };
      controls.specialRerolls.push(metadata);
      controls.actions.push({
        id:`special-reroll:${offer.cardId}`,kind:"specialReroll",
        label:`Special reroll: ${metadata.name}`,actorId:activePlayerId,...metadata,
      });
    }
  }

  if(buy){
    if(active.energy>=2&&s.market.some(id=>id&&getCard(id)?.type!=="event")){
      controls.actions.push({
        id:"sweep",kind:"sweep",label:"Sweep market (2 Energy)",
        actorId:activePlayerId,action:action("sweep",activePlayerId),
      });
    }
    controls.actions.push({
      id:"end-turn",kind:"endTurn",label:"End turn",
      actorId:activePlayerId,action:action("endTurn",activePlayerId,{takeEnergy:true}),
    });
    if(s.turnData.bought===0)controls.actions.push({
      id:"end-turn-no-energy",kind:"endTurn",label:"End turn without bonus Energy",
      actorId:activePlayerId,action:action("endTurn",activePlayerId,{takeEnergy:false}),
    });
  }

  // All living seats may manually activate eligible Evolutions in any open
  // Roll/Buy window, regardless of whose turn it is. The actor on the payload
  // is the owner, never the active seat.
  if(ready&&["roll","buy"].includes(s.phase)){
    for(const p of s.players.filter(alive)){
      for(const cardId of p.evolution.hand){
        if(!canActivateEvolution(s,p,cardId))continue;
        controls.actions.push({
          id:`evolution:${p.id}:${cardId}`,kind:"activateEvolution",
          label:`Activate ${labelFor(cardId)}`,actorId:p.id,cardId,
          offTurn:p.id!==activePlayerId,
          action:action("activateEvolution",p.id,{cardId}),
        });
      }
    }
  }
  return controls;
}
