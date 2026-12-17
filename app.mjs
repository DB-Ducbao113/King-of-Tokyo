import { TokyoGame, MONSTERS, ICONS } from "./game.mjs";

const root = document.querySelector("#app");
let game = null;
let selected = "godzilla";
let bots = 2;
let guideOpen = false;
let flash = "";

const esc = value => String(value).replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

const icon = (name, className = "") => {
  const paths = {
    crown: '<path d="m2 8 5 4 5-7 5 7 5-4-2 11H4L2 8Z"/><path d="M4 22h16"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 1 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
    bolt: '<path d="m13 2-9 12h8l-1 8 9-12h-8l1-8Z"/>',
    sword: '<path d="m14 4 6 6-11 11-6 1 1-6L15 5"/><path d="m14 4 2-2 6 6-2 2"/>',
    dice: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1"/><circle cx="16" cy="16" r="1"/><circle cx="12" cy="12" r="1"/>',
    refresh: '<path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 7l2 5M4 12l2 5a7 7 0 0 0 12.5-2"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 11v6M12 7h.01"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/>'
  };
  return '<svg class="' + className + '" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + "</svg>";
};

function monsterArt(monster, small = false) {
  const id = monster.id;
  const wings = ["mothra", "rodan", "ghidorah"].includes(id);
  const mechanical = id === "mechagodzilla";
  const horns = ["ghidorah", "hedorah"].includes(id);
  const body = wings
    ? '<path d="M58 77Q25 12 8 32Q12 71 50 84Q9 85 23 117Q45 112 59 91Q68 112 89 117Q102 84 70 84Q110 64 109 32Q85 22 62 77Z" opacity=".28"/>'
    : '<path d="M53 74Q43 38 32 38L40 54L27 51L39 68L29 67L43 83L21 104L37 106L50 91Z" opacity=".3"/>';
  return '<svg class="monster-art' + (small ? " mini" : "") + '" viewBox="0 0 120 140" role="img" aria-label="Minh họa hình học ' + esc(monster.name) + '">' +
    '<g fill="currentColor">' + body +
    (horns ? '<path d="M49 48 38 19 59 34 73 18 72 52Z"/>' : '<path d="m47 52-8-25 16 16 10-22 9 29Z"/>') +
    '<path d="M45 55Q36 65 39 87L22 112 39 115 54 100 66 100 79 117 96 112 77 84Q82 63 69 56Z"/>' +
    '<path d="M42 83 25 75 18 81 38 97ZM78 83 97 73 103 82 83 96Z"/>' +
    '<path d="M44 47Q44 33 61 33Q82 33 81 56L74 72H51Q41 64 44 47Z"/>' +
    (mechanical ? '<path fill="#132428" d="M48 44h26v7H48zM55 60h13v4H55z"/>' : '<path fill="#132428" d="M50 48h8v4h-8zM67 48h8v4h-8zM57 64l5 5 5-5Z"/>') +
    '</g><path d="M43 119h38" fill="none" stroke="currentColor" stroke-width="2" opacity=".35"/>' +
    "</svg>";
}

function shellHeader() {
  return '<header class="site-header"><div class="brand"><span class="brand-seal">怪</span><span class="brand-copy"><strong>KAIJU <i>／</i> TOKYO</strong><small>THE MONSTER TABLETOP EXPERIMENT</small></span></div>' +
    '<div class="header-actions"><span class="prototype-tag"><i></i> FAN-MADE / PLAYTEST 0.1</span>' +
    '<button class="icon-button" data-act="guide" aria-label="Luật chơi">' + icon("info") + '</button>' +
    '<button class="restart-button" data-act="reset">' + icon("refresh") + '<span>Ván mới</span></button></div></header>';
}

