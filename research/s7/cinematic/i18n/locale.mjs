/**
 * Presentation-only VI/EN language layer. Never rewrites engine card IDs,
 * source effects, choices, rule values, or the printed artwork/texture.
 * English is the authoritative S6 card text; Vietnamese translations are
 * separate reviewed copy in cards.vi.json.
 */
export const LANGUAGES=Object.freeze(["vi","en"]);
const STORAGE_KEY="s7:language";
const VI_TO_EN=Object.freeze({
  "TRỞ VỀ BÀN CHƠI":"BACK TO GAME",
  "98 lá bài 3D · chất liệu giấy và foil":"98 physical 3D cards · cardstock and foil",
  "Tìm thẻ…":"Search cards…",
  "Tìm thẻ...":"Search cards...",
  "TẤT CẢ · 98":"ALL · 98",
  "Chọn thẻ để xem mô hình 3D":"Select a card to inspect it in 3D",
  "LẬT THẺ":"FLIP CARD",
  "MẶT TRƯỚC":"FRONT SIDE",
  "GÓC MẶC ĐỊNH":"RESET VIEW",
  "XUẤT 4K":"EXPORT 4K",
  "ẢNH THAM CHIẾU":"REFERENCE ART",
  "THẺ ĐIÊU KHẮC":"SCULPTED CARD",
  "THẺ 3D":"3D CARD",
  "lớp hình học":"geometry layers",
  "hình in":"print texture",
  "đang tải hình in":"loading artwork",
  "Mặt thẻ dùng artwork in gốc; bản 4032 px được nâng cỡ từ scan. Kéo: xoay · Cuộn: zoom":
    "The card uses original printed artwork; the 4032px texture is upscaled from a scan. Drag to rotate · Scroll to zoom",
  "VI: lớp in dịch tiếng Việt · EN: bản in gốc. Artwork 4032 px được nâng cỡ từ scan. Kéo: xoay · Cuộn: zoom":
    "VI: Vietnamese printed overlay · EN: original print. Artwork at 4032px is upscaled from a scan. Drag to rotate · Scroll to zoom",
  "VI: ảnh mặt thẻ in tiếng Việt riêng · EN: ảnh mặt thẻ gốc. Artwork 4032 px nâng cỡ từ scan.":
    "VI: a separate fully printed Vietnamese card face · EN: original English face. The 4032px artwork is upscaled from a scan.",
  "VI: chỉ dịch luật, giữ tên và biểu tượng gốc · EN: bản in gốc. Artwork 4032 px nâng cỡ từ scan.":
    "VI: translated rules only, original name and printed icons retained · EN: original printed card. Artwork at 4032px is upscaled from a scan.",
  "THẺ":"CARDS",
  "BÀN":"TABLE",
  "XÚC XẮC":"DICE",
  "Đổi góc":"Change view",
  "Chợ":"Market",
  "CHỢ":"MARKET",
  "CHỢ THẺ":"CARD MARKET",
  "THẺ CHỢ":"MARKET CARD",
  "SỞ HỮU":"OWNED",
  "HẾT THẺ":"NO CARDS",
  "ĐÃ CHỌN":"SELECTED",
  "MUA THẺ":"BUY CARD",
  "LẬT 3D":"FLIP 3D",
  "XEM LỚN ↗":"ENLARGE ↗",
  "XEM THẺ":"VIEW CARD",
  "XEM":"VIEW",
  "DÙNG":"USE",
  "CHỌN THẺ":"CHOOSE CARD",
  "CHỌN THẺ / PHẢN ỨNG":"CHOOSE CARD / REACTION",
  "HÀNH ĐỘNG CỦA THẺ":"CARD ACTION",
  "HIỆU ỨNG THẺ":"CARD EFFECT",
  "SẴN SÀNG":"READY",
  "TUNG":"ROLL",
  "TUNG LẠI":"REROLL",
  "TUNG LẠI ĐÃ CHỌN":"REROLL SELECTED",
  "CHỐT":"RESOLVE",
  "ĐỔI CHỢ":"REFRESH MARKET",
  "KẾT LƯỢT":"END TURN",
  "CHỌN HÀNH ĐỘNG":"CHOOSE ACTION",
  "CHỌN XÚC XẮC":"CHOOSE DICE",
  "MUA BÀI":"BUY PHASE",
  "ĐANG GIẢI QUYẾT":"RESOLVING",
  "TUNG XÚC XẮC":"ROLL DICE",
  "CHẠM XÚC XẮC ĐỂ GIỮ":"TAP DICE TO HOLD",
  "MUA THẺ TRÊN BÀN":"BUY A MARKET CARD",
  "THẺ / PHẢN ỨNG":"CARD / REACTION",
  "THẺ SỞ HỮU · XEM BẢN IN TRONG MỤC PHÓNG TO":"OWNED CARD · ENLARGE TO READ THE PRINT",
  "THẺ EVOLUTION ĐANG GIỮ":"EVOLUTION HAND",
  "CỦA NGƯỜI CHƠI":"OWNED BY PLAYERS",
  "CẢ 98 THẺ":"ALL 98 CARDS",
  "ĐÃ SỞ HỮU":"OWNED",
  "98 THẺ":"98 CARDS",
  "Tìm tên thẻ...":"Search cards...",
  "Xóa tìm kiếm thẻ":"Clear card search",
  "Loại bộ thẻ":"Card collection section",
  "Mục cài đặt":"Settings section",
  "VÁN CHƠI":"MATCH",
  "CÁCH CHƠI":"HOW TO PLAY",
  "ĐỌC SÁCH 3D · H":"READ 3D RULEBOOK · H",
  "Đọc sách hướng dẫn trên bàn 3D":"Read rulebook on the 3D table",
  "CHỌN":"CHOOSE",
  "MUA / KẾT":"BUY / END",
  "Tung tối đa 3 lần. Nhấp xúc xắc hoặc phím số 1–8 để giữ mặt mong muốn.":
    "Roll up to three times. Click dice or press keys 1–8 to hold the desired faces.",
  "Nhấn Chốt để xử lý xúc xắc. Số máu, điểm và Energy được cập nhật sau khi hiệu ứng hoàn tất.":
    "Press Resolve to settle the dice. HP, points and Energy update after the effects resolve.",
  "Khi có phản ứng hoặc hai hiệu ứng chiến thuật, người có tên trên lựa chọn phải quyết định.":
    "When a reaction or competing tactical effects appear, the named player must choose.",
  "Chọn thẻ vật lý để đọc và mua nếu đủ Energy; nhấn Kết lượt để chuyển Monster.":
    "Select a physical card to read and purchase if you have enough Energy; End Turn passes to the next Monster.",
  "Thắng khi đạt 20 VP hoặc là Monster sống cuối cùng. ♥ hồi máu khi ở ngoài Tokyo. VP là điểm chiến thắng, không phải XP.":
    "Win with 20 VP or as the last surviving Monster. Hearts heal while outside Tokyo. VP means Victory Points, not XP.",
  "Chọn số Monster và chế độ luật cho ván mới. Âm thanh áp dụng ngay cho ván hiện tại.":
    "Choose players and rule mode for a new match. Sound settings apply immediately.",
  "BỘ THẺ":"CARD COLLECTION",
  "Không có thẻ phù hợp.":"No matching cards.",
  "Chưa có Evolution trong tay.":"No Evolution cards in hand.",
  "LỊCH SỬ":"HISTORY",
  "DIỄN BIẾN VÁN CHƠI":"MATCH EVENTS",
  "CÀI ĐẶT / VÁN MỚI":"SETTINGS / NEW GAME",
  "BÀN CHƠI":"TABLETOP",
  "Số Monster":"Number of monsters",
  "Chế độ luật":"Rules mode",
  "Chơi nhanh · 12 HP":"Quick play · 12 HP",
  "Theo sách · 10 HP":"Rulebook · 10 HP",
  "Tokyo khi chơi 2 người":"Two-player Tokyo rule",
  "Luật thường":"Standard rule",
  "Biến thể +1 Energy":"Variant: +1 Energy",
  "Người bắt đầu được xác định bằng tung 6 xúc xắc, ai có nhiều Smash nhất đi trước; hòa thì tung lại. Biến thể Energy trong Tokyo cho 2 người là tùy chọn của sách luật.":
    "The first player is decided by rolling six dice; most Smash results goes first, with tied leaders rerolling. The Energy replacement in two-player Tokyo is an optional rulebook variant.",
  "Âm thanh hiệu ứng":"Sound effects",
  "ÂM THANH: TẮT":"SOUND: OFF",
  "ÂM THANH: BẬT":"SOUND: ON",
  "VÁN MỚI":"NEW GAME",
  "ĐANG DỰNG BÀN...":"SETTING UP TABLE...",
  "TRẬN ĐẤU KẾT THÚC":"GAME OVER",
  "CHIẾN THẮNG":"VICTORY",
  "KẾT QUẢ TRẬN ĐẤU":"MATCH RESULT",
  "TRẬN HÒA":"DRAW",
  "THẮNG":"WINS",
  "THẺ BÀI":"CARD",
  "TUNG LẠI ĐẶC BIỆT":"SPECIAL REROLL",
  "Kỹ năng":"Ability",
  "Tập xúc xắc tung lại":"Dice to reroll",
  "Chọn xúc xắc. Shobijin buộc chọn toàn bộ Smash.":
    "Select dice. Shobijin requires all Smash dice.",
  "ALPHA · CHỒNG BỎ":"ALPHA · DISCARD PILE",
  "Giảm 2 Energy khi mua thẻ Power từ chồng bỏ. Không mua Event.":
    "Pay 2 less Energy to buy a Power card from the discard pile. Events cannot be bought.",
  "Luật nhà · 12 HP · Showa · chơi chung màn hình":
    "House rules · 12 HP · Showa · local hotseat",
  "Theo sách · 10 HP · Showa · chơi chung màn hình":
    "Rulebook rules · 10 HP · Showa · local hotseat",
  "Mỗi Monster xem 2 Evolution và chọn 1. Người chơi tự chọn thứ tự xử lý các nhóm xúc xắc. Đây là chế độ theo luật sách; phản ứng và quyết định chiến thuật không bị tự động chọn.":
    "Each Monster sees two starting Evolutions and chooses one. Players choose the dice-group resolution order. Rulebook mode never silently resolves strategic choices.",
  "Tự chia Evolution khởi đầu và tự xử lý các nhóm xúc xắc theo thứ tự 1 → 2 → 3 → Energy → Heart → Smash. Chỉ những hiệu ứng thẻ thực sự có nhiều cách xử lý mới xuất hiện ở thanh hành động.":
    "A starting Evolution is dealt automatically. Dice resolve in order 1 → 2 → 3 → Energy → Heart → Smash. Card effects requiring a player decision appear in the action tray.",
  "THẺ SỞ HỮU":"OWNED CARDS",
  "Xem 98 lá bài 3D trong Card Atelier":"View 98 physical cards in Card Atelier",
  "xoay, lật, phóng to và xuất hình render 3840×2160. Chỉ mô phỏng vật thể lá bài và mặt in; không dựng nhân vật nổi.":
    "rotate, flip, zoom and export a 3840×2160 render. Cards are modeled as physical objects; no raised character models.",
  "· xoay, lật, phóng to và xuất hình render 3840×2160. Chỉ mô phỏng vật thể lá bài và mặt in; không dựng nhân vật nổi.":
    "· rotate, flip, zoom and export a 3840×2160 render. Cards have real physical geometry but no raised character models.",
  "Cách chơi:":"How to play:",
  "Ở lượt TUNG, nhấn Tung và chạm xúc xắc để giữ, tối đa 3 lần. Nhấn Chốt để xử lý kết quả. Ở lượt MUA, chọn thẻ trực tiếp trên bàn hoặc mở Chợ; kết lượt khi xong. Nếu bị đánh khi đang ở Tokyo, chọn ở lại hoặc rời Tokyo khi thanh phản ứng xuất hiện. Vào Tokyo nhận điểm, thắng khi đạt 20 VP hoặc là Monster sống cuối cùng. ♥ hồi máu đến giới hạn HP của chế độ khi không ở Tokyo. VP là điểm chiến thắng, không phải XP.":
    "During ROLL, roll up to 3 times, tapping dice to hold them, then RESOLVE the results. During BUY, select a physical card or open MARKET, then end your turn. If attacked while in Tokyo, choose to stay or yield when the reaction tray appears. Enter Tokyo to gain points; win with 20 VP or as the last surviving Monster. Hearts restore HP up to the chosen mode's cap while outside Tokyo. VP means Victory Points, not XP.",
  "PHÍM TẮT":"KEYBOARD SHORTCUTS",
  "Tung / tung lại":"Roll / reroll",
  "Giữ / thả xúc xắc":"Hold / release dice",
  "Chốt Roll":"Resolve Roll",
  "Kết lượt":"End turn",
  "Đưa camera tới chợ (1–3 chọn thẻ khi mua)":"Open market camera (1–3 select cards to buy)",
  "Mua / xem thẻ đã chọn":"Buy / inspect selected card",
  "Bộ thẻ / Evolution":"Collection / Evolution",
  "Đổi góc kế tiếp / trở về toàn bàn":"Cycle camera / reset full table",
  "Di chuyển camera trong mọi pha (hoặc ↑↓←→)":"Move camera in every phase (or ↑↓←→)",
  "Xoay và nghiêng camera (hoặc Shift + mũi tên)":"Orbit and tilt camera (or Shift + arrows)",
  "Thu nhỏ / phóng to (hoặc − / +)":"Zoom out / in (or − / +)",
  "Mở nhật ký lượt chơi":"Open match log",
  "Dice Token / reroll đặc biệt":"Dice Token / special reroll",
  "Đóng khung / trợ giúp":"Close panel / help",
  "Mũi tên hoặc WASD di chuyển camera ở mọi pha. Shift+WASD xoay, Z/X thu phóng. R tung, Q/Enter chốt, E kết lượt. Mở nút ✥ để hiện điều khiển cảm ứng; giữ nút để di chuyển liên tục. Kéo để xoay, chuột giữa/phải để pan, cuộn để zoom. Esc đóng bảng phụ; phản ứng chiến thuật vẫn phải do người chơi lựa chọn.":
    "Arrow keys or WASD move the camera in every phase; Shift+WASD orbits, Z/X zooms, R rolls, Q/Enter resolves and E ends a turn. Open ✥ for touch controls and hold a button for continuous movement. Drag to orbit, middle/right mouse to pan, scroll to zoom. Escape closes panels; players still choose all tactical reactions.",
  "BẮT ĐẦU VÁN MỚI →":"START NEW GAME →",
  "Đọc hiệu ứng hoặc xem bản lớn trước khi chọn. Chỉ nút CHỌN THẺ mới xác nhận.":
    "Read the effect or enlarge the card first. Only CHOOSE CARD confirms a choice.",
  "Chỉ người chơi được nêu ở trên quyết định phản ứng.":
    "Only the named player may choose this reaction.",
  "PRINT CATALOG":"PRINT CATALOG",
  "Mô tả gốc (tiếng Anh):":"Original printed rules (English):",
  "Mô tả gốc:":"Original rules:",
  "Chưa có mô tả dạng chữ. Đọc nội dung trên bản in của thẻ.":
    "No text description available. Read the card print.",
  "Không còn hợp lệ":"No longer valid",
  "Hành động không còn hợp lệ":"This action is no longer valid",
  "Chưa đủ Energy hoặc chưa thể mua thẻ này":
    "Insufficient Energy or this card cannot be purchased yet",
  "Hoàn tất phản ứng thẻ trước":"Resolve the card reaction first",
  "Nhận sát thương":"Take damage",
  "Điểm chiến thắng":"Victory Points",
  "Hồi máu":"Heal",
  "Nhận năng lượng":"Gain Energy",
  "Mất năng lượng":"Lose Energy",
  "Đã chi năng lượng":"Energy spent",
  "Nhận token":"Gain Dice Token",
  "Mất điểm chiến thắng":"Lose Victory Points",
  "Nhường Tokyo":"Yield Tokyo",
  "Ván đã kết thúc":"Match finished",
  "Bắt đầu ván":"Match started",
  "Thắng thi Smash":"Won the Smash contest",
  "Đến lượt":"Turn:",
  "Năng lượng":"Energy",
  "Tìm theo tên thẻ":"Search by card name",
  "Thư viện 98 thẻ":"98-card library",
  "Hiệu ứng:":"Effect:",
  "Hiệu ứng (tiếng Việt):":"Effect (Vietnamese):",
  "Xem bản in để đọc hiệu ứng.":"View the printed card to read its effect.",
  "Thẻ đang chọn":"Selected card",
  "Bản in thẻ phóng to":"Enlarged printed card",
  "Điểm chiến thắng":"Victory Points",
  "Đang giữ":"Held",
  "chưa tung":"not rolled",
  "đang giữ":"held",
  "chưa giữ":"not held",
  "Đã hết lượt":"Turn ended",
  "Không đủ năng lượng":"Insufficient Energy",
  "Lọc loại thẻ":"Filter card category",
  "Chọn thẻ 3D":"Select a 3D card",
  "Mô hình vật lý của lá bài 3D":"Physical 3D card model",
  "Lật mô hình thẻ":"Flip physical card",
  "Trở lại góc camera ban đầu":"Reset the camera",
  "Xuất ảnh 3840 x 2160":"Export 3840 × 2160 image",
  "Kéo để xoay 3D, lăn để phóng to":"Drag to rotate in 3D, scroll to zoom",
});
const EN_TO_VI=Object.freeze({
  ...Object.fromEntries(Object.entries(VI_TO_EN).map(([vi,en])=>[en,vi])),
  "PRINT CATALOG":"DANH MỤC THẺ IN",
  "2026 PRINT SCAN · 4032PX DERIVED ON DEMAND":
    "BẢN IN 2026 · 4032 PX NÂNG CỠ KHI MỞ",
});
const watchedText=new WeakMap();
const watchedAttrs=new WeakMap();
let language="vi";
let cardTranslations=new Map();
let cardByName=new Map();
let cardByDescription=new Map();
let loaded=false;

