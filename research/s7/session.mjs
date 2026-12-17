/**
 * S7 presentation boundary. No duplicated game rules or mutable engine state.
 * Both the 3D table and future renderers consume the same S6 public API.
 */
import {S6Game,CATALOG,getCard,validateS5State} from "../s5/engine.mjs";
export {validateS5State};

export function cardView(id){
  const card=getCard(id);
  if(!card)return null;
  return Object.freeze({
    id:card.id,name:card.name,type:card.type,deck:card.deck,monster:card.monster,
    kind:card.type+" / "+(card.deck==="evolution"?"Evolution":"Power"),
    cost:card.cost,description:card.effect_paraphrase??"",
    native:card.native,preview:"assets/card-scans/s7/previews/"+card.id+".webp",derived4k:card.derived4k,
    ratio:card.type==="event"?1029/736:card.deck==="evolution"?820/827:736/1029,
  });
}
export const CARD_VIEWS=Object.freeze(Object.fromEntries([...CATALOG.keys()].map(id=>[id,cardView(id)])));

/** Explicit reset only. Invalid engine actions leave the committed state intact. */
export function createSession({playerCount=3,scenario="guided",random=Math.random,
  shuffleDecks=true,monsterIds=null,snapshot=null,powerDeck=null,evolutionDecks=null,healthCap=10,
  firstPlayerMode="seat_order",twoPlayerTokyoEnergy=true}={}){
  const options={playerCount,scenario,random,shuffleDecks,monsterIds,powerDeck,evolutionDecks,
    healthCap,firstPlayerMode,twoPlayerTokyoEnergy};
  let game=new S6Game({...options,snapshot});
  return Object.freeze({
    get snapshot(){return game.snapshot;},
    get activeId(){return game.activeId;},
    dispatch(action){return game.dispatch(action);},
    reset(){game=new S6Game(options);return game.snapshot;},
  });
}
