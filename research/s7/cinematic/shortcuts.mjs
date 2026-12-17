/** Keyboard routing is a presentation concern. Never invent a game action,
 * choose for a different player, or accept a held key as repeated input. */
export function shortcutIntent(event,{phase,blocked,modal,editing,nativeButton,marketOpen,peekOpen,focusCard}={}){
  if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.isComposing)return null;
  const key=String(event.key??"").toLowerCase();
  if(modal||editing)return null;
  const direction={
    arrowleft:"left",arrowright:"right",arrowup:"up",arrowdown:"down",
    a:"left",d:"right",w:"up",s:"down",
  }[key];
  // WASD is a spatial cluster throughout every phase, including Roll.
  // Resolve belongs to Q/Enter so an ordinary camera move cannot commit dice.
  // Held navigation repeats safely, whereas repeated game actions never do.
  if(direction)return "camera:"+(event.shiftKey?"orbit-":"pan-")+direction;
  if(["=","+","add","x"].includes(key))return "camera:zoom-in";
  if(["-","_","subtract","z"].includes(key))return "camera:zoom-out";
  // Some keyboard layouts report Shift+/ as '/' instead of '?'.
  const help=key==="?"||(key==="/"&&event.shiftKey);
  if(event.repeat||event.shiftKey&&!help)return null;
  // Read-only camera navigation is safe during a required card reaction.
  // Game actions must still wait for that reaction's actor/versioned choice.
  if(key==="v")return "viewToggle";
  if(key==="t")return "table";
  if(key==="0")return "table";
  if(key==="m")return "marketCamera";
  if(key==="escape")return "dismiss";
  // F flips the currently selected PHYSICAL card; this is purely visual,
  // legal even while the scene has a pending tactical decision.
  if(key==="f")return "flipSelected";
  if(blocked)return null;
  if(help)return "settingsButton";
  if(key==="c")return "ownedCardsButton";
  if(key==="l")return "feedbackLogButton";
  // Dice keys always win in Roll, even if the mouse opened the market panel.
  if(phase==="roll"&&/^[1-8]$/.test(key))return "die:"+(Number(key)-1);
  // One key selects one market slot in Buy. No intermediary menu is needed.
  if(phase==="buy"&&/^[1-3]$/.test(key))return "market:"+(Number(key)-1);
  if(key==="i"&&peekOpen)return "inspectSelected";
  // A focused physical market card is displayed in WebGL, not a popup.
  // Buy must stay available even while the legacy metadata peek is hidden.
  if(key==="b"&&phase==="buy"&&(peekOpen||focusCard))return "buySelected";
  if(key==="g")return "equipButton";
  if(phase==="roll"){
    if(key==="r"||(key===" "&&!nativeButton))return "rollButton";
    if(key==="q"||(key==="enter"&&!nativeButton))return "resolveButton";
    if(key==="k")return "diceTokenButton";
    if(key==="j")return "specialRerollButton";
  }
  if(phase==="buy"&&key==="e")return "endTurnButton";
  return null;
}