export function getLanguage(){return language;}
export function setLanguage(next,{persist=true}={}){
  if(!LANGUAGES.includes(next))throw new TypeError("Language must be vi or en");
  language=next;
  if(typeof document!=="undefined"){
    document.documentElement.lang=next;
    document.documentElement.dataset.language=next;
  }
  if(persist&&typeof localStorage!=="undefined"){
    try{localStorage.setItem(STORAGE_KEY,next);}catch{/* privacy mode */}
  }
  if(typeof window!=="undefined")
    window.dispatchEvent(new CustomEvent("s7:languagechange",{detail:{language:next}}));
  return next;
}
export function initializeLanguage(){
  const query=typeof location==="undefined"?null:
    new URLSearchParams(location.search).get("lang");
  let stored=null;
  try{stored=localStorage.getItem(STORAGE_KEY);}catch{/* private browsing */}
  language=LANGUAGES.includes(query)?query:LANGUAGES.includes(stored)?stored:"vi";
  if(typeof document!=="undefined"){
    document.documentElement.lang=language;
    document.documentElement.dataset.language=language;
  }
  return language;
}
export async function loadCardTranslations(){
  if(loaded)return cardTranslations.size;
  try{
    const response=await fetch(new URL("./cards.vi.json",import.meta.url));
    if(!response.ok)throw new Error("Card translations HTTP "+response.status);
    const raw=await response.json();
    const entries=Array.isArray(raw)?raw:
      Array.isArray(raw.cards)?raw.cards:Object.entries(raw.cards??raw);
    const next=new Map();
    for(const entry of entries){
      const id=Array.isArray(entry)?entry[0]:entry.id;
      const item=Array.isArray(entry)?entry[1]:entry;
      if(id&&item&&typeof item.name==="string"&&
        typeof item.description==="string")next.set(id,item);
    }
    cardTranslations=next;
    loaded=true;
    return next.size;
  }catch(error){
    console.warn("VI card translations unavailable:",String(error));
    return 0;
  }
}
export function localizedCard(card,lang=language){
  if(!card||lang!=="vi")return card;
  const vi=cardTranslations.get(card.id);
  if(!vi)return card;
  // Printed and displayed card names remain the original English titles.
  // Only effect/rules prose is translated; original icon artwork is used
  // in the baked VI face. Do not localize character names or card titles.
  return {...card,name:card.name,description:vi.description,
    preview:printedVietnameseCardPath(card.id,"preview"),
    derived4k:printedVietnameseCardPath(card.id,"4k"),
  };
}
export function printedVietnameseCardPath(id,quality="preview"){
  if(!/^[a-z0-9-]+$/.test(id)||
    !["preview","4k"].includes(quality))
    throw new TypeError("Unsupported printed card ID or image quality");
  // Only the mechanism text changes by default. The previous full-card
  // translated-name and original-background experimental editions remain
  // viewable by explicit query flags for regression comparison.
  const requested=typeof location!=="undefined"?
    new URLSearchParams(location.search).get("printEdition"):null;
  const edition=requested==="restored"?"vi-print-restored":
    requested==="legacy"?"vi-print":"vi-mechanics-only";
  return "assets/card-scans/atlas-cards/"+edition+"/"+quality+"/"+id+".webp";
}
export function localizedCardName(card,lang=language){
  return localizedCard(card,lang)?.name??"";
}
export function localizedCardDescription(card,lang=language){
  return localizedCard(card,lang)?.description??"";
}
export function cardTranslationCount(){return cardTranslations.size;}

