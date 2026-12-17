// Original, fan-made mechanics prototype. Power and Evolution card effects are illustrative.
export const MONSTERS = [
  { id: "godzilla", name: "GODZILLA", title: "Vua của quái vật", color: "#82d9b6", symbol: "G", faction: "ATOMIC" },
  { id: "ghidorah", name: "KING GHIDORAH", title: "Rồng ba đầu", color: "#e8b765", symbol: "K", faction: "STORM" },
  { id: "mothra", name: "MOTHRA", title: "Nữ hoàng bầu trời", color: "#e6a4c2", symbol: "M", faction: "CELESTIAL" },
  { id: "rodan", name: "RODAN", title: "Cánh lửa cổ đại", color: "#d97c65", symbol: "R", faction: "VOLCANIC" },
  { id: "hedorah", name: "HEDORAH", title: "Bóng tối ô nhiễm", color: "#b4a4d6", symbol: "H", faction: "TOXIC" },
  { id: "mechagodzilla", name: "MECHAGODZILLA", title: "Cỗ máy hủy diệt", color: "#92bfe3", symbol: "MG", faction: "MECHA" }
];

export const FACES = ["1", "2", "3", "energy", "claw", "heart"];
export const ICONS = { "1": "1", "2": "2", "3": "3", energy: "ϟ", claw: "✦", heart: "♥" };

// An original sample market; it is NOT a transcription of the licensed card deck.
export const POWER_CARDS = [
  { id: "armor", name: "Giáp thiên thạch", cost: 5, type: "keep", effect: "armor", desc: "Giảm 1 sát thương mỗi đòn nhận." },
  { id: "talon", name: "Móng vuốt thép", cost: 5, type: "keep", effect: "talon", desc: "+1 sát thương nếu có ít nhất một mặt Vuốt." },
  { id: "capacitor", name: "Lõi phản ứng", cost: 4, type: "keep", effect: "capacitor", desc: "+1 năng lượng khi có ít nhất một mặt Sét." },
  { id: "antenna", name: "Ăng-ten chiến thuật", cost: 4, type: "keep", effect: "antenna", desc: "+1 điểm khi có ít nhất một bộ số hợp lệ." },
  { id: "medkit", name: "Tái tạo tế bào", cost: 3, type: "discard", effect: "heal", value: 3, desc: "Hồi ngay 3 máu, tối đa 10." },
  { id: "reactor", name: "Hút năng lượng", cost: 3, type: "discard", effect: "energy", value: 3, desc: "Nhận ngay 3 năng lượng." },
  { id: "broadcast", name: "Truyền hình trực tiếp", cost: 4, type: "discard", effect: "vp", value: 3, desc: "Nhận ngay 3 điểm chiến thắng." },
  { id: "reserve", name: "Kho dự trữ", cost: 2, type: "discard", effect: "energy", value: 2, desc: "Nhận ngay 2 năng lượng." },
  { id: "repair", name: "Hồi phục khẩn cấp", cost: 4, type: "discard", effect: "heal", value: 4, desc: "Hồi ngay 4 máu." },
  { id: "parade", name: "Diễu hành chiến thắng", cost: 5, type: "discard", effect: "vp", value: 4, desc: "Nhận ngay 4 điểm." },
  { id: "blackout", name: "ĐÊM MẤT ĐIỆN", cost: 4, type: "event", effect: "blackout", desc: "Đang diễn ra: các thẻ thường đắt thêm 1 năng lượng. Mua để dỡ bỏ và nhận 2 điểm." },
  { id: "quake", name: "ĐỘNG ĐẤT TOKYO", cost: 4, type: "event", effect: "quake", desc: "Khi xuất hiện: tất cả mất 1 máu. Mua để kết thúc và nhận 2 năng lượng." },
  { id: "smog", name: "SƯƠNG ĐỘC LAN RỘNG", cost: 5, type: "event", effect: "smog", desc: "Đang diễn ra: mỗi lượt hồi bằng xúc xắc ít đi 1 máu. Mua để dỡ bỏ và hồi 2 máu." }
];