function welcome() {
  return '<main class="welcome-page">' +
    '<div class="welcome-orbit"></div><div class="welcome-topline"><span>1954 — ∞</span><span>ORIGINAL DIGITAL FAN PROTOTYPE</span><span>東京 / JAPAN</span></div>' +
    '<div class="welcome-headline"><div class="micro-heading"><span class="line"></span> THE KING OF MONSTERS <span class="line"></span></div>' +
    '<h1>LET THEM<br><em>FIGHT.</em></h1><p>Giành lấy Tokyo. Tung xúc xắc. Tiến hóa. Trở thành con quái vật cuối cùng đứng vững.</p></div>' +
    '<section class="picker"><div class="picker-heading"><div><span class="chapter">01 / CHOOSE YOUR KAIJU</span><h2>Chọn quái vật</h2></div><p>Sáu huyền thoại. Một ngai vàng.</p></div>' +
    '<div class="monster-picker">' + MONSTERS.map(m =>
      '<button class="monster-option ' + (m.id === selected ? "selected" : "") + '" style="--accent:' + m.color + '" data-select="' + m.id + '" aria-pressed="' + (m.id === selected) + '">' +
      '<span class="monster-option-id">' + esc(m.faction) + '</span>' + monsterArt(m) +
      '<strong>' + esc(m.name) + '</strong><small>' + esc(m.title) + '</small><span class="option-check">↗</span></button>'
    ).join("") + '</div>' +
    '<div class="picker-footer"><div class="bot-picker"><span class="chapter">02 / PLAYER COUNT</span><label for="bots">Đối thủ máy</label><div class="counter"><button data-act="less" aria-label="Giảm đối thủ">−</button><span>' + bots + '</span><button data-act="more" aria-label="Tăng đối thủ">+</button></div><small>' + (bots + 1) + ' người chơi · 1 người + ' + bots + ' máy</small></div>' +
    '<button class="primary-button launch" data-act="start"><span>BẮT ĐẦU TRẬN ĐẤU</span>' + icon("arrow") + '</button></div></section>' +
    '<p class="welcome-footer">Gameplay lấy cảm hứng từ King of Tokyo: Godzilla (IELLO / Toho, 2026). Tranh, thẻ mẫu và giao diện do prototype tự tạo.</p></main>';
}

function playerCard(p) {
  const active = game.active.index === p.index;
  const pct = Math.max(0, (p.hp / 10) * 100);
  return '<article class="player-card ' + (active ? "is-active " : "") + (!p.alive ? "is-dead" : "") + '" style="--accent:' + p.color + '">' +
    '<div class="player-portrait">' + monsterArt(p, true) + '<span class="player-num">0' + (p.index + 1) + '</span></div>' +
    '<div class="player-details"><div class="player-top"><strong>' + esc(p.name) + '</strong><span>' + (p.human ? "YOU" : "CPU") + '</span></div>' +
    '<div class="player-statline"><span>' + icon("heart") + ' ' + p.hp + ' HP</span><span>' + icon("crown") + ' ' + p.vp + '/20</span><span>' + icon("bolt") + ' ' + p.energy + '</span></div>' +
    '<div class="health-meter"><span style="width:' + pct + '%"></span></div>' +
    (p.tokyo !== null ? '<span class="location-label">● ' + (p.tokyo === "city" ? "TOKYO CITY" : "TOKYO BAY") + '</span>' : "") +
    (!p.alive ? '<span class="dead-label">ELIMINATED</span>' : "") + '</div></article>';
}

function token(p) {
  return '<div class="kaiju-token" style="--accent:' + p.color + '" title="' + esc(p.name) + '">' + monsterArt(p, true) + '<span>' + esc(p.name) + '</span></div>';
}

function tokyoBoard() {
  const city = game.inTokyo.find(p => p.tokyo === "city");
  const bay = game.inTokyo.find(p => p.tokyo === "bay");
  const skyline = Array.from({ length: 29 }, (_, i) => {
    const h = 17 + ((i * 41 + 13) % 69);
    return '<i style="--h:' + h + '%;--delay:' + (i % 9) + '"></i>';
  }).join("");
  return '<section class="battlefield"><div class="board-heading"><div><span class="chapter">BATTLEFIELD / 東京都</span><h2>THE CITY IS <em>YOURS.</em></h2></div><div class="round-marker"><small>ROUND</small><strong>' + String(game.round).padStart(2, "0") + '</strong></div></div>' +
    '<div class="map-stage"><div class="map-grid"></div><div class="map-coordinates">35°41′ N / 139°41′ E<br>SECTOR — TYO 01</div>' +
    '<div class="sun-disc"></div><div class="skyline skyline-far">' + skyline + '</div><div class="skyline skyline-near">' + skyline + '</div>' +
    '<div class="district district-city"><span class="district-label">01 / TOKYO CITY</span>' +
    (city ? token(city) : '<span class="vacant">UNCLAIMED</span>') + '</div>' +
    '<div class="district district-bay ' + (game.players.length < 5 ? "inactive" : "") + '"><span class="district-label">02 / TOKYO BAY</span>' +
    (bay ? token(bay) : '<span class="vacant">' + (game.players.length < 5 ? "5–6 PLAYERS" : "UNCLAIMED") + '</span>') + '</div>' +
    '<div class="map-caption"><span>破壊 / CONQUEST</span><span>HEALTH OR GLORY. CHOOSE ONE.</span></div></div>' +
    '<div class="board-status"><span class="status-signal"></span><strong>' + esc(game.phase === "finished" ? "TRẬN ĐẤU KẾT THÚC" : game.active.name + " ĐANG HÀNH ĐỘNG") + '</strong>' +
    '<span class="status-description">' + (game.phase === "roll" ? "Tung xúc xắc và lựa chọn chiến thuật" : game.phase === "buy" ? "Mua thẻ hoặc kết thúc lượt" : game.phase === "yield" ? "Quyết định giữ hay nhường Tokyo" : game.phase === "draft" ? "Chọn tiến hóa" : "Đã xác định người chiến thắng") + '</span></div></section>';
}