/**
 * An exact/pattern translation of existing Vietnamese display copy. The
 * S6 action labels are never fed back into the engine.
 */
function translateViToEn(value){
  if(Object.hasOwn(VI_TO_EN,value))return VI_TO_EN[value];
  const trimmed=value.trim();
  if(Object.hasOwn(VI_TO_EN,trimmed))
    return value.replace(trimmed,VI_TO_EN[trimmed]);
  return value
    .replace(/^(\d+) người$/,"$1 players")
    .replace(/^Đến lượt (.+)$/,"$1's turn")
    .replace(/^Bắt đầu ván · (\d+) HP$/,"Match started · $1 HP")
    .replace(/^Thẻ mới · (\d+) Energy$/,"New card · $1 Energy")
    .replace(/^([^\n]+) · Lượt (\d+)$/,"$1 · Turn $2")
    .replace(/^LƯỢT (\d+)(.*)$/,"TURN $1$2")
    .replace(/^Lượt (\d+)(.*)$/,"Turn $1$2")
    .replace(/^TUNG LẠI (.*)$/,"REROLL $1")
    .replace(/^THẮNG · (.*)$/,"WIN · $1")
    .replace(/^WINNER · (.*)$/,"WINNER · $1")
    .replace(/^THẺ (.+) gây sát thương$/,"Card $1 deals damage")
    .replace(/^([^\n]+) chiến thắng$/,"$1 wins")
    .replace(/^([^\n]+) bị loại$/,"$1 eliminated")
    .replace(/^([^\n]+) vào Tokyo$/,"$1 enters Tokyo")
    .replace(/^([^\n]+) rời Tokyo$/,"$1 leaves Tokyo")
    .replace(/^([^\n]+) mua (.+)$/,"$1 bought $2")
    .replace(/^([^\n]+) kích hoạt (.+)$/,"$1 activated $2")
    .replace(/^Xúc xắc (\d+) /,"Die $1 ")
    .replace(/^Đã chọn (\d+) người chơi.*$/,"Selected $1 players · start a new game to apply");
}
function translateEnToVi(value){
  if(Object.hasOwn(EN_TO_VI,value))return EN_TO_VI[value];
  if(value.startsWith("PRINT CATALOG · "))
    return value.replace("PRINT CATALOG · ","DANH MỤC THẺ IN · ");
  if(cardByDescription.has(value))return cardByDescription.get(value);
  if(cardByName.has(value))return cardByName.get(value);
  if(!cardByName.size)return value;
  // Only replace complete source card-title tokens, not partial substrings
  // of generic words. This also localizes English card names embedded in
  // an otherwise Vietnamese choice prompt or feedback line.
  let result=value;
  for(const [en,vi] of [...cardByName].sort((a,b)=>b[0].length-a[0].length)){
    if(!result.includes(en))continue;
    const escaped=en.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
    const pattern=new RegExp("(?<![\\p{L}])"+escaped+"(?![\\p{L}])","gu");
    result=result.replace(pattern,vi);
  }
  return result;
}
export function localizeDisplayText(input,lang=language){
  const value=String(input??"");
  return lang==="en"?translateViToEn(value):translateEnToVi(value);
}
export function updateCardLookup(originalCards){
  cardByName=new Map();cardByDescription=new Map();
  for(const card of originalCards){
    const translation=cardTranslations.get(card.id);
    if(!translation)continue;
    // Names are not translated even inside pending card-effect prompts.
    if(card.description)cardByDescription.set(card.description,translation.description);
  }
}
/**
 * Localize ordinary DOM text/accessible labels without removing buttons,
 * input state or event listeners. Preserve each node's authored VI text for
 * reversible switching. Dynamic HUD updates are tracked as new originals.
 */