const EVOLUTION_EFFECTS = {
  godzilla: [["Hơi thở nguyên tử", "talon", "permanent"], ["Vảy siêu cứng", "armor", "permanent"], ["Tái sinh nguyên tử", "heal", "temporary"], ["Bức xạ bùng nổ", "vp", "temporary"]],
  ghidorah: [["Sấm sét tam đầu", "talon", "permanent"], ["Trường điện từ", "capacitor", "permanent"], ["Hồi phục tế bào", "heal", "temporary"], ["Thống trị bầu trời", "vp", "temporary"]],
  mothra: [["Ánh sáng sinh mệnh", "armor", "permanent"], ["Phấn hoa năng lượng", "capacitor", "permanent"], ["Kén hồi sinh", "heal", "temporary"], ["Thần hộ mệnh", "vp", "temporary"]],
  rodan: [["Cánh lửa", "talon", "permanent"], ["Áo giáp dung nham", "armor", "permanent"], ["Lao xuống", "vp", "temporary"], ["Gió nhiệt", "energy", "temporary"]],
  hedorah: [["Bào tử phóng xạ", "talon", "permanent"], ["Thân thể bùn độc", "armor", "permanent"], ["Hấp thu chất thải", "energy", "temporary"], ["Đột biến", "heal", "temporary"]],
  mechagodzilla: [["Pháo plasma", "talon", "permanent"], ["Lớp giáp titan", "armor", "permanent"], ["Pin dự phòng", "energy", "temporary"], ["Máy tính chiến thuật", "vp", "temporary"]]
};

export const EVOLUTIONS = Object.fromEntries(Object.entries(EVOLUTION_EFFECTS).map(([monster, list]) => [
  monster,
  list.map(([name, effect, duration], index) => ({
    id: monster + "-evo-" + index,
    name,
    effect,
    duration,
    desc: duration === "permanent"
      ? { talon: "+1 sát thương khi tấn công.", armor: "Giảm 1 sát thương mỗi đòn.", capacitor: "+1 năng lượng nếu đổ được Sét." }[effect]
      : { heal: "Hồi 3 máu.", energy: "Nhận 3 năng lượng.", vp: "Nhận 2 điểm chiến thắng." }[effect]
  }))
]));

function clone(value) { return JSON.parse(JSON.stringify(value)); }

export class TokyoGame {
  constructor({ monster = "godzilla", bots = 2, random = Math.random } = {}) {
    if (!MONSTERS.some(m => m.id === monster)) throw new Error("Invalid monster");
    if (!Number.isInteger(bots) || bots < 1 || bots > 5) throw new Error("Bots must be 1–5");
    this.random = random;
    this.turn = 1;
    this.turnIndex = 0;
    this.round = 1;
    this.duelEnergy = bots === 1;
    this.log = [];
    this.phase = "draft";
    this.draft = null;
    this.winner = null;
    this.pendingYield = null;
    this.evolutionAfterRoll = false;
    this.dice = Array(6).fill(null);
    this.held = Array(6).fill(false);
    this.rollCount = 0;
    this.purchasedThisTurn = false;
    const others = this.shuffle(MONSTERS.filter(m => m.id !== monster));
    const chosen = [MONSTERS.find(m => m.id === monster), ...others.slice(0, bots)];
    this.players = chosen.map((m, index) => ({
      ...clone(m), index, human: index === 0,
      hp: 10, vp: 0, energy: 0, tokyo: null, alive: true,
      powers: [], evolutions: [], hand: [], deck: this.shuffle(clone(EVOLUTIONS[m.id]))
    }));
    this.powerDeck = this.shuffle(POWER_CARDS.flatMap(card => card.type === "event" ? [clone(card)] : [clone(card), clone(card)]));
    this.market = [null, null, null];
    for (let i = 0; i < 3; i++) this.market[i] = this.drawPower();
    this.players.slice(1).forEach(p => this.autoDraft(p));
    this.createDraft(this.players[0], "Chọn tiến hóa khởi đầu");
    this.addLog("Cuộc chiến bắt đầu. " + this.players[0].name + " đi trước.");
  }

  shuffle(items) {
    const shuffled = [...items];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }

  get active() { return this.players[this.turnIndex]; }
  get inTokyo() { return this.players.filter(p => p.alive && p.tokyo !== null); }
  get alive() { return this.players.filter(p => p.alive); }
  get events() { return this.market.filter(c => c && c.type === "event"); }