function dieCard(face, index) {
  const held = game.held[index];
  return '<button class="die ' + (face === "heart" ? "is-heart" : face === "claw" ? "is-claw" : face === "energy" ? "is-energy" : "") + (held ? " is-held" : "") + '" ' +
    'data-die="' + index + '" ' + (game.rollCount < 1 || game.rollCount >= 3 || game.phase !== "roll" || !game.active.human ? "disabled" : "") + ' aria-pressed="' + held + '">' +
    '<span>' + (face === null ? "?" : ICONS[face]) + '</span><small>' + (held ? "LOCKED" : face === "heart" ? "HEAL" : face === "claw" ? "SMASH" : face === "energy" ? "ENERGY" : "POINT") + '</small></button>';
}

function dicePanel() {
  const isHuman = game.active.human;
  const canRoll = game.phase === "roll" && isHuman && game.rollCount < 3;
  const canResolve = game.phase === "roll" && isHuman && game.rollCount > 0;
  const canEnd = game.phase === "buy" && isHuman;
  return '<section class="action-panel"><div class="panel-top"><div><span class="chapter">COMBAT / TURN ' + String(game.turn).padStart(2, "0") + '</span><h2>CONTROL THE ROLL</h2></div><span class="roll-indicator">' + game.rollCount + ' <i>/</i> 3 ROLLS</span></div>' +
    '<div class="dice-row">' + game.dice.map(dieCard).join("") + '</div>' +
    '<div class="dice-footnote">' + icon("info") + ' Chạm xúc xắc để khóa/mở khóa. Được tung lại tối đa 2 lần.</div>' +
    '<div class="action-buttons"><button class="secondary-button" data-act="roll" ' + (!canRoll ? "disabled" : "") + '>' + icon("dice") + (game.rollCount ? "TUNG LẠI" : "TUNG XÚC XẮC") + '</button>' +
    '<button class="primary-button" data-act="' + (canEnd ? "end" : "resolve") + '" ' + (!(canResolve || canEnd) ? "disabled" : "") + '>' +
    (canEnd ? "KẾT THÚC LƯỢT" : "CHỐT XÚC XẮC") + icon("arrow") + '</button></div></section>';
}

function cardMarkup(card, i) {
  const canBuy = game.phase === "buy" && game.active.human && game.active.energy >= game.cardCost(card);
  return '<article class="power-card ' + (card.type === "event" ? "event-card" : "") + '">' +
    '<div class="power-card-top"><span>' + (card.type === "event" ? "EVENT / ACTIVE" : card.type === "keep" ? "PERMANENT" : "ONE-TIME") + '</span><b>' + icon("bolt") + game.cardCost(card) + '</b></div>' +
    '<div class="power-art"><span>' + (card.type === "event" ? "!" : card.type === "keep" ? "✧" : "✺") + '</span><div class="power-orbit"></div></div>' +
    '<h3>' + esc(card.name) + '</h3><p>' + esc(card.desc) + '</p>' +
    '<button class="buy-button" data-buy="' + i + '" ' + (!canBuy ? "disabled" : "") + '>' + (card.type === "event" ? "XỬ LÝ SỰ KIỆN" : "MUA THẺ") + ' <span>↗</span></button></article>';
}

