import {active,living,has} from "./model.mjs";

/** Renderer/bot affordances. The engine's specialReroll validates again. */
export function availableSpecialRerolls(s){
  const p=active(s);
  if(s.pendingChoice||s.phase!=="roll"||s.rollCount<1||s.roll!==null||!living(p))return [];
  const indices=face=>s.dice.flatMap((f,i)=>f===face?[i]:[]);
  const options=[];
  const add=(cardId,face,allMatching=false)=>{
    const selected=indices(face);
    if(selected.length)options.push({cardId,indices:selected,allMatching});
  };
  if(has(p,"energy-pep-song"))add("energy-pep-song","claw");
  if(s.market.includes("event-aggravating-drones"))add("event-aggravating-drones","energy");
  if(has(p,"evo-mothra-shobijin")&&!s.turnData.shobijinUsed)
    add("evo-mothra-shobijin","claw",true);
  return options;
}