  addLog(message) {
    this.log.unshift({ turn: this.turn, message });
    this.log.length = Math.min(this.log.length, 32);
  }

  drawPower() {
    if (!this.powerDeck.length) this.powerDeck = this.shuffle(POWER_CARDS.map(clone));
    const card = this.powerDeck.pop();
    if (card?.type === "event") {
      this.addLog("SỰ KIỆN: " + card.name + "!");
      if (card.effect === "quake") this.players.forEach(p => { if (p.alive) this.damage(p, 1, false); });
    }
    return card;
  }

  createDraft(player, title, returnPhase = "roll") {
    if (!player.deck.length) player.deck = this.shuffle(clone(EVOLUTIONS[player.id]));
    const choices = [];
    for (let i = 0; i < 2 && player.deck.length; i++) choices.push(player.deck.pop());
    if (!choices.length) return false;
    this.draft = { playerIndex: player.index, choices, title, returnPhase };
    this.phase = "draft";
    return true;
  }

  autoDraft(player) {
    if (!player.deck.length) player.deck = this.shuffle(clone(EVOLUTIONS[player.id]));
    const choices = [player.deck.pop(), player.deck.pop()].filter(Boolean);
    if (!choices.length) return;
    const pick = choices.find(c => c.duration === "permanent") || choices[0];
    player.hand.push(pick);
    player.deck.push(...choices.filter(c => c !== pick));
    player.deck = this.shuffle(player.deck);
  }

  pickEvolution(index) {
    if (this.phase !== "draft" || !this.draft || index < 0 || index >= this.draft.choices.length) return false;
    const player = this.players[this.draft.playerIndex];
    const choice = this.draft.choices[index];
    const returnPhase = this.draft.returnPhase;
    player.hand.push(choice);
    player.deck.push(...this.draft.choices.filter((_, i) => i !== index));
    player.deck = this.shuffle(player.deck);
    this.addLog(player.name + " nhận tiến hóa: " + choice.name + ".");
    this.draft = null;
    this.phase = returnPhase;
    this.detectEnd();
    return true;
  }

  playEvolution(index) {
    if (this.phase !== "roll" && this.phase !== "buy") return false;
    const p = this.active;
    if (!p.human || !p.hand[index]) return false;
    const card = p.hand.splice(index, 1)[0];
    if (card.duration === "permanent") p.evolutions.push(card);
    else this.applyInstant(p, card.effect, { heal: 3, vp: 2, energy: 3 }[card.effect]);
    this.addLog(p.name + " kích hoạt " + card.name + ".");
    return true;
  }

  has(p, effect) {
    return p.powers.some(c => c.effect === effect) || p.evolutions.some(c => c.effect === effect);
  }

  damage(p, amount, guard = true) {
    if (!p.alive || amount <= 0) return 0;
    const value = Math.max(0, amount - (guard && this.has(p, "armor") ? 1 : 0));
    p.hp = Math.max(0, p.hp - value);
    if (p.hp === 0) {
      p.alive = false;
      p.tokyo = null;
      this.addLog(p.name + " bị loại khỏi trận!");
      this.normalizeTokyoSpots();
    }
    return value;
  }

  heal(p, amount) {
    if (p.alive) p.hp = Math.min(10, p.hp + amount);
  }

  applyInstant(p, effect, value) {
    if (effect === "heal") this.heal(p, value);
    if (effect === "energy") p.energy += value;
    if (effect === "vp") p.vp += value;
  }

  rollDice() {
    if (this.phase !== "roll" || this.rollCount >= 3) return false;
    for (let i = 0; i < 6; i++) {
      if (this.rollCount === 0 || !this.held[i]) {
        this.dice[i] = FACES[Math.floor(this.random() * 6)];
      }
    }
    this.rollCount++;
    return true;
  }

  toggleHold(index) {
    if (this.phase !== "roll" || this.rollCount === 0 || this.rollCount >= 3 || index < 0 || index > 5) return false;
    this.held[index] = !this.held[index];
    return true;
  }