function marketPanel() {
  return '<aside class="market-panel"><div class="market-head"><span class="chapter">ARSENAL / EXCHANGE</span><h2>POWER <em>MARKET</em></h2><p>Thu thập năng lượng để mua nâng cấp hoặc giải quyết sự kiện đang diễn ra.</p></div>' +
    '<div class="market-grid">' + game.market.map(cardMarkup).join("") + '</div>' +
    '<button class="refresh-market" data-act="refresh" ' + (game.phase !== "buy" || !game.active.human || game.active.energy < 2 || game.market.every(c => c.type === "event") ? "disabled" : "") + '>' + icon("refresh") + ' ĐỔI THẺ THƯỜNG <span>−2 ' + icon("bolt") + '</span></button>' +
    '<div class="evolution-panel"><div class="evo-heading"><span>EVOLUTION DECK</span><b>' + game.players[0].hand.length + ' CARD(S)</b></div>' +
    (game.players[0].hand.length ? game.players[0].hand.map((card, index) =>
      '<div class="evolution-chip"><div><b>' + esc(card.name) + '</b><small>' + esc(card.desc) + '</small></div><button data-evo="' + index + '" ' +
      (game.active.human && ["roll", "buy"].includes(game.phase) ? "" : "disabled") + '>DÙNG</button></div>').join("") :
      '<p class="empty-evo">Tung ít nhất 3 mặt Máu trong một lượt để nhận tiến hóa.</p>') + '</div></aside>';
}

function overlays() {
  if (guideOpen) return '<div class="modal-backdrop"><div class="guide-modal"><span class="chapter">RULES / FIELD GUIDE</span><h2>CHIẾN DỊCH TOKYO</h2>' +
    '<p>Phiên bản thử nghiệm cho 1 người và bot, dựa trên luật nền King of Tokyo: Godzilla (2026).</p>' +
    '<div class="rule-grid"><div><b>01 · XÚC XẮC</b><p>Đổ sáu viên tối đa ba lần. Ba số giống nhau cho điểm bằng số đó; mỗi viên cùng số bổ sung cho thêm một điểm.</p></div>' +
    '<div><b>02 · TẤN CÔNG</b><p>Vuốt tấn công quái vật ở phía đối diện Tokyo. Quái vật trong Tokyo không thể hồi máu bằng xúc xắc.</p></div>' +
    '<div><b>03 · CHIẾM TOKYO</b><p>Vào Tokyo nhận 1 điểm, bắt đầu lượt tại Tokyo nhận 2 điểm. Với hai người, các thưởng này đổi thành năng lượng.</p></div>' +
    '<div><b>04 · TIẾN HÓA</b><p>Ba mặt Máu cho một lượt chọn tiến hóa. Bạn thắng với 20 điểm hoặc là quái vật cuối cùng sống sót.</p></div></div>' +
    '<p class="legal-note">Các hiệu ứng thẻ sức mạnh và tiến hóa trong bản thử nghiệm là dữ liệu minh họa tự thiết kế.</p>' +
    '<button class="primary-button" data-act="guide">ĐÃ HIỂU' + icon("arrow") + '</button></div></div>';
  if (game && game.phase === "draft" && game.draft && game.draft.playerIndex === 0) {
    return '<div class="modal-backdrop"><div class="draft-modal"><span class="chapter">EVOLUTION / MUTATION</span><h2>' + esc(game.draft.title) + '</h2><p>Mỗi lần nhận tiến hóa, giữ lại một trong hai thẻ.</p>' +
      '<div class="draft-choices">' + game.draft.choices.map((card, i) =>
        '<button class="draft-choice" data-pick="' + i + '"><span>' + (card.duration === "permanent" ? "PERMANENT" : "TEMPORARY") + '</span><div class="draft-sigil">✦</div><h3>' + esc(card.name) + '</h3><p>' + esc(card.desc) + '</p><strong>CHỌN THẺ ↗</strong></button>'
      ).join("") + '</div></div></div>';
  }
  if (game && game.phase === "yield") {
    const p = game.players[game.pendingYield];
    return '<div class="modal-backdrop"><div class="yield-modal"><span class="chapter">DECISION / TOKYO UNDER SIEGE</span>' +
      '<h2>TOKYO ĐANG BỊ TẤN CÔNG</h2><p>' + esc(p.name) + ' còn ' + p.hp + ' máu. Bạn có thể rời Tokyo ngay sau khi nhận sát thương từ xúc xắc của đối thủ.</p>' +
      '<div class="yield-actions"><button class="secondary-button" data-yield="stay">TRỤ LẠI</button><button class="primary-button" data-yield="leave">RÚT KHỎI TOKYO' + icon("arrow") + '</button></div></div></div>';
  }
  if (game && game.phase === "finished") {
    const win = game.winner;
    return '<div class="modal-backdrop"><div class="finish-modal"><span class="chapter">BATTLE RESULT / FIN</span><div class="finish-crown">' + icon("crown") + '</div>' +
      '<h2>' + (win && win.human ? "YOU RULE TOKYO." : "TOKYO HAS A KING.") + '</h2><p>' + (win ? esc(win.name) + " chiến thắng với " + win.vp + " điểm và " + win.hp + " máu còn lại." : "Không có quái vật sống sót.") + '</p>' +
      '<button class="primary-button" data-act="reset">CHƠI VÁN KHÁC' + icon("arrow") + '</button></div></div>';
  }
  return "";
}

