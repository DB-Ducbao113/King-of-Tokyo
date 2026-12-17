import {S5Game,S6Game,CATALOG,getCard,SUPPORTED_IDS,validateS5State} from "./engine.mjs";
import {RULES,BASE_SUPPORTED_IDS} from "./rules.mjs";
import {availableSpecialRerolls} from "./reroll-actions.mjs";

const $=id=>document.getElementById(id);
let game;
const expanded=new URLSearchParams(location.search).get("catalog")==="expanded";
if(expanded){
  document.title="King of Tokyo — S6 Catalog Lab";
  document.querySelector("h1").textContent="S6 Catalog Lab";
}
function button(label,action,{disabled=false,pressed=null,id=null}={}){
  const el=document.createElement("button");
  el.textContent=label;el.disabled=disabled;
  if(pressed!==null)el.setAttribute("aria-pressed",String(pressed));
  if(id)el.dataset.action=id;
  el.addEventListener("click",()=>run(action));
  return el;
}
function text(tag,value){
  const el=document.createElement(tag);el.textContent=value;return el;
}
function cardLabel(id){return getCard(id)?.name??id;}
function run(action){
  try{game.dispatch(action);$("error").textContent="";render();}
  catch(e){$("error").textContent=e.message;}
}
function restart(){
  try{
    const Game=expanded?S6Game:S5Game;
    game=new Game({playerCount:Number($("seats").value),scenario:"guided"});
    $("error").textContent="";render();
  }catch(e){$("error").textContent=e.message;}
}
function render(){
  const s=game.snapshot;
  validateS5State(s);
  const p=s.players[s.activeIndex],blocked=!!s.pendingChoice||s.phase==="finished";
  const action=(type,props={})=>({type,actorId:p.id,...props});
  $("coverage").textContent=(expanded?SUPPORTED_IDS.length:BASE_SUPPORTED_IDS.length)+"/"+CATALOG.size+
    " adapter được bật ("+(expanded?"S6 · luật cục bộ v2":"S5 baseline")+")";
  $("status").textContent=s.phase==="finished"?"Kết thúc: "+(s.winnerId??"Hòa")+" — "+s.endReason:
    "Lượt "+s.turn+" · "+p.name+" · "+s.phase;
  $("players").replaceChildren(...s.players.map(m=>{
    const el=document.createElement("div");el.className="card";
    el.append(text("strong",m.name+(m.id===p.id?" · Đang lượt":"")),
      text("p","HP "+m.hp+" · VP "+m.vp+" · Energy "+m.energy+" · Dice Token "+m.diceTokens),
      text("small",m.alive?(m.tokyo??"Ngoài Tokyo"):"Đã bị loại"),
      text("p","Keep: "+(m.keeps.map(cardLabel).join(", ")||"—")));
    return el;
  }));
  $("decision").hidden=!s.pendingChoice;
  if(s.pendingChoice){
    const c=s.pendingChoice;
    $("prompt").textContent=s.players.find(p=>p.id===c.actorId).name+": "+c.prompt;
    $("choices").replaceChildren(...c.options.map(o=>button(o.label,
      {type:"choose",actorId:c.actorId,optionId:o.id,choiceVersion:s.choiceVersion},{id:"choose"})));
  }else $("choices").replaceChildren();
  const canHold=!blocked&&s.phase==="roll"&&s.rollCount>0&&s.rollCount<s.maxRolls;
  $("dice").replaceChildren(...s.dice.map((face,index)=>button(face??"—",
    action("hold",{index}),{disabled:!canHold,pressed:s.held[index],id:"hold"})));
  $("rollInfo").textContent="Roll "+s.rollCount+"/"+s.maxRolls+
    " · "+s.dice.length+" xúc xắc · "+s.tokensSpent+" token đã dùng";
  const roll=!blocked&&s.phase==="roll",buy=!blocked&&s.phase==="buy";
  $("actions").replaceChildren(
    button("Dùng 1 Dice Token",action("spendDiceTokens",{amount:1}),
      {disabled:!roll||s.rollCount!==0||p.diceTokens<1||s.tokensSpent>=2||s.dice.length>=8,id:"token"}),
    button("Tung",action("roll"),{disabled:!roll||s.rollCount>=s.maxRolls,id:"roll"}),
    button("Giải quyết Roll",action("resolveRoll"),{disabled:!roll||!s.rollCount,id:"resolve"}),
    button("Đổi chợ (2 Energy)",action("sweep"),{disabled:!buy||p.energy<2||
      !s.market.some(id=>id&&getCard(id).type!=="event"),id:"sweep"}),
    button("Kết lượt",action("endTurn",{takeEnergy:true}),{disabled:!buy,id:"end"}));
  for(const offer of availableSpecialRerolls(s)){
    const wrapper=document.createElement("div");
    wrapper.className="card";
    wrapper.append(text("strong",cardLabel(offer.cardId)));
    const selected=new Set(offer.indices);
    const reroll=document.createElement("button");
    reroll.textContent="Tung lại xúc xắc đã chọn";
    reroll.dataset.action="special-reroll";
    for(const index of offer.indices){
      const label=document.createElement("label"),check=document.createElement("input");
      check.type="checkbox";check.checked=true;check.disabled=offer.allMatching;
      check.addEventListener("change",()=>{
        if(check.checked)selected.add(index);else selected.delete(index);
        reroll.disabled=selected.size===0;
      });
      label.append(check,document.createTextNode(" "+(index+1)+" · "+s.dice[index]+" "));
      wrapper.append(label);
    }
    reroll.addEventListener("click",()=>run(action("specialReroll",{
      cardId:offer.cardId,indices:[...selected].sort((a,b)=>a-b),
    })));
    wrapper.append(reroll);$("actions").append(wrapper);
  }
  const restrictions=s.market.filter(Boolean).map(id=>RULES[id]?.modifiers?.buyExclusive).filter(Boolean);
  $("market").replaceChildren(...s.market.map((id,slot)=>{
    const el=document.createElement("div");el.className="card";
    if(!id){el.append(text("p","Trống"));return el;}
    const card=getCard(id);
    el.append(text("strong",card.name),text("p",card.type+" · "+card.cost+" Energy"),
      text("small",card.effect_paraphrase??""),
      button("Mua",action("buy",{slot}),{disabled:!buy||p.energy<card.cost||
        restrictions.some(x=>x!==id),id:"buy"}));
    return el;
  }));
  if(p.keeps.includes("energy-alpha-scavenger")){
    for(const id of s.discardPile.filter(id=>getCard(id)?.type!=="event")){
      const card=getCard(id),el=document.createElement("div");
      el.className="card";
      const cost=Math.max(0,card.cost-2);
      el.append(text("strong",card.name),text("p","Discard · "+cost+" Energy (Alpha Scavenger)"),
        button("Mua từ chồng bỏ",action("buy",{slot:{zone:"discard",cardId:id}}),
          {disabled:!buy||p.energy<cost||restrictions.length>0,id:"buy-discard"}));
      $("market").append(el);
    }
  }
  $("hands").replaceChildren(...s.players.map(m=>{
    const el=document.createElement("div");el.className="card stack";
    el.append(text("strong",m.name),text("small","Active: "+(m.evolution.active.map(cardLabel).join(", ")||"—")));
    for(const id of m.evolution.hand){
      const card=getCard(id),activation=RULES[id]?.activation;
      const enabled=!blocked&&["roll","buy"].includes(s.phase)&&m.alive&&
        (card.type==="permanent"||activation?.event==="manual")&&
        (!activation?.canActivate||activation.canActivate(s,m.id));
      el.append(button(card.name,{type:"activateEvolution",actorId:m.id,cardId:id},
        {disabled:!enabled,id:"evolution"}));
    }
    return el;
  }));
  $("log").textContent=s.log.slice(-18).reverse().map(e=>JSON.stringify(e)).join("\n");
  document.body.dataset.phase=s.phase;
  document.body.dataset.ready="true";
}
$("newGame").addEventListener("click",restart);
restart();