  resolveDice() {
    if (this.phase !== "roll" || !this.rollCount) return false;
    const p = this.active;
    const counts = Object.fromEntries(FACES.map(face => [face, this.dice.filter(value => value === face).length]));
    let score = 0;
    for (const face of ["1", "2", "3"]) if (counts[face] >= 3) score += Number(face) + counts[face] - 3;
    if (score && this.has(p, "antenna")) score++;
    p.vp += score;
    p.energy += counts.energy + (counts.energy && this.has(p, "capacitor") ? 1 : 0);
    if (p.tokyo === null) {
      this.heal(p, Math.max(0, counts.heart - (this.events.some(c => c.effect === "smog") ? 1 : 0)));
    }
    let attack = counts.claw;
    if (attack && this.has(p, "talon")) attack++;
    if (attack > 0) {
      const targets = p.tokyo === null ? this.inTokyo : this.alive.filter(other => other.tokyo === null);
      for (const target of targets) {
        if (target.index === p.index) continue;
        const dealt = this.damage(target, attack);
        if (dealt) this.addLog(p.name + " tấn công " + target.name + ": -" + dealt + " máu.");
        if (target.alive && target.tokyo !== null) {
          if (target.human) this.pendingYield = target.index;
          else if (target.hp <= 4) this.leaveTokyo(target);
        }
      }
    }
    this.addLog(p.name + " tung xúc xắc: +" + score + " điểm, +" + counts.energy + " năng lượng.");
    this.evolutionAfterRoll = counts.heart >= 3;
    if (this.pendingYield !== null) {
      this.phase = "yield";
    } else this.completeRoll();
    return true;
  }

  leaveTokyo(p) {
    if (p.tokyo === null) return false;
    this.addLog(p.name + " rút khỏi Tokyo.");
    p.tokyo = null;
    this.normalizeTokyoSpots();
    return true;
  }

  normalizeTokyoSpots() {
    if (this.alive.length > 4) return;
    const bay = this.inTokyo.find(p => p.tokyo === "bay");
    if (!bay) return;
    if (!this.inTokyo.some(p => p.tokyo === "city")) {
      bay.tokyo = "city";
      this.addLog(bay.name + " chuyển từ Tokyo Bay sang Tokyo City.");
    } else {
      bay.tokyo = null;
      this.addLog(bay.name + " rời Tokyo Bay vì chỉ còn 4 quái vật.");
    }
  }

  decideYield(leave) {
    if (this.phase !== "yield" || this.pendingYield === null) return false;
    const player = this.players[this.pendingYield];
    if (leave) this.leaveTokyo(player);
    else this.addLog(player.name + " tiếp tục trấn giữ Tokyo.");
    this.pendingYield = null;
    this.completeRoll();
    return true;
  }

  enterTokyo(p) {
    if (!p.alive || p.tokyo !== null) return false;
    const filled = this.inTokyo.map(other => other.tokyo);
    let spot = null;
    if (!filled.includes("city")) spot = "city";
    else if (this.players.length >= 5 && !filled.includes("bay")) spot = "bay";
    if (!spot) return false;
    p.tokyo = spot;
    if (this.duelEnergy) p.energy++;
    else p.vp++;
    this.addLog(p.name + " chiếm " + (spot === "city" ? "Tokyo City" : "Tokyo Bay") + "!");
    return true;
  }

  completeRoll() {
    const p = this.active;
    this.enterTokyo(p);
    if (this.evolutionAfterRoll) {
      this.evolutionAfterRoll = false;
      if (p.human) {
        if (this.createDraft(p, "Ba mặt Máu: chọn một tiến hóa", "buy")) return;
      } else this.autoDraft(p);
    }
    this.phase = "buy";
    this.detectEnd();
  }

  cardCost(card) {
    return card.cost + (card.type !== "event" && this.events.some(c => c.effect === "blackout") ? 1 : 0);
  }

  buyCard(slot) {
    if (this.phase !== "buy" || !Number.isInteger(slot) || slot < 0 || slot >= 3) return false;
    const p = this.active;
    const card = this.market[slot];
    if (!card || p.energy < this.cardCost(card)) return false;
    p.energy -= this.cardCost(card);
    this.purchasedThisTurn = true;
    if (card.type === "keep") p.powers.push(card);
    if (card.type === "discard") this.applyInstant(p, card.effect, card.value);
    if (card.type === "event") {
      if (card.effect === "blackout") p.vp += 2;
      if (card.effect === "quake") p.energy += 2;
      if (card.effect === "smog") this.heal(p, 2);
    }
    this.addLog(p.name + " mua " + card.name + ".");
    this.market[slot] = this.drawPower();
    this.detectEnd();
    this.advanceIfEliminated();
    return true;
  }