function gamePage() {
  return '<main class="game-page"><div class="top-meta"><span>FIELD REPORT / 2026</span><span>TOKYO DEFENSE GRID / LIVE</span><span>' + (game.alive.length) + " / " + game.players.length + ' SURVIVING</span></div>' +
    '<div class="game-layout"><aside class="roster-panel"><div class="panel-heading"><span class="chapter">ENTITIES / ROSTER</span><h2>THE CONTENDERS</h2></div>' +
    '<div class="player-list">' + game.players.map(playerCard).join("") + '</div>' +
    '<div class="roster-legend"><span>' + icon("heart") + ' SINH LỰC</span><span>' + icon("crown") + ' DANH VỌNG</span><span>' + icon("bolt") + ' NĂNG LƯỢNG</span></div></aside>' +
    tokyoBoard() + marketPanel() + '</div>' +
    '<div class="game-bottom">' + dicePanel() + '<section class="activity-log"><div class="log-head"><span class="chapter">FIELD TELEMETRY</span><h2>BATTLE LOG</h2></div><div class="log-scroll">' +
    game.log.slice(0, 7).map((entry, i) =>
      '<p class="' + (i === 0 ? "latest" : "") + '"><span>' + String(entry.turn).padStart(2, "0") + '</span>' + esc(entry.message) + '</p>').join("") +
    '</div></section></div></main>';
}

function render() {
  root.innerHTML = shellHeader() + (game ? gamePage() : welcome()) + overlays() +
    (flash ? '<div class="toast" role="status">' + esc(flash) + '</div>' : "");
  flash = "";
}

function driveBots() {
  let safety = 0;
  while (game && game.phase !== "finished" && !game.active.human && safety++ < 20) {
    if (game.phase === "roll") game.botRoll();
    if (game.phase === "yield") break;
    if (game.phase === "buy") game.botBuy();
  }
  if (safety >= 20) console.error("Bot turn safety limit reached");
}

function applyAction(button) {
  if (button.dataset.select) { selected = button.dataset.select; render(); return; }
  if (button.dataset.act === "reset") { game = null; guideOpen = false; render(); return; }
  if (button.dataset.act === "guide") { guideOpen = !guideOpen; render(); return; }
  if (button.dataset.act === "less") { bots = Math.max(1, bots - 1); render(); return; }
  if (button.dataset.act === "more") { bots = Math.min(5, bots + 1); render(); return; }
  if (button.dataset.act === "start") { game = new TokyoGame({ monster: selected, bots }); render(); return; }
  if (!game || guideOpen) return;
  if (button.dataset.pick !== undefined) game.pickEvolution(Number(button.dataset.pick));
  if (button.dataset.die !== undefined) game.toggleHold(Number(button.dataset.die));
  if (button.dataset.buy !== undefined) {
    if (!game.buyCard(Number(button.dataset.buy))) flash = "Không đủ năng lượng hoặc chưa đến lượt.";
    driveBots();
  }
  if (button.dataset.evo !== undefined) game.playEvolution(Number(button.dataset.evo));
  if (button.dataset.yield) {
    game.decideYield(button.dataset.yield === "leave");
    driveBots();
  }
  if (button.dataset.act === "roll") game.rollDice();
  if (button.dataset.act === "resolve") game.resolveDice();
  if (button.dataset.act === "refresh") { game.refreshMarket(); driveBots(); }
  if (button.dataset.act === "end") { game.endTurn(); driveBots(); }
  render();
}

root.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (button && !button.disabled) applyAction(button);
});
render();
