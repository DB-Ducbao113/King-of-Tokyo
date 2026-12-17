/**
 * S7 presentation-only HUD.
 *
 * Contract:
 *   createHud({getState,dispatch,selectCard,getSelection,onReset,onCamera,onCameraAdjust,onStyle})
 *       -> {render(state),bind(),inspect(id)}
 *
 * Scene owns the 3D table and calls render after every state/selection change.
 * This module never mutates S6 snapshots or invents an engine action. It binds
 * to the S7 action projection. The cinematic DOM keeps the previous action
 * IDs while replacing side inspectors with an on-demand market peek, a narrow
 * resource rail, a contextual command dock, and collection/settings drawers.
 */
import {cardView as sourceCardView,CARD_VIEWS} from "../session.mjs";
import {resolveVisualAssetPath,qaCardVisualPath,QA_PACK_ID} from "../../../visual-packs/selector.mjs";
import {neutralSeatLabel,neutralCardLabel,neutralFeedbackEvent} from "../../../content-packs/registry.mjs";
import {buildControls} from "../actions.mjs";
import {shortcutIntent} from "./shortcuts.mjs";
import {nextCameraView} from "./camera-cycle.mjs";
import {describeCommittedEvents,describeLoggedHistory,describeNewPublicEvents,selectVisibleFeedback} from "./feedback.mjs";
import {showChoicePrompt,showChoiceOption} from "./choice-copy.mjs";
import {
  localizedCard,getLanguage,localizeDocument,localizeDisplayText,
} from "./i18n/locale.mjs";

// Cards are localized only at the presentation boundary. The S6 engine,
// actions, print assets, and canonical source card descriptors stay English.
const cardView=id=>{
  const source=localizedCard(sourceCardView(id));
  if(!source||typeof document==="undefined"||
      document.body?.dataset.visualPack!==QA_PACK_ID)return source;
  const index=qaCardNumbers.get(id);
  const name=neutralCardLabel(index,{pack:QA_PACK_ID,language:getLanguage()});
  return name?{...source,name}:source;
};

const $=id=>document.getElementById(id);
const FIRST_FACE=Object.freeze({
  claw:"SMASH",heart:"HEART",energy:"ENERGY","1":"1","2":"2","3":"3",
});
const qaCardNumbers=new Map(Object.keys(CARD_VIEWS).sort().map((id,i)=>[id,i+1]));
const imagePath=path=>{
  if(!path)return "";
  let asset=path.replace(/^\/+/, "");
  if(typeof document!=="undefined"&&document.body?.dataset.visualPack===QA_PACK_ID){
    // All localized English/Vietnamese scan variants (including Evolution
    // choice thumbnails) use the same S6 card ID basename. The previous QA
    // mapping only caught /s7/previews/, leaking printed 2026 artwork when
    // opening a translated Evolution decision.
    const card=asset.startsWith("assets/card-scans/")?
      asset.match(/\/([a-z0-9-]+)\.(?:webp|png|jpg)$/i):null;
    asset=card&&qaCardNumbers.has(card[1])?
      qaCardVisualPath(qaCardNumbers.get(card[1])):
      resolveVisualAssetPath(asset,QA_PACK_ID);
  }
  return new URL("../../../"+asset,import.meta.url).href;
};
const text=(id,value)=>{const el=$(id);if(el)el.textContent=String(value??"");};
const button=(label,attributes={})=>{
  const el=document.createElement("button");
  el.type="button";el.textContent=label;
  for(const [key,value] of Object.entries(attributes)){
    if(key==="disabled")el.disabled=Boolean(value);
    else if(value!==null&&value!==undefined)el.setAttribute(key,String(value));
  }
  return el;
};
const paragraph=(value,className="")=>{
  const el=document.createElement("p");
  el.textContent=value;if(className)el.className=className;
  return el;
};
const title=(value,tag="h3")=>{
  const el=document.createElement(tag);el.textContent=value;return el;
};
const displayName=(s,id)=>neutralSeatLabel(s,id,{
  language:getLanguage(),
  pack:typeof document!=="undefined"?document.body?.dataset.visualPack:null,
});
const isLive=p=>Boolean(p?.alive&&p.hp>0);
const hasHand=s=>s.players.some(p=>p.evolution?.hand?.length);
const choiceSource=prompt=>Object.values(CARD_VIEWS).find(card=>
  prompt===card.name||prompt.startsWith(card.name+":")||prompt==="Activate "+card.name+"?");
const choiceKey=(s,choice)=>JSON.stringify([s.turn,choice.actorId,choice.choiceVersion,
  choice.prompt,choice.options.map(o=>o.id)]);