  refreshMarket() {
    if (this.phase !== "buy" || this.active.energy < 2 || this.market.every(c => c.type === "event")) return false;
    this.active.energy -= 2;
    for (let slot = 0; slot < this.market.length; slot++) {
      if (this.market[slot].type !== "event") this.market[slot] = this.drawPower();
    }
    this.addLog(this.active.name + " làm mới thị trường.");
    this.detectEnd();
    this.advanceIfEliminated();
    return true;
  }

  advanceIfEliminated() {
    if (this.phase === "buy" && !this.active.alive) {
      this.purchasedThisTurn = true;
      this.endTurn();
    }
  }

  endTurn() {
    if (this.phase !== "buy") return false;
    if (this.active.alive && !this.purchasedThisTurn) {
      this.active.energy++;
      this.addLog(this.active.name + " nhận 1 năng lượng vì không mua thẻ.");
    }
    if (this.detectEnd()) return true;
    if (this.active.alive && this.active.vp >= 20) {
      this.winner = this.active;
      this.phase = "finished";
      this.addLog(this.active.name + " đạt 20 điểm sau lượt!");
      return true;
    }
    let next = this.turnIndex;
    do { next = (next + 1) % this.players.length; } while (!this.players[next].alive);
    if (next <= this.turnIndex) this.round++;
    this.turnIndex = next;
    this.turn++;
    this.startTurn();
    return true;
  }

  startTurn() {
    this.dice = Array(6).fill(null);
    this.held = Array(6).fill(false);
    this.rollCount = 0;
    this.purchasedThisTurn = false;
    this.phase = "roll";
    const p = this.active;
    if (p.tokyo !== null) {
      if (this.duelEnergy) p.energy++;
      else p.vp += 2;
      this.addLog(p.name + " giữ Tokyo, nhận " + (this.duelEnergy ? "1 năng lượng" : "2 điểm") + ".");
    }
    this.detectEnd();
  }

  detectEnd() {
    if (this.phase === "finished") return true;
    if (this.alive.length <= 1) {
      this.winner = this.alive[0] || null;
      this.phase = "finished";
      this.addLog(this.winner ? this.winner.name + " là vua Tokyo!" : "Không còn quái vật nào sống sót.");
      return true;
    }
    return false;
  }

  botRoll() {
    if (this.active.human || this.phase !== "roll") return;
    const p = this.active;
    for (let round = 0; round < 3; round++) {
      this.rollDice();
      if (round < 2) {
        this.held = this.dice.map(face => {
          if (face === "heart") return p.hp <= 6 && p.tokyo === null;
          if (face === "claw") return this.inTokyo.length && (p.tokyo !== null || p.hp > 5);
          if (face === "energy") return p.energy <= 4;
          if (face === "3") return true;
          return false;
        });
      }
    }
    this.resolveDice();
  }

  botBuy() {
    if (this.active.human || this.phase !== "buy") return;
    const p = this.active;
    const slots = this.market.map((card, index) => ({ card, index }))
      .filter(({ card }) => this.cardCost(card) <= p.energy)
      .sort((a, b) => a.card.cost - b.card.cost);
    if (slots.length) this.buyCard(slots[0].index);
    if (this.phase === "finished" || this.active.index !== p.index) return;
    if (p.hand.length) {
      for (const card of [...p.hand]) {
        if (card.duration === "permanent") {
          p.hand.splice(p.hand.indexOf(card), 1);
          p.evolutions.push(card);
        } else if (card.effect !== "heal" || p.hp <= 6) {
          p.hand.splice(p.hand.indexOf(card), 1);
          this.applyInstant(p, card.effect, { heal: 3, energy: 3, vp: 2 }[card.effect]);
        }
      }
    }
    if (this.phase === "buy") this.endTurn();
  }
}
