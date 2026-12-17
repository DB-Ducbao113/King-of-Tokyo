/**
 * One-click cinematic house setup.
 *
 * The user selected one fixed presentation/rules configuration. Avoid a
 * succession of technical setup dialogs by assigning one shuffled starting
 * Evolution to each Monster through the public, versioned S6 choice API.
 * Later strategic decisions (including Three Hearts, defense and card hooks)
 * remain explicit player actions. Never silently select another player's
 * optional reaction.
 */
export function autoAssignStartingEvolution(session){
  let count=0;
  for(let step=0;step<8;step++){
    const s=session.snapshot;
    const c=s.pendingChoice;
    if(!c||s.phase!=="setup"||c.prompt!=="Choose starting Evolution")break;
    if(!s.players.some(p=>p.id===c.actorId&&p.alive&&p.hp>0))
      throw new Error("Invalid starting Evolution actor");
    const option=c.options.at(-1);
    if(!option)throw new Error("Missing starting Evolution option");
    session.dispatch({type:"choose",actorId:c.actorId,
      choiceVersion:s.choiceVersion,optionId:option.id});
    count++;
  }
  return count;
}

/** Automatically execute the rulebook's six-dice Smash contest so users
 * do not have to acknowledge another technical setup dialog. Every roll is
 * still a committed, audited S6 action; tied leaders enter another round.
 * The safety cap detects defective/deterministically constant RNG instead
 * of silently overriding a real tie with seat order.
 */
export function autoResolveFirstPlayerContest(session){
  for(let step=0;step<96;step++){
    const state=session.snapshot;
    if(state.phase!=="first_player")return step;
    const contest=state.firstPlayerContest;
    const actorId=contest?.contenders?.[contest.rolls?.length??0];
    if(!actorId||!state.players?.some(p=>p.id===actorId))
      throw new Error("Invalid Smash contest participant");
    session.dispatch({type:"rollForFirst",actorId});
  }
  if(session.snapshot.phase==="first_player")
    throw new Error("Smash contest exceeded 96 rolls; verify the random source");
  return 96;
}

/** A one-option continuation is not a strategic choice.
 * The fixed group order below is the accepted Cinematic house variant. All
 * resolution goes through S6, so card interrupts and score updates still run.
 */
const FACE_ORDER=Object.freeze(["1","2","3","energy","heart","claw"]);
export function advanceRoutineChoices(session,{autoDiceGroups=true}={}){
  let count=0;
  for(let step=0;step<32;step++){
    const s=session.snapshot,c=s.pendingChoice;
    if(!c)break;
    let option=null;
    if(c.options.length===1)option=c.options[0];
    else if(autoDiceGroups&&c.prompt==="Choose which remaining dice results to resolve")
      option=FACE_ORDER.map(id=>c.options.find(o=>o.id===id)).find(Boolean);
    if(!option)break;
    // A dead player can still own a forced Rebirth/defense continuation. The
    // actor must exist, but life status must never replace the S6 choice rule.
    if(!s.players?.some(p=>p.id===c.actorId))
      throw new Error("Pending choice actor does not exist");
    session.dispatch({type:"choose",actorId:c.actorId,
      choiceVersion:s.choiceVersion,optionId:option.id});
    count++;
  }
  const remaining=session.snapshot.pendingChoice;
  if(count===32&&remaining&&(
    remaining.options.length===1||
    remaining.prompt==="Choose which remaining dice results to resolve"))
    throw new Error("Routine choice safety cap reached");
  return count;
}