export function createHud({
  getState,dispatch,selectCard,getSelection,onFlipCard,onReset,onCamera,onCameraAdjust,onStyle,
  onInspectMonster,onFocusCard,
}={}){
  for(const [name,fn] of Object.entries({getState,dispatch,selectCard,getSelection})){
    if(typeof fn!=="function")throw new TypeError("S7 HUD requires "+name+"()");
  }
  let bound=false;
  let current=null;
  let controls=null;
  let specialId=null;
  let specialSelected=new Set();
  let collectionMode="owned";
  let collectionSearch="";
  let settingsPage="match";
  let choiceSignature=null;
  let previousBuyTurn=null;
  let noticeId=0;
  let peekOpen=false;
  let feedbackHistory=[];
  let lastPublicEventSeq=null;
  let feedbackVersion=0;
  let feedbackTimer=null;
  let quickPanel=null;
  let actionInFlight=false;
  let lastCommittedAction=null;
  let peekReturnFocus=null;
  let inspectReturnFocus=null;
  let choicePointer=null;
  let lastPlayerResources=null;
  const recentPlayerCues=new Map();
  function setQuickPanel(panel=null){
    quickPanel=panel;
    for(const [key,body,toggle] of [["view","viewControls","viewToggle"],["market","marketQuick","marketToggle"]]){
      $(body).hidden=panel!==key;$(toggle).setAttribute("aria-expanded",String(panel===key));
    }
  }
  function showSelection(){
    // The selected physical card is inspected by a direct frontal camera
    // close-up. Never spawn the separate thumbnail/text inspector on pick.
    peekOpen=false;
    setQuickPanel(null);
    render(getState());
  }
  function makeFeedbackHost(){
    if($("gameFeedback"))return;
    const root=document.createElement("section");
    root.id="gameFeedback";root.className="game-feedback";
    root.setAttribute("aria-label","Thông báo kết quả lượt chơi");
    const lines=document.createElement("div");
    lines.id="feedbackLines";lines.className="feedback-list";
    lines.setAttribute("role","status");lines.setAttribute("aria-live","polite");
    const open=button("LỊCH SỬ",{"id":"feedbackLogButton","class":"feedback-log-button",
      "aria-expanded":"false","aria-controls":"feedbackLogPanel",
      "title":"Xem sự kiện trong ván"});
    root.append(lines,open);
    const panel=document.createElement("aside");
    panel.id="feedbackLogPanel";panel.className="feedback-log-panel";panel.hidden=true;
    panel.setAttribute("aria-label","Nhật ký sự kiện trận đấu");
    const header=document.createElement("header");
    header.append(title("DIỄN BIẾN VÁN CHƠI","strong"),
      button("×",{"id":"feedbackClose","class":"feedback-close","aria-label":"Đóng nhật ký"}));
    const history=document.createElement("ol");
    history.id="feedbackEntries";history.className="feedback-entries";
    panel.append(header,history);
    document.querySelector("#gameHud").append(root,panel);
    open.addEventListener("click",()=>toggleFeedbackLog(panel.hidden));
    panel.querySelector("#feedbackClose").addEventListener("click",()=>toggleFeedbackLog(false));
  }
  function toggleFeedbackLog(open){
    const panel=$("feedbackLogPanel");
    if(!panel)return;
    panel.hidden=!open;
    $("feedbackLogButton").setAttribute("aria-expanded",String(open));
    if(open){
      renderFeedbackHistory();
      $("feedbackClose").focus();
    }else $("feedbackLogButton").focus();
  }
  function renderFeedbackHistory(){
    const list=$("feedbackEntries");
    if(!list)return;
    const fragment=document.createDocumentFragment();
    for(const e of [...feedbackHistory].reverse()){
      const item=document.createElement("li");
      item.className="feedback-entry";
      item.dataset.kind=e.kind;
      if(Number.isSafeInteger(e.sequence))item.dataset.sequence=String(e.sequence);
      const head=document.createElement("strong");head.textContent=e.title;
      const detail=document.createElement("small");
      detail.textContent=e.detail+" · Lượt "+e.turn;
      item.append(head,detail);fragment.append(item);
    }
    list.replaceChildren(fragment);
    localizeDocument();
  }
  function resetFeedback(){
    feedbackHistory=[];feedbackVersion++;
    lastPublicEventSeq=null;
    if(feedbackTimer!==null)clearTimeout(feedbackTimer);
    feedbackTimer=null;
    const lines=$("feedbackLines");if(lines)lines.replaceChildren();
    if($("feedbackLogPanel"))toggleFeedbackLog(false);
    renderFeedbackHistory();
  }
  function restoreFeedback(state){
    // Reopening a signed local save or reconnecting to a room must not
    // clear all combat evidence from the HISTORY drawer. Restored
    // receipts are read-only; do not replay visual toasts or S6 actions.
    resetFeedback();
    feedbackHistory=describeLoggedHistory(state,{limit:60}).map(e=>
      neutralFeedbackEvent(e,state,{
        pack:document.body.dataset.visualPack,language:getLanguage(),
      }));
    if(state?.publicTimeline?.schema===1)
      lastPublicEventSeq=state.publicTimeline.lastSeq;
    renderFeedbackHistory();
    const control=$("feedbackLogButton");
    if(control){
      control.title=feedbackHistory.length?
        "Lịch sử đã khôi phục · "+feedbackHistory.length+" diễn biến":"Lịch sử trận đấu";
      control.setAttribute("aria-label",feedbackHistory.length?
        "Mở lịch sử "+feedbackHistory.length+" sự kiện đã lưu":
        "Mở lịch sử sự kiện trận đấu");
    }
    return feedbackHistory.length;
  }
  function pushFeedback(before,state){
    if(state?.publicTimeline?.schema===1){
      // A fresh tab after room attachment restores the full timeline; an
      // existing tab may receive repeated revisions on SSE or POST retries.
      if(lastPublicEventSeq===null||lastPublicEventSeq>state.publicTimeline.lastSeq){
        restoreFeedback(state);
        return [];
      }
    }
    const decoded=state?.publicTimeline?.schema===1?
      describeNewPublicEvents(state,{afterSeq:lastPublicEventSeq}):
      describeCommittedEvents(before,state);
    if(state?.publicTimeline?.schema===1)
      lastPublicEventSeq=state.publicTimeline.lastSeq;
    const events=decoded.map(e=>neutralFeedbackEvent(e,state,{
      pack:document.body.dataset.visualPack,language:getLanguage(),
    }));
    if(!events.length)return [];
    feedbackHistory.push(...events);
    if(feedbackHistory.length>60)feedbackHistory=feedbackHistory.slice(-60);
    if($("feedbackLogPanel")&&!$("feedbackLogPanel").hidden)
      renderFeedbackHistory();
    // Keep the board clear while giving every participant of a multi-target
    // hit an immediate readable consequence. The full ungrouped log remains
    // available from LỊCH SỬ; no S6 state or rule is modified.
    const visible=selectVisibleFeedback(events,2);
    const lines=$("feedbackLines");
    if(lines){
      const fragment=document.createDocumentFragment();
      for(const e of visible){
        const el=document.createElement("div");el.className="feedback-line";
        el.dataset.kind=e.kind;
        if(e.grouped)el.dataset.grouped="true";
        const head=document.createElement("strong");head.textContent=e.title;
        const sub=document.createElement("small");sub.textContent=e.detail;
        el.append(head,sub);fragment.append(el);
      }
      lines.replaceChildren(fragment);
      localizeDocument();
    }
    const version=++feedbackVersion;
    if(feedbackTimer!==null)clearTimeout(feedbackTimer);
    feedbackTimer=setTimeout(()=>{
      if(feedbackVersion===version&&$("feedbackLines"))$("feedbackLines").replaceChildren();
    },4800);
    return events;
  }

  const active=s=>s.players[s.activeIndex];
  const canPlay=s=>s.phase!=="finished"&&!s.pendingChoice;
  const projection=s=>s===current&&controls?controls:buildControls(s);
  const actionById=id=>controls?.actions.find(a=>a.id===id)?.action??null;
  const specialOptions=s=>projection(s).specialRerolls.map(o=>({
    cardId:o.cardId,indices:o.eligibleIndices,allMatching:o.allMatching,
    action:o.action,
  }));
  const evolutionEligible=(s,p,id)=>projection(s).actions.some(a=>
    a.kind==="activateEvolution"&&a.actorId===p.id&&a.cardId===id);
  const selectedCard=(s)=>{
    const selection=getSelection()??{};
    const slot=Number.isInteger(selection.slot)&&selection.slot>=0&&selection.slot<3?
      selection.slot:null;
    if(slot!==null)return {id:s.market[slot]??null,slot};
    if(selection.id&&cardView(selection.id))return {id:selection.id,slot:null};
    const first=s.market.findIndex(Boolean);
    return {id:first<0?null:s.market[first],slot:first<0?null:first};
  };

  function notice(message){
    const el=$("notice");if(!el)return;
    el.textContent=String(message);el.hidden=false;
    localizeDocument();
    const sequence=++noticeId;
    window.setTimeout(()=>{if(sequence===noticeId)el.hidden=true;},4000);
  }
  const close=id=>{const el=$(id);if(el?.open)el.close();};
  const actionSignature=(s,action)=>JSON.stringify({
    turn:s.turn,phase:s.phase,actorId:action.actorId,
    action,cardId:action.type==="buy"&&Number.isInteger(action.slot)?
      s.market[action.slot]:null,
  });
  function isLegalAction(s,action){
    if(!action||typeof action!=="object")return false;
    if(window.__s7OnlineClient&&!window.__s7OnlineClient.canAct(action))return false;
    const live=buildControls(s);
    if(action.type==="choose")return Boolean(live.choice&&
      live.choice.actorId===action.actorId&&
      live.choice.choiceVersion===action.choiceVersion&&
      live.choice.options.some(option=>option.id===action.optionId));
    if(action.type==="specialReroll"){
      const offer=live.specialRerolls.find(o=>o.cardId===action.cardId&&
        o.action.actorId===action.actorId);
      return Boolean(offer&&Array.isArray(action.indices)&&action.indices.length&&
        new Set(action.indices).size===action.indices.length&&
        action.indices.every(index=>offer.eligibleIndices.includes(index))&&
        (!offer.allMatching||action.indices.length===offer.eligibleIndices.length));
    }
    if(action.type==="endTurn")return Boolean(typeof action.takeEnergy==="boolean"&&
      live.actions.some(item=>item.id==="end-turn"&&
        item.actorId===action.actorId));
    return live.actions.some(item=>JSON.stringify(item.action)===JSON.stringify(action));
  }
  function invoke(action,{closeDialog=null}={}){
    if(actionInFlight)return null;
    const before=getState();
    if(!isLegalAction(before,action)){
      notice("Hành động không còn hợp lệ");
      render(before);
      return null;
    }
    const signature=actionSignature(before,action);
    const now=Date.now();
    // Two taps on the same button should never spend two Dice Tokens, buy
    // another replacement market card, or undo a held die accidentally.
    if(lastCommittedAction?.signature===signature&&
        now-lastCommittedAction.at<350)return null;
    actionInFlight=true;
    let asyncPending=false;
    try{
      const result=dispatch(action);
      lastCommittedAction={signature,at:now};
      peekOpen=false;setQuickPanel(null);
      if(closeDialog)close(closeDialog);
      if(result&&typeof result.then==="function"){
        asyncPending=true;
        return result.catch(error=>{
          notice(error instanceof Error?error.message:String(error));
          return null;
        }).finally(()=>{
          actionInFlight=false;render(getState());
        });
      }
      render(getState());
      return result;
    }catch(error){
      notice(error instanceof Error?error.message:String(error));
      render(getState());
      return null;
    }finally{if(!asyncPending)actionInFlight=false;}
  }
  function selectMarketSlot(slot,{keyboard=false}={}){
    const s=getState();
    if(!Number.isInteger(slot)||slot<0||slot>=3||!s.market[slot]){
      notice("Ô chợ "+(slot+1)+" đang trống");
      return false;
    }
    if(s.pendingChoice){notice("Hoàn tất phản ứng thẻ trước");return false;}
    peekReturnFocus=keyboard?$("marketToggle"):document.activeElement;
    selectCard(s.market[slot],slot);
    showSelection();
    if(s.phase==="buy"&&!projection(s).market[slot]?.canBuy)
      notice("Chưa đủ Energy hoặc chưa thể mua thẻ này");
    return true;
  }
  function dismissPeek(){
    const wasOpen=peekOpen||quickPanel!==null;
    peekOpen=false;
    setQuickPanel(null);
    render(getState());
    if(wasOpen){
      const target=peekReturnFocus?.getClientRects().length?
        peekReturnFocus:$("marketToggle");
      target?.focus({preventScroll:true});
    }
    return wasOpen;
  }
  function inspect(id){
    // Legacy API and any future choice-link preview also obey the physical
    // asset contract. No 4032px image modal or HTML viewer can be launched.
    return Boolean(typeof onFocusCard==="function"&&onFocusCard(id));
  }

  /** Physical cards use their actual table mesh and direct frontal camera.
   * Catalog-only entries have no live mesh; reveal rule text inline instead
   * of opening a second 4032px image modal or fabricating a card on the table. */
  function inspectInSceneOrList(id,origin){
    if(typeof onFocusCard==="function"&&onFocusCard(id)){
      for(const dialogId of ["ownedDialog","evolutionDialog"]){
        if($(dialogId)?.open)close(dialogId);
      }
      return true;
    }
    const row=origin?.closest?.(".s7-card-row");
    if(!row)return false;
    const existing=row.querySelector(".s7-card-inline-rule");
    if(existing){existing.remove();origin.setAttribute("aria-expanded","false");return true;}
    const meta=cardView(id);
    if(!meta)return false;
    const copy=paragraph(meta.description||"Không có mô tả dạng chữ trên thẻ in.",
      "s7-card-inline-rule");
    copy.setAttribute("lang",getLanguage());
    row.append(copy);
    origin.setAttribute("aria-expanded","true");
    return true;
  }

  function renderPlayers(s){
    const host=$("playerHud");
    const fragment=document.createDocumentFragment();
    const now=performance.now();
    const comparable=lastPlayerResources&&s.turn>=lastPlayerResources.turn&&
      lastPlayerResources.ids===s.players.map(p=>p.id).join("|");
    if(!comparable)recentPlayerCues.clear();
    s.players.forEach((p,i)=>{
      const row=document.createElement("button");
      row.type="button";
      row.dataset.monsterId=p.id;
      row.title="Xem mô hình 3D "+displayName(s,p.id);
      row.setAttribute("aria-label","Xem mô hình 3D "+displayName(s,p.id));
      row.className="player-entry"+(i===s.activeIndex?" active":"")+
        (!isLive(p)?" is-out":"");
      if(comparable){
        const previous=lastPlayerResources.players[i];
        const effect=p.hp<previous.hp?"s7-damaged":
          p.hp>previous.hp?"s7-healed":
          p.vp>previous.vp?"s7-vp-gained":
          p.energy>previous.energy?"s7-energy-gained":
          i===s.activeIndex&&lastPlayerResources.actor!==p.id?
            "s7-turn-entered":null;
        if(effect)recentPlayerCues.set(p.id,{effect,until:now+1300});
      }
      // A committed attack can trigger multiple HUD renders for one event.
      // Retain the player-specific cue for its short lifetime instead of
      // accidentally removing it when subsequent frames recreate the row.
      const cue=recentPlayerCues.get(p.id);
      if(cue?.until>now)row.classList.add(cue.effect);
      else recentPlayerCues.delete(p.id);
      const head=document.createElement("strong");
      head.textContent=displayName(s,p.id).toUpperCase();
      head.title=displayName(s,p.id);
      const stats=document.createElement("div");
      stats.className="s7-resource-stats";
      for(const [symbol,amount,resource] of [
        ["♥",p.hp,"Health"],["★",p.vp,"Victory Points"],
        ["ϟ",p.energy,"Energy"],["⬡",p.diceTokens,"Dice Tokens"],
      ]){
        const item=document.createElement("span");
        item.className="s7-stat";item.title=resource+": "+amount;
        item.dataset.resource=resource;
        const mark=document.createElement("i");
        mark.setAttribute("aria-hidden","true");mark.textContent=symbol;
        const value=document.createElement("b");value.textContent=String(amount);
        item.append(mark,value);
        stats.append(item);
      }
      const heading=document.createElement("div");
      heading.className="s7-player-heading";heading.append(head);
      if(p.tokyo){
        const place=document.createElement("span");
        place.className="s7-zone";place.textContent=p.tokyo==="city"?"CITY":"BAY";
        place.title=document.body.dataset.visualPack===QA_PACK_ID?
          ("ZONE "+p.tokyo):"Tokyo "+p.tokyo;
        heading.append(place);
      }
      row.append(heading,stats);
      fragment.append(row);
    });
    host.replaceChildren(fragment);
    lastPlayerResources={turn:s.turn,actor:s.players[s.activeIndex]?.id,
      ids:s.players.map(p=>p.id).join("|"),
      players:s.players.map(p=>({hp:p.hp,vp:p.vp,energy:p.energy}))};
    const activePlayer=active(s);
    text("activePlayerLabel",displayName(s,activePlayer.id).toUpperCase());
    text("activeResources","♥ "+activePlayer.hp+"   ★ "+activePlayer.vp+
      "   ϟ "+activePlayer.energy+"   ⬡ "+activePlayer.diceTokens);
    const health=$("activeHealthTrack"),fill=$("activeHealthFill");
    if(health){
      health.setAttribute("aria-valuenow",String(activePlayer.hp));
      health.setAttribute("aria-valuemax",String(s.healthCap));
    }
    if(fill)fill.style.width=Math.min(100,Math.max(0,
      activePlayer.hp/s.healthCap*100))+"%";
    text("playerCountLabel",String(s.players.length).padStart(2,"0"));
    document.body.dataset.players=String(s.players.length);
    document.body.dataset.expandedRoster=String(s.players.length>3);
    const select=$("playerCountSelect");
    if(select&&!$("settingsDialog")?.open&&document.activeElement!==select)
      select.value=String(s.players.length);
  }

  function renderDice(s){
    const host=$("diceControls");
    // The physical dice remain on the 3D table. The clickable miniature
    // strip exists only during the Roll phase, never as a second dashboard.
    // Before the first roll the 3D dice are already visible. Six empty
    // miniature slots add no information and needlessly enlarge the dock.
    host.hidden=!s.dice.length||s.phase!=="roll"||s.rollCount===0;
    const fragment=document.createDocumentFragment();
    const holdable=canPlay(s)&&s.phase==="roll"&&s.rollCount>0&&
      s.rollCount<s.maxRolls;
    s.dice.forEach((face,i)=>{
      const held=Boolean(s.held[i]),extra=i>=6;
      const b=button("",{"data-die":i,"data-action":"hold",
        "data-black":String(extra),"aria-pressed":String(held),
        "aria-label":"Xúc xắc "+(i+1)+" "+(face??"chưa tung")+
          (held?", đang giữ":", chưa giữ"),disabled:!holdable});
      if(face){
        const img=document.createElement("img");
        img.src=imagePath("assets/dice/godzilla-2026/"+(extra?"black":"wood")+
          "-"+face+".webp");
        img.alt=FIRST_FACE[face]??face;img.loading="lazy";
        img.onerror=()=>{img.replaceWith(title(face,"span"));};
        b.append(img);
      }else{
        const span=document.createElement("span");
        span.className="s7-face";span.textContent="–";b.append(span);
      }
      const number=document.createElement("span");
      number.className="s7-die-index";number.textContent=String(i+1);
      b.append(number);fragment.append(b);
    });
    host.replaceChildren(fragment);
    text("diceStage","ROLL "+s.rollCount+" / "+s.maxRolls);
    text("phaseText",s.phase.toUpperCase());
    const p=active(s),usable=canPlay(s)&&isLive(p);
    $("rollButton").disabled=!actionById("roll");
    $("resolveButton").disabled=!actionById("resolve-roll");
    $("rollButton").hidden=!actionById("roll");
    $("resolveButton").hidden=!actionById("resolve-roll");
    $("rollButton").firstChild.textContent=s.rollCount>0?"TUNG LẠI ":"TUNG ";
    const canSpend=Boolean(actionById("token:1"));
    $("diceTokenButton").disabled=!canSpend;
    $("diceTokenButton").hidden=!canSpend;
    text("diceTokenCount",p.diceTokens);
    $("specialRerollButton").disabled=specialOptions(s).length===0;
    $("specialRerollButton").hidden=specialOptions(s).length===0;
    const enoughHand=hasHand(s);
    $("equipButton").disabled=!enoughHand;
    $("equipButton").hidden=!enoughHand;
    $("endTurnButton").disabled=!actionById("end-turn");
    $("endTurnButton").hidden=!actionById("end-turn");
    $("refreshMarketButton").hidden=!actionById("sweep");
    const energy=$("endEnergyChoice");
    const canTake=s.phase==="buy"&&s.turnData.bought===0&&usable;
    if(s.phase==="buy"&&previousBuyTurn!==s.turn){
      energy.checked=true;
      previousBuyTurn=s.turn;
    }
    if(!canTake)energy.checked=false;
    energy.disabled=!canTake;
    energy.closest(".s7-end-energy").hidden=!canTake;
    text("hudStatus",s.phase==="finished"?
      (s.winnerId?"THẮNG · "+displayName(s,s.winnerId).toUpperCase():"TRẬN HÒA"):
      s.pendingChoice?"THẺ / PHẢN ỨNG":s.phase==="buy"?"MUA BÀI":
        s.phase==="roll"?"CHỌN XÚC XẮC":"ĐANG GIẢI QUYẾT");
    text("actionHint",s.phase==="finished"?
      (s.winnerId?"WINNER · "+displayName(s,s.winnerId):"TRẬN HÒA"):
      s.pendingChoice?"CHỌN HÀNH ĐỘNG":
      s.phase==="buy"?"MUA THẺ TRÊN BÀN":
      s.rollCount>0?"CHẠM XÚC XẮC ĐỂ GIỮ":"TUNG XÚC XẮC");
  }

  function renderSelection(s){
    const selection=selectedCard(s),meta=selection.id?cardView(selection.id):null;
    // Market refill and setup choice transitions must never pop open an
    // inspector. Only a person's explicit 3D pick or slot button opens it.
    $("marketPeek").hidden=!peekOpen||!meta;
    for(const b of $("slotIndex").querySelectorAll("[data-slot]")){
      const slot=Number(b.dataset.slot);
      b.disabled=!s.market[slot];
      b.setAttribute("aria-pressed",String(selection.slot===slot));
    }
    text("selectedNumber",selection.slot===null?"SỞ HỮU":
      String(selection.slot+1).padStart(2,"0")+" / 03");
    text("selectedName",meta?meta.name.toUpperCase():"HẾT THẺ");
    text("selectedKind",meta?meta.kind.toUpperCase():"MARKET");
    text("selectedCost",meta?.cost===null?"EVO":meta?.cost===undefined?"–":"ϟ "+meta.cost);
    text("selectedRule",meta?.description??"");
    $("selectedRule").title=meta?.description??"";
    const img=$("selectedArt");
    img.hidden=!meta||!peekOpen;
    if(meta&&peekOpen){
      const src=imagePath(meta.preview);
      if(img.getAttribute("src")!==src)img.src=src;
      img.alt="Thẻ "+meta.name+" in năm 2026";
      img.style.aspectRatio=String(meta.ratio??1);
    }else img.removeAttribute("src");
    const p=active(s);
    const purchasable=meta&&selection.slot!==null&&
      projection(s).market.find(item=>item.slot===selection.slot)?.canBuy;
    $("buySelected").disabled=!purchasable;
    $("buySelected").textContent=selection.slot===null?"ĐÃ CHỌN":"MUA THẺ";
    $("inspectSelected").disabled=!meta;
    $("flipSelected").disabled=!meta;
    $("flipSelected").textContent=onFlipCard?.("read")?"MẶT TRƯỚC":"LẬT 3D";
    $("refreshMarketButton").disabled=!actionById("sweep");
    $("ownedCardsButton").disabled=false;
    const owned=meta&&selection.slot===null;
    text("selectedCardActions",owned?"THẺ SỞ HỮU · XEM TRỰC DIỆN TRÊN BÀN 3D":"");
    renderDiscard(s);
  }

  function renderDiscard(s){
    const panel=$("discardBuyPanel"),host=$("discardMarket"),p=active(s);
    const enabled=p.keeps.includes("energy-alpha-scavenger");
    const entries=enabled?s.discardPile.filter(id=>cardView(id)?.deck==="energy"&&
      cardView(id)?.type!=="event"):[];
    panel.hidden=!entries.length;
    const mobileButton=$("discardBuyButton");
    mobileButton.hidden=!projection(s).discardBuys.length;
    mobileButton.disabled=!projection(s).discardBuys.length;
    if(!entries.length)close("discardBuyDialog");
    const makeList=()=>{
      const fragment=document.createDocumentFragment();
      entries.forEach(id=>{
        const card=cardView(id),price=Math.max(0,card.cost-2);
        const b=button(card.name,{"data-action":"discard-buy","data-card-id":id,
          "aria-label":"Mua "+card.name+" từ chồng bỏ, "+price+" Energy",
          disabled:!projection(s).discardBuys.some(o=>o.cardId===id)});
        const small=document.createElement("small");small.textContent="ϟ "+price;
        b.append(small);fragment.append(b);
      });
      return fragment;
    };
    host.replaceChildren(makeList());
    $("discardBuyList").replaceChildren(makeList());
  }

  function renderChoice(s){
    const dlg=$("decisionDialog"),pending=projection(s).choice;
    if(!pending){
      choiceSignature=null;
      choicePointer=null;
      if(dlg.open)dlg.close();
      return;
    }
    const signature=choiceKey(s,pending);
    const changed=choiceSignature!==signature;
    if(changed){
      choiceSignature=signature;
      const prompt=pending.prompt??"Chọn hành động";
      const starting=prompt==="Choose starting Evolution";
      const evolution=starting||prompt.startsWith("Three Hearts:");
      const source=choiceSource(prompt);
      text("decisionKind",evolution?"EVOLUTION":prompt.toLowerCase().includes("tokyo")?
        "TOKYO":"HIỆU ỨNG THẺ");
      text("decisionTitle",getLanguage()==="en"?prompt:showChoicePrompt(prompt));
      text("decisionDescription",getLanguage()==="en"?
        (pending.options.some(o=>cardView(o.id))?
          "Read both card effects completely before selecting. Only SELECT CARD commits the decision.":
          "Read the effect and every option before selecting. Only the named player may decide."):
        (pending.options.some(o=>cardView(o.id))?
          "Đọc đầy đủ hiệu ứng của cả hai thẻ trước khi chọn. Chỉ nút CHỌN THẺ mới xác nhận.":
          "Đọc hiệu ứng và mọi phương án trước khi chọn. Chỉ người chơi có tên trên được quyết định."));
      text("decisionActor",displayName(s,pending.actorId).toUpperCase());
      const fragment=document.createDocumentFragment();
      // Keep the source/rule above ALL actions: a compact scrollable tray
      // must never show a destructive BLOCK/ALLOW button before the effect
      // text that determines what that button means.
      if(source&&!pending.options.some(o=>o.id===source.id)){
        const detail=cardView(source.id);
        const explanation=paragraph(detail?.name+" · "+(detail?.description??""),
          "choice-source-inline");
        explanation.setAttribute("aria-label",getLanguage()==="vi"?
          "Hiệu ứng gốc của lựa chọn":"Source card effect for this choice");
        fragment.append(explanation);
      }
      pending.options.forEach(o=>{
        const b=button("",{"data-action":"choose",
          "data-option-id":o.id,"data-actor-id":pending.actorId,
          "data-choice-version":pending.choiceVersion});
        const card=cardView(o.id);
        if(card){
          const option=document.createElement("div");
          option.className="choice-card-option";
          const details=document.createElement("div");
          details.className="choice-card-details";
          b.textContent=getLanguage()==="en"?"SELECT CARD":"CHỌN THẺ";
          b.setAttribute("aria-label","Chọn thẻ "+card.name);
          const preview=document.createElement("img");
          preview.src=imagePath(card.preview);preview.alt="";preview.loading="lazy";
          preview.className="choice-card-preview";preview.width=48;preview.height=64;
          preview.onerror=()=>{preview.hidden=true;};
          details.append(preview);
          const content=document.createElement("span");
          content.className="choice-card-body";
          const name=document.createElement("span");
          name.className="choice-card-name";
          name.textContent=card.name;
          const description=document.createElement("small");
          description.className="choice-card-description";
          description.textContent=card.description?
            (getLanguage()==="vi"?"Hiệu ứng: ":"Effect: ")+card.description:
            "Xem bản in để đọc hiệu ứng.";
          content.append(name,description);
          details.append(content);
          // Both candidate cards are already fully described here. Opening
          // a second full-screen image modal to read them adds an unnecessary
          // step and obscures the competing strategic option.
          option.append(details,b);
          fragment.append(option);
          return;
        }
        const label=document.createElement("span");
        label.textContent=getLanguage()==="en"?o.label:
          showChoiceOption(o.label,{prompt,optionId:o.id,players:s.players});
        b.append(label);
        fragment.append(b);
      });
      $("decisionOptions").replaceChildren(fragment);
    }
    // Show a contextual command tray rather than a blocking technical modal.
    // The renderer stays interactive, but engine actions remain version/actor
    // guarded until the player handles an actual card effect.
    if(!dlg.open)dlg.show();
    // Consecutive mandatory decisions replace option nodes. Explicitly
    // restore focus to the new actor's choices, never behind a live modal.
    if(changed&&!$("cardDialog").open){
      // First focus the effect, not a commit button: Enter after a popup
      // opens must not silently pick its first option before it is read.
      dlg.scrollTop=0;
      $("decisionTitle").focus({preventScroll:true});
    }
  }

  function cardRow(id,{owner="",zone="",eligible=false,activatable=false}={}){
    const meta=cardView(id),row=document.createElement("div");
    if(!meta){
      // The server intentionally replaces rivals' Evolution hand with null
      // slots. Never pass those concealed IDs into a card inspector or
      // attempt to render their private card text, image or activation.
      row.className="s7-card-row s7-card-row-concealed";
      row.textContent=getLanguage()==="vi"?
        "Thẻ Evolution úp · không công khai":"Hidden Evolution card";
      return row;
    }
    row.className="s7-card-row";
    const img=document.createElement("img");
    img.src=imagePath(meta.preview);img.loading="lazy";img.alt="";
    const body=document.createElement("div");body.className="s7-card-desc";
    body.append(title(meta.name,"strong"));
    const short=document.createElement("small");
    short.textContent=(zone?zone.toUpperCase()+" · ":"")+meta.kind+
      (meta.cost===null?"":" · ϟ "+meta.cost);
    body.append(short);
    const actions=document.createElement("div");actions.className="s7-card-buttons";
    if(activatable)actions.append(button("DÙNG",{
      "data-action":"activate-evolution","data-card-id":id,
      "data-player-id":owner,disabled:!eligible,
      "aria-label":"Kích hoạt "+meta.name+" cho "+owner,
    }));
    actions.append(button("XEM",{"data-action":"inspect-card","data-card-id":id,
      "aria-expanded":"false","aria-label":"Xem thẻ "+meta.name+" trên bàn 3D hoặc đọc nội dung"}));
    row.append(img,body,actions);
    return row;
  }

  function renderEvolution(s){
    const host=$("evolutionActions"),fragment=document.createDocumentFragment();
    let found=false;
    for(const p of s.players){
      if(!p.evolution.hand.length)continue;
      found=true;fragment.append(title(p.name+" · HAND"));
      const hidden=p.evolution.hand.filter(id=>id===null).length;
      if(hidden)fragment.append(paragraph(hidden+" Evolution úp · "+
        (getLanguage()==="vi"?"chỉ chủ ghế được xem":"owner only"),
        "s7-hint"));
      for(const id of p.evolution.hand.filter(id=>typeof id==="string"&&cardView(id))){
        fragment.append(cardRow(id,{owner:p.id,zone:"hand",activatable:true,
          eligible:evolutionEligible(s,p,id)}));
      }
    }
    if(!found)fragment.append(paragraph("Chưa có Evolution trong tay.","s7-hint"));
    host.replaceChildren(fragment);
  }

  function renderCollection(s){
    const host=$("ownedCardsList"),fragment=document.createDocumentFragment();
    const term=collectionSearch.toLocaleLowerCase(getLanguage()).trim();
    const matches=id=>typeof id==="string"&&(!term||
      cardView(id)?.name.toLocaleLowerCase(getLanguage()).includes(term)||
      sourceCardView(id)?.name.toLocaleLowerCase("en").includes(term)||
      id.toLocaleLowerCase("vi").includes(term));
    let count=0;
    if(collectionMode==="all"){
      const all=Object.values(CARD_VIEWS).filter(c=>matches(c.id));
      fragment.append(title("PRINT CATALOG · "+all.length+" / "+Object.keys(CARD_VIEWS).length));
      all.forEach(meta=>{fragment.append(cardRow(meta.id,{zone:meta.deck}));count++;});
    }else if(collectionMode==="evolution"){
      for(const p of s.players){
        const hidden=p.evolution.hand.filter(id=>id===null).length;
        const cards=[
          ...p.evolution.hand.map(id=>({id,zone:"Evolution Hand",hand:true})),
          ...p.evolution.active.map(id=>({id,zone:"Evolution Active",hand:false})),
        ].filter(c=>matches(c.id));
        if(!cards.length&&!(hidden&&!term))continue;
        fragment.append(title(p.name+" · "+(cards.length+(!term?hidden:0))));
        if(hidden&&!term)fragment.append(paragraph(hidden+
          " Evolution úp · không công khai","s7-hint"));
        cards.forEach(c=>{
          fragment.append(cardRow(c.id,{owner:p.id,zone:c.zone,
            activatable:c.hand,eligible:c.hand&&evolutionEligible(s,p,c.id)}));
          count++;
        });
      }
    }else{
      for(const p of s.players){
        const hidden=p.evolution.hand.filter(id=>id===null).length;
        const cards=[
          ...p.keeps.map(id=>({id,zone:"Keep"})),
          ...p.evolution.hand.map(id=>({id,zone:"Evolution Hand"})),
          ...p.evolution.active.map(id=>({id,zone:"Evolution Active"})),
          ...s.attachments.filter(a=>a.ownerId===p.id).map(a=>({id:a.cardId,zone:"Loaned Evolution"})),
        ].filter(c=>matches(c.id));
        if(!cards.length&&!(hidden&&!term))continue;
        fragment.append(title(p.name+" · "+(cards.length+(!term?hidden:0))));
        if(hidden&&!term)fragment.append(paragraph(hidden+
          " Evolution úp · không công khai","s7-hint"));
        cards.forEach(c=>{fragment.append(cardRow(c.id,{zone:c.zone}));count++;});
      }
    }
    if(!count)fragment.append(paragraph("Không có thẻ phù hợp.","s7-hint"));
    host.replaceChildren(fragment);
    const tabs=[
      ["ownedViewButton","owned"],
      ["evolutionViewButton","evolution"],
      ["catalogViewButton","all"],
    ];
    for(const [id,mode] of tabs){
      const tab=$(id);
      if(!tab)continue;
      const selected=collectionMode===mode;
      tab.setAttribute("aria-pressed",String(selected));
      tab.setAttribute("aria-selected",String(selected));
      tab.tabIndex=selected?0:-1;
    }
    const selectedTab=tabs.find(([,mode])=>mode===collectionMode)?.[0];
    if(selectedTab)host.setAttribute("aria-labelledby",selectedTab);
    const summary=$("collectionSummary");
    if(summary)summary.textContent=(getLanguage()==="vi"?{
      owned:"THẺ TRONG VÁN",evolution:"EVOLUTION TRONG VÁN",all:"DANH MỤC 98 THẺ",
    }[collectionMode]:{
      owned:"CARDS IN MATCH",evolution:"EVOLUTION IN MATCH",all:"98-CARD CATALOG",
    }[collectionMode])+" · "+count;
    const clear=$("clearCardSearch");
    if(clear)clear.hidden=!collectionSearch;
  }
  function selectSettingsPage(page,{focus=false}={}){
    if(!["match","rules","keys"].includes(page))return;
    settingsPage=page;
    for(const [id,key,panelId] of [
      ["settingsGameTab","match","settingsMatchPanel"],
      ["settingsRulesTab","rules","settingsRulesPanel"],
      ["settingsKeysTab","keys","settingsKeysPanel"],
    ]){
      const selected=page===key,tab=$(id),panel=$(panelId);
      if(!tab||!panel)continue;
      tab.setAttribute("aria-selected",String(selected));
      tab.tabIndex=selected?0:-1;
      panel.hidden=!selected;
      if(selected&&focus)tab.focus({preventScroll:true});
    }
    $("settingsDialog")?.querySelector(".settings-body")?.scrollTo(0,0);
  }

  function render(s=getState()){
    if(!s||!Array.isArray(s.players))return;
    current=s;
    controls=buildControls(s);
    const p=active(s);
    const terminal=s.phase==="finished";
    const result=terminal?(s.winnerId?
      displayName(s,s.winnerId).toUpperCase()+" THẮNG":"TRẬN HÒA"):null;
    text("turnText",result??("LƯỢT "+String(s.turn).padStart(2,"0")+" · "+displayName(s,p.id).toUpperCase()));
    $("turnText").title=result??("Lượt "+s.turn+" · "+displayName(s,p.id));
    // The authoritative session scenario determines the label. URL is only
    // changed when the person explicitly starts a different game mode.
    const practice=s.scenario==="guided"||s.scenario==="practice";

    document.body.dataset.gameMode=practice?"practice":"standard";
    document.body.dataset.scenario=s.scenario;
    renderPlayers(s);
    renderDice(s);
    renderSelection(s);
    if($("evolutionDialog").open)renderEvolution(s);
    if($("ownedDialog").open)renderCollection(s);
    if($("rerollDialog").open)renderReroll(s);
    renderChoice(s);
    document.body.dataset.phase=s.phase;
    document.body.dataset.blocked=String(Boolean(s.pendingChoice));
    if(s.phase==="finished")document.body.dataset.winner=s.winnerId??"draw";
    else delete document.body.dataset.winner;
    localizeDocument();
  }

  function renderReroll(s,{reset=false}={}){
    const available=specialOptions(s);
    if(!available.length){
      close("rerollDialog");
      specialId=null;specialSelected.clear();return;
    }
    const original=specialId;
    if(!available.some(o=>o.cardId===specialId))specialId=available[0].cardId;
    const entry=available.find(o=>o.cardId===specialId);
    if(reset||original!==specialId)specialSelected=new Set(entry.indices);
    else specialSelected=new Set([...specialSelected].filter(i=>entry.indices.includes(i)));
    const select=$("specialRerollCard"),fragment=document.createDocumentFragment();
    available.forEach(o=>{
      const op=document.createElement("option");
      op.value=o.cardId;op.textContent=cardView(o.cardId)?.name??o.cardId;
      fragment.append(op);
    });
    select.replaceChildren(fragment);
    select.value=specialId;
    const dice=document.createDocumentFragment();
    entry.indices.forEach(i=>{
      const label=document.createElement("label");
      const cb=document.createElement("input");
      cb.type="checkbox";cb.checked=entry.allMatching||specialSelected.has(i);
      cb.disabled=Boolean(entry.allMatching);
      cb.dataset.rerollIndex=String(i);
      label.append(cb,document.createTextNode("D"+(i+1)+" · "+(s.dice[i]??"–")));
      dice.append(label);
    });
    $("specialRerollDice").replaceChildren(dice);
    text("rerollTitle","REROLL · "+(cardView(entry.cardId)?.name??entry.cardId));
    $("specialRerollSubmit").disabled=!entry.allMatching&&!specialSelected.size;
  }

  function bind(){
    if(bound)return;
    bound=true;
    window.addEventListener("s7:languagechange",()=>{
      // A pending actor/version stays unchanged; only the displayed
      // decision labels are rebuilt in the selected language.
      choiceSignature=null;
      render(getState());
      if($("feedbackLogPanel")&&!$("feedbackLogPanel").hidden)
        renderFeedbackHistory();
      localizeDocument();
    });
    makeFeedbackHost();
    // All core actions dispatch only validated public S6Game commands.
    $("rollButton").addEventListener("click",()=>{
      const action=actionById("roll");
      if(action)invoke(action);
    });
    $("resolveButton").addEventListener("click",()=>{
      const action=actionById("resolve-roll");
      if(action)invoke(action);
    });
    $("diceTokenButton").addEventListener("click",()=>{
      const action=actionById("token:1");
      if(action)invoke(action);
    });
    $("endTurnButton").addEventListener("click",()=>{
      const action=actionById("end-turn");
      if(action)invoke({...action,takeEnergy:$("endEnergyChoice").checked});
    });
    $("buySelected").addEventListener("click",()=>{
      const s=getState(),selection=selectedCard(s);
      if(selection.slot!==null){
        const action=actionById("buy:market:"+selection.slot);
        if(action)invoke(action);
        else notice("Chưa đủ Energy hoặc chưa thể mua thẻ này");
      }
    });
    $("refreshMarketButton").addEventListener("click",()=>{
      const action=actionById("sweep");
      if(action)invoke(action);
    });
    $("inspectSelected").addEventListener("click",()=>{
      const s=getState(),id=selectedCard(s).id;
      if(id&&!onFocusCard?.(id))notice("Thẻ này chưa có trên bàn 3D");
    });
    $("flipSelected").addEventListener("click",()=>{
      if(!selectedCard(getState()).id)return;
      onFlipCard?.();
      render(getState());
    });
    $("ownedCardsButton").addEventListener("click",()=>{
      collectionMode="owned";collectionSearch="";$("cardSearch").value="";
      renderCollection(getState());
      $("ownedDialog").showModal();
    });
    $("equipButton").addEventListener("click",()=>{
      renderEvolution(getState());
      $("evolutionDialog").showModal();
    });
    $("specialRerollButton").addEventListener("click",()=>{
      renderReroll(getState(),{reset:true});
      if(!$("rerollDialog").open&&specialOptions(getState()).length)
        $("rerollDialog").showModal();
    });
    $("discardBuyButton").addEventListener("click",()=>{
      if($("discardBuyButton").disabled)return;
      renderDiscard(getState());
      $("discardBuyDialog").showModal();
    });
    $("specialRerollCard").addEventListener("change",e=>{
      specialId=e.target.value;
      renderReroll(getState(),{reset:true});
    });
    $("specialRerollDice").addEventListener("change",e=>{
      const input=e.target.closest("input[data-reroll-index]");
      if(!input)return;
      const i=Number(input.dataset.rerollIndex);
      if(input.checked)specialSelected.add(i);
      else specialSelected.delete(i);
      $("specialRerollSubmit").disabled=!specialSelected.size;
    });
    $("specialRerollSubmit").addEventListener("click",()=>{
      const s=getState(),entry=specialOptions(s).find(x=>x.cardId===specialId);
      if(!entry)return;
      const indices=entry.allMatching?[...entry.indices]:[...specialSelected].sort((a,b)=>a-b);
      if(!indices.length)return;
      invoke({...entry.action,indices},
        {closeDialog:"rerollDialog"});
    });
    $("diceControls").addEventListener("click",e=>{
      const b=e.target.closest("button[data-die]");
      if(!b||b.disabled)return;
      const action=actionById("hold:"+Number(b.dataset.die));
      if(action)invoke(action);
    });
    $("slotIndex").addEventListener("click",e=>{
      const b=e.target.closest("button[data-slot]");
      if(!b||b.disabled)return;
      selectMarketSlot(Number(b.dataset.slot));
    });
    $("closeMarketPeek").addEventListener("click",()=>{
      dismissPeek();
    });
    // The renderer calls showSelection only for an actual card pick.
    $("viewToggle").addEventListener("click",event=>{
      // Default interaction: a single key/tap moves directly to the next
      // camera. Shift+click retains the explicit list for accessibility.
      if(event.shiftKey){
        setQuickPanel(quickPanel==="view"?null:"view");
        return;
      }
      const view=nextCameraView(document.body.dataset.cameraView);
      setQuickPanel(null);
      onCamera?.(view);
      const label={table:"Toàn bàn",dice:"Xúc xắc",cards:"Chợ thẻ",player:"Monster"}[view];
      const toggle=$("viewToggle");
      toggle.setAttribute("aria-label","Góc hiện tại: "+label+". Nhấn để chuyển góc tiếp theo");
      toggle.title="Góc "+label+" · V để chuyển tiếp";
    });
    $("marketToggle").addEventListener("click",event=>{
      // One click moves straight to real market cards. Shift-click exposes
      // the optional numeric slots without adding a step to normal play.
      const advanced=Boolean(event.shiftKey);
      setQuickPanel(advanced&&quickPanel!=="market"?"market":null);
      onCamera?.("cards");
    });
    const buyDiscard=e=>{
      const b=e.target.closest('button[data-action="discard-buy"]');
      if(!b||b.disabled)return;
      const choice=projection(getState()).discardBuys.find(o=>o.cardId===b.dataset.cardId);
      if(choice)invoke(choice.action,{closeDialog:"discardBuyDialog"});
    };
    $("discardMarket").addEventListener("click",buyDiscard);
    $("discardBuyList").addEventListener("click",buyDiscard);
    $("decisionOptions").addEventListener("pointerdown",e=>{
      const b=e.target.closest('button[data-action="choose"]');
      choicePointer=b?{button:b,signature:choiceSignature}:null;
    });
    $("decisionOptions").addEventListener("pointercancel",()=>{choicePointer=null;});
    $("decisionOptions").addEventListener("click",e=>{
      const preview=e.target.closest('a[data-action="inspect-choice"],a[data-action="inspect-choice-source"]');
      if(preview){
        e.preventDefault();
        const choice=buildControls(getState()).choice;
        if(choice?.actorId===preview.dataset.actorId&&
          choice.choiceVersion===Number(preview.dataset.choiceVersion)&&
          (preview.dataset.action==="inspect-choice"?
            choice.options.some(option=>option.id===preview.dataset.cardId):
            choiceSource(choice.prompt??"")?.id===preview.dataset.cardId))
          inspect(preview.dataset.cardId,preview);
        return;
      }
      const b=e.target.closest('button[data-action="choose"]');
      if(!b||b.disabled)return;
      const pointer=choicePointer;
      choicePointer=null;
      // Chromium increments click.detail for fast taps at the same screen
      // coordinates even after the next player's choice replaces the node.
      // A fresh pointerdown on the current button + current choice signature
      // is a distinct, intentional tap; actor/version checks below still
      // reject stale buttons and replayed choices.
      if(e.detail>1&&(!pointer||pointer.button!==b||
          pointer.signature!==choiceSignature))return;
      if(e.detail>0&&pointer&&
          (pointer.button!==b||pointer.signature!==choiceSignature))return;
      const choice=buildControls(getState()).choice;
      const option=choice?.options.find(o=>o.id===b.dataset.optionId);
      if(choice?.actorId===b.dataset.actorId&&
        choice?.choiceVersion===Number(b.dataset.choiceVersion)&&option)
        invoke(option.action);
    });
    $("evolutionActions").addEventListener("click",e=>{
      const b=e.target.closest("button[data-action]");
      if(!b||b.disabled)return;
      if(b.dataset.action==="inspect-card")inspectInSceneOrList(b.dataset.cardId,b);
      if(b.dataset.action==="activate-evolution"){
        const action=projection(getState()).actions.find(a=>
          a.kind==="activateEvolution"&&a.actorId===b.dataset.playerId&&
          a.cardId===b.dataset.cardId)?.action;
        if(action)invoke(action,{closeDialog:"evolutionDialog"});
      }
    });
    $("ownedCardsList").addEventListener("click",e=>{
      const b=e.target.closest("button[data-action]");
      if(!b||b.disabled)return;
      if(b.dataset.action==="inspect-card")inspectInSceneOrList(b.dataset.cardId,b);
      if(b.dataset.action==="activate-evolution"){
        const action=projection(getState()).actions.find(a=>
          a.kind==="activateEvolution"&&a.actorId===b.dataset.playerId&&
          a.cardId===b.dataset.cardId)?.action;
        if(action)invoke(action,{closeDialog:"ownedDialog"});
      }
    });
    $("ownedViewButton").addEventListener("click",()=>{
      collectionMode="owned";renderCollection(getState());
    });
    $("catalogViewButton").addEventListener("click",()=>{
      collectionMode="all";renderCollection(getState());
    });
    $("evolutionViewButton")?.addEventListener("click",()=>{
      collectionMode="evolution";renderCollection(getState());
    });
    $("cardSearch").addEventListener("input",e=>{
      collectionSearch=e.target.value;renderCollection(getState());
    });
    // Native <input type=search> consumes the first Escape just to clear the
    // text. Here Escape always exits the collection in one gesture, while
    // typing V/WASD inside the field remains isolated from camera shortcuts.
    $("cardSearch").addEventListener("keydown",e=>{
      if(e.key!=="Escape")return;
      e.preventDefault();e.stopPropagation();close("ownedDialog");
    });
    $("clearCardSearch")?.addEventListener("click",()=>{
      collectionSearch="";$("cardSearch").value="";
      renderCollection(getState());
      $("cardSearch").focus({preventScroll:true});
    });
    $("ownedDialog").querySelector(".s7-menu-tabs")?.addEventListener("keydown",e=>{
      if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
      const tabs=[$("ownedViewButton"),$("evolutionViewButton"),$("catalogViewButton")];
      const current=tabs.indexOf(document.activeElement);
      if(current<0)return;
      const next=e.key==="Home"?0:e.key==="End"?tabs.length-1:
        (current+(e.key==="ArrowRight"?1:-1)+tabs.length)%tabs.length;
      e.preventDefault();tabs[next].focus({preventScroll:true});tabs[next].click();
    });
    for(const [b,dlg] of [
      ["closeCard","cardDialog"],["closeOwned","ownedDialog"],
      ["closeEvolution","evolutionDialog"],["closeReroll","rerollDialog"],
      ["closeDiscard","discardBuyDialog"],["closeSettings","settingsDialog"],
    ])$(b).addEventListener("click",()=>close(dlg));
    $("settingsButton").addEventListener("click",()=>{
      const dlg=$("settingsDialog");
      if(!dlg.open){selectSettingsPage("match");dlg.showModal();$("settingsGameTab").focus();}
    });
    $("settingsTabs")?.addEventListener("click",e=>{
      const tab=e.target.closest("[data-settings-page]");
      if(tab)selectSettingsPage(tab.dataset.settingsPage);
    });
    $("settingsTabs")?.addEventListener("keydown",e=>{
      if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
      const keys=["match","rules","keys"];
      const current=keys.indexOf(settingsPage);
      const next=e.key==="Home"?0:e.key==="End"?keys.length-1:
        (current+(e.key==="ArrowRight"?1:-1)+keys.length)%keys.length;
      e.preventDefault();selectSettingsPage(keys[next],{focus:true});
    });
    $("readRulesOnTable")?.addEventListener("click",()=>{
      close("settingsDialog");
      $("openRulebookButton")?.click();
    });
    $("playerHud").addEventListener("click",event=>{
      const entry=event.target.closest("button[data-monster-id]");
      if(entry&&typeof onInspectMonster==="function")
        onInspectMonster(entry.dataset.monsterId);
    });
    $("cardDialog").addEventListener("close",()=>{
      // An obsolete dialog is never opened by the game; defensively clear
      // any image attribute if an older embedded page still emits close.
      const img=$("bigCardImage");img.onerror=null;img.removeAttribute("src");
      const focus=inspectReturnFocus;
      inspectReturnFocus=null;
      if(focus?.isConnected&&focus.getClientRects().length)focus.focus({preventScroll:true});
      else if($("decisionDialog").open)
        $("decisionOptions").querySelector('a[data-action="inspect-choice"],button')?.focus({preventScroll:true});
    });
    $("decisionDialog").addEventListener("cancel",e=>e.preventDefault());
    for(const b of document.querySelectorAll("[data-camera-view]")){
      b.addEventListener("click",()=>{
        const view=b.dataset.cameraView;
        if(typeof onCamera==="function")onCamera(view);
        setQuickPanel(null);
        for(const item of document.querySelectorAll("[data-camera-view]"))
          item.setAttribute("aria-pressed",String(item.dataset.cameraView===view));
      });
    }
    for(const b of document.querySelectorAll("[data-camera-action]")){
      const move=()=>onCameraAdjust?.(b.dataset.cameraAction);
      // Immediate touch response, then repeat on a deliberate hold.
      // Native keyboard/assistive click has detail=0 and remains accessible.
      let delay=null,repeat=null;
      const stop=()=>{
        if(delay!==null)window.clearTimeout(delay);
        if(repeat!==null)window.clearInterval(repeat);
        delay=null;repeat=null;
      };
      b.addEventListener("pointerdown",event=>{
        if(event.button!==0||b.disabled)return;
        event.preventDefault();
        move();
        try{b.setPointerCapture(event.pointerId);}catch{/* pointer released */}
        stop();
        if(b.dataset.cameraAction==="reset")return;
        delay=window.setTimeout(()=>{
          repeat=window.setInterval(move,100);
        },340);
      });
      for(const name of ["pointerup","pointercancel","lostpointercapture"]){
        b.addEventListener(name,stop);
      }
      b.addEventListener("click",event=>{if(event.detail===0)move();});
    }
    document.addEventListener("keydown",event=>{
      if(event.repeat&&getState().pendingChoice&&
          (event.key==="Enter"||event.key===" ")&&
          event.target?.closest?.("#decisionOptions button")){
        event.preventDefault();return;
      }
      if(event.key==="Escape"&&$("feedbackLogPanel")&&!$("feedbackLogPanel").hidden){
        event.preventDefault();toggleFeedbackLog(false);return;
      }
      const target=event.target;
      // The card-reaction tray is modeless: camera controls remain available.
      // Card inspect, settings and collection dialogs still block shortcuts.
      const modal=Boolean(document.querySelector("dialog[open]:not(#decisionDialog)"));
      const intent=shortcutIntent(event,{
        phase:getState().phase,blocked:Boolean(getState().pendingChoice),
        modal,editing:Boolean(target?.closest?.("input,textarea,select,[contenteditable=true]")),
        // <summary> owns Enter/Space just like a button. Treating it as
        // gameplay input can silently roll/resolve dice instead of opening
        // the camera or connection controls under keyboard focus.
        nativeButton:Boolean(target?.closest?.("button,a,summary,[role=button]")),
        marketOpen:quickPanel==="market",peekOpen,
        focusCard:document.body.dataset.inspectFocus==="card"&&
          Boolean(getSelection()?.id),
      });
      if(!intent)return;
      if(intent.startsWith("camera:")){
        event.preventDefault();
        onCameraAdjust?.(intent.slice(7));
        return;
      }
      if(intent==="flipSelected"){
        // The market peek is intentionally collapsed most of the time;
        // pressing F must still flip the real selected card on the table.
        if(!getSelection()?.id||
           (document.body.dataset.inspectFocus&&
            document.body.dataset.inspectFocus!=="card"))return;
        event.preventDefault();
        onFlipCard?.();
        render(getState());
        return;
      }
      if(intent==="dismiss"){
        if(peekOpen||quickPanel!==null){dismissPeek();event.preventDefault();}
        else if($("cameraTools")?.open){
          $("cameraTools").open=false;
          event.preventDefault();
          $("cameraTools").querySelector("summary")?.focus({preventScroll:true});
        }else if(document.body.dataset.inspectFocus){
          onCamera?.("table");
          event.preventDefault();
        }
        return;
      }
      if(intent==="marketCamera"){
        event.preventDefault();
        setQuickPanel(null);
        onCamera?.("cards");
        return;
      }
      if(intent.startsWith("market:")){
        event.preventDefault();
        selectMarketSlot(Number(intent.slice(7)),{keyboard:true});
        return;
      }
      if(intent==="buySelected"){
        event.preventDefault();
        if($("buySelected").disabled){
          notice("Chưa đủ Energy hoặc chưa thể mua thẻ này");
        }else{
          // The metadata peek is intentionally hidden in direct 3D focus.
          // B must activate the same validated public purchase button as
          // the visible compact MUA action, not be blocked by getClientRects.
          $("buySelected").click();
        }
        return;
      }
      if(intent==="settingsButton"&&event.key!==""&&
        (event.key==="?"||(event.key==="/"&&event.shiftKey))){
        event.preventDefault();$("settingsButton").click();
        selectSettingsPage("keys",{focus:true});return;
      }
      let b;
      if(intent.startsWith("die:"))b=$("diceControls").querySelector('[data-die="'+intent.slice(4)+'"]');
      else if(intent==="table")b=document.querySelector('[data-camera-view="table"]');
      else b=$(intent);
      // Only invoke a visible, legal control. The full-table camera can
      // also be invoked without opening its menu.
      if(intent==="table"){event.preventDefault();onCamera?.("table");setQuickPanel(null);return;}
      if(!b||b.disabled||!b.getClientRects().length)return;
      event.preventDefault();b.click();
    });
    $("newGameButton").addEventListener("click",()=>{
      const count=Number($("playerCountSelect").value);
      if(typeof onReset!=="function")return notice("Thiếu trình điều khiển ván mới");
      const url=new URL(window.location.href);
      const currentRules=url.searchParams.get("rules")==="official"?"official":"house";
      const nextRules=$("gameRulesSelect").value;
      const currentTokyoRule=url.searchParams.get("tokyo2p")==="energy"?"energy":"normal";
      const nextTokyoRule=count===2?$("twoPlayerTokyoSelect").value:"normal";
      if(count!==getState().players.length||
        currentRules!==nextRules||(count===2&&currentTokyoRule!==nextTokyoRule)){
        // Scene's session reset preserves its original seat count. A genuine
        // count/rules change needs a new authoritative S6 session.
        url.searchParams.set("players",String(count));
        url.searchParams.set("rules",nextRules);
        url.searchParams.delete("resume");
        url.searchParams.set("new","1");
        if(count===2)url.searchParams.set("tokyo2p",nextTokyoRule);
        else url.searchParams.delete("tokyo2p");
        window.location.assign(url.href);
        return;
      }
      try{
        peekOpen=false;
        previousBuyTurn=null;
        lastCommittedAction=null;
        close("settingsDialog");
        onReset(count);render(getState());
      }
      catch(error){notice(error instanceof Error?error.message:String(error));}
    });
    const syncTwoPlayerSetting=()=>{
      $("twoPlayerTokyoRule").hidden=Number($("playerCountSelect").value)!==2;
    };
    const urlParams=new URL(window.location.href).searchParams;
    $("twoPlayerTokyoSelect").value=urlParams.get("tokyo2p")==="energy"?"energy":"normal";
    $("gameRulesSelect").value=urlParams.get("rules")==="official"?"official":"house";
    const syncGameRulesSetting=()=>{
      const official=$("gameRulesSelect").value==="official";
      text("modeDescription",official?
        "Theo sách · 10 HP · Showa · chơi chung màn hình":
        "Luật nhà · 12 HP · Showa · chơi chung màn hình");
      text("modeHint",official?
        "Mỗi Monster xem 2 Evolution và chọn 1. Người chơi tự chọn thứ tự xử lý các nhóm xúc xắc. Đây là chế độ theo luật sách; phản ứng và quyết định chiến thuật không bị tự động chọn.":
        "Tự chia Evolution khởi đầu và tự xử lý các nhóm xúc xắc theo thứ tự 1 → 2 → 3 → Energy → Heart → Smash. Chỉ những hiệu ứng thẻ thực sự có nhiều cách xử lý mới xuất hiện ở thanh hành động.");
      localizeDocument();
    };
    $("gameRulesSelect").addEventListener("change",syncGameRulesSetting);
    $("playerCountSelect").addEventListener("change",()=>{
      syncTwoPlayerSetting();
      notice("Đã chọn "+$("playerCountSelect").value+
        " người chơi · bấm Ván mới để bắt đầu");
    });
    render(getState());
    // The initial roster render sets the selector from the engine snapshot;
    // only then may we decide whether the optional two-player rule is shown.
    syncTwoPlayerSetting();
    syncGameRulesSetting();
  }
  // Share legality and duplicate-tap protection with raycast 3D die input.
  return Object.freeze({render,bind,invoke,inspect,showSelection,
    pushFeedback,resetFeedback,restoreFeedback});
}