export function localizeDocument(root=document){
  const top=root.nodeType===9?root.documentElement:root;
  if(!top)return;
  const walker=document.createTreeWalker(top,NodeFilter.SHOW_TEXT,{
    acceptNode(node){
      if(!node.textContent.trim()||
        node.parentElement?.closest("script,style,textarea,code,pre,svg"))
        return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
  for(const node of nodes){
    const current=node.textContent;
    const cached=watchedText.get(node);
    const original=cached&&current===cached.applied?cached.original:current;
    const value=localizeDisplayText(original);
    if(current!==value)node.textContent=value;
    watchedText.set(node,{original,applied:value});
  }
  const elements=top.querySelectorAll("*");
  for(const element of elements){
    let cache=watchedAttrs.get(element);
    if(!cache){cache=new Map();watchedAttrs.set(element,cache);}
    for(const attr of ["title","aria-label","placeholder"]){
      const current=element.getAttribute(attr);
      if(current===null)continue;
      const state=cache.get(attr);
      const original=state&&current===state.applied?state.original:current;
      const value=localizeDisplayText(original);
      if(value!==current)element.setAttribute(attr,value);
      cache.set(attr,{original,applied:value});
    }
  }
  for(const element of top.querySelectorAll("[data-lang]")){
    const selected=element.dataset.lang===language;
    element.setAttribute("aria-pressed",String(selected));
    element.setAttribute("aria-current",selected?"true":"false");
  }
}
export function bindLanguageControls(root=document){
  for(const element of root.querySelectorAll("[data-lang]")){
    if(element.dataset.langBound==="true")continue;
    element.dataset.langBound="true";
    element.addEventListener("click",()=>setLanguage(element.dataset.lang));
  }
  localizeDocument(root);
}
