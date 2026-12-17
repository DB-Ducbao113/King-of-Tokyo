/**
 * Vietnamese presentation copy for common playable choices. Never rewrite
 * the option ID or the underlying public engine action.
 */
const PROMPTS=Object.freeze({
  "Choose starting Evolution":"Thẻ Evolution khởi đầu",
  "Three Hearts: choose an Evolution":"Đã tung 3 ♥ — chọn một thẻ Evolution",
  "Choose the next distinct Roll modifier":"Chọn hiệu ứng sửa kết quả xúc xắc tiếp theo",
  "Choose which remaining dice results to resolve":"Chọn nhóm xúc xắc tiếp theo",
  "Yield Tokyo?":"Ở lại Tokyo hay rời đi?",
  "Protective Barrier: treat die faces as another result?":
    "Protective Barrier — đổi mặt xúc xắc hay giữ nguyên?",
  "Energy Beams: change one die to Smash?":
    "Energy Beams — đổi một xúc xắc thành Smash?",
  "Satellite Dish: lose 2 Health or deposit 1 Energy":
    "Satellite Dish — mất 2 HP hay gửi 1 Energy?",
  "Rodan Shriek: spend 1 Energy to prevent doubled Smash damage?":
    "Rodan Shriek — dùng 1 Energy để chặn sát thương Smash gấp đôi?",
  "Doesn't Need to Hide: spend 2 Energy to prevent damage?":
    "Doesn't Need to Hide — dùng 2 Energy để tránh sát thương?",
  "Rugged Armor: turn face down to prevent 1 Health loss?":
    "Rugged Armor — úp thẻ để tránh mất 1 HP?",
  "Quantum Teleporter: spend stored Energy to prevent Health loss":
    "Quantum Teleporter — dùng Energy dự trữ để chặn mất HP?",
  "Rebirth: spend 5 VP to return to 8 HP and remain in Tokyo?":
    "Rebirth — trả 5 VP để trở lại mức 8 HP và ở lại Tokyo?",
  "Moth Wings: pay 1 Energy to damage this Monster?":
    "Moth Wings — trả 1 Energy để gây sát thương?",
  "Circe's Mutation: play one Power from discard for free":
    "Circe's Mutation — chọn thẻ Power từ chồng bỏ để dùng miễn phí",
  "Freezing Rain: choose one of the top three Power cards":
    "Freezing Rain — chọn một trong ba thẻ Power",
  "Easily Scared: discard or damage the others and pass left":
    "Easily Scared — bỏ thẻ hay gây sát thương rồi chuyển lượt?",
  "Absolute Zero Cannon: choose a smashed Monster":
    "Absolute Zero Cannon — chọn Monster bị Smash",
  "Twin Masers: choose adjacent living Monsters":
    "Twin Masers — chọn hai Monster còn sống ở cạnh nhau",
  "Amphibious: skip this turn and recover 3 HP, or discard":
    "Amphibious — bỏ lượt để hồi 3 HP hay bỏ Evolution?",
  "Metamorphosis: exchange this Keep for the attacker's Keep?":
    "Metamorphosis — đổi thẻ Keep với Monster tấn công?",
  "Quantum Teleporter: store Energy?":
    "Quantum Teleporter — tích trữ Energy?",
  "And... Action!: end this turn without resolving dice?":
    "And... Action! — bỏ kết quả xúc xắc và kết thúc lượt?",
  "Energy Pulse: convert number-one results to Energy":
    "Energy Pulse — đổi các mặt 1 thành Energy",
  "From Orion: divide 3 Health and Energy":
    "From Orion — chia 3 điểm giữa HP và Energy",
  "Monster Zero":"Monster Zero — chọn nhận 1 VP hoặc hồi 1 HP",
  "Caterpillar Form: count Smash as Heart?":
    "Caterpillar Form — đổi mặt tấn công thành mặt hồi máu?",
  "Cat Eyes: force one opponent die to reroll before the Roll locks?":
    "Cat Eyes — buộc đối thủ tung lại một xúc xắc trước khi chốt?",
  "Wings: yield Tokyo to reduce incoming Smash damage?":
    "Wings — rời Tokyo để chặn sát thương tấn công?",
  "Pteranodon Wings: yield Tokyo to reduce incoming Smash damage?":
    "Pteranodon Wings — rời Tokyo để giảm sát thương tấn công?",
});
const OPTIONS=Object.freeze({
  "Stay":"Ở lại Tokyo",
  "Stay in Tokyo":"Ở lại Tokyo",
  "Leave Tokyo":"Rời Tokyo",
  "Yield Tokyo":"Rời Tokyo",
  "Decline":"Bỏ qua",
  "Use":"Sử dụng",
  "Do not use":"Không sử dụng",
  "Allow":"Cho phép",
  "Resolve the Roll":"Chốt kết quả xúc xắc",
  "Use printed die faces":"Giữ nguyên mặt xúc xắc đã tung",
  "Skip and heal":"Bỏ lượt và hồi HP",
  "Discard Amphibious":"Bỏ Amphibious",
  "Discard and cancel":"Bỏ thẻ và hủy kết quả",
  "Do not damage":"Không gây sát thương",
  "Use shield":"Dùng khiên (−2 Energy)",
  "Take damage":"Nhận sát thương",
  "Take double damage":"Nhận sát thương gấp đôi",
  "Prevent this damage":"Bỏ qua đòn đánh này",
  "Prevent Yield":"Ngăn rời Tokyo",
  "Prevent yield":"Ngăn rời Tokyo",
  "Allow Yield":"Cho phép rời Tokyo",
  "Allow yield":"Cho phép rời Tokyo",
  "Prevent 1 Health":"Úp thẻ, chặn mất 1 HP",
  "Use Rebirth":"Hồi về 8 HP (−5 VP)",
  "Accept elimination":"Chấp nhận bị loại",
  "Lose 2 Health":"Mất 2 HP",
  "Deposit 1 Energy":"Gửi 1 Energy",
  "Store 1 Energy":"Tích trữ 1 Energy",
  "Finish storing":"Dừng tích trữ",
  "Discard":"Bỏ thẻ",
  "Damage and pass":"Gây 1 sát thương cho mỗi đối thủ và chuyển thẻ sang trái",
  "Keep Metamorphosis":"Giữ thẻ Metamorphosis",
  "Keep original faces":"Giữ nguyên mặt xúc xắc",
  "Do not change a die":"Không đổi xúc xắc",
  "Do not force a reroll":"Không buộc tung lại",
  "Use Airlift":"Dùng Airlift để vào Tokyo thay",
  "claw":"Tấn công",
  "heart":"Hồi máu",
  "energy":"Energy",
  "numbers":"Tính điểm số",
});

const faceName=face=>({claw:"tấn công",heart:"hồi máu",energy:"Energy"}[face]??face);

export const showChoicePrompt=value=>{
  const input=String(value??"");
  if(Object.hasOwn(PROMPTS,input))return PROMPTS[input];
  return input
    .replace(/^Out of Reach: discard one unresolved physical die to hit (.+)$/,
      "Out of Reach — bỏ một xúc xắc để đánh $1")
    .replace(/^Gravity Flux: prevent (.+) yielding Tokyo\?$/,
      "Gravity Flux — ngăn $1 rời Tokyo?")
    .replace(/^Gravity Flux: prevent early Yield of (.+)\?$/,
      "Gravity Flux — ngăn $1 rời Tokyo trước khi chịu sát thương?")
    .replace(/^Activate (.+)\?$/,"Kích hoạt $1?")
    .replace(/^Airlift: enter (.+) instead of (.+)\?$/,
      "Airlift — vào $1 thay cho $2?")
    .replace(/^(.+): cancel unresolved (claw|heart) results\?$/,
      (_,card,face)=>card+" — hủy nhóm xúc xắc "+faceName(face)+" chưa xử lý?");
};
export const showChoiceOption=(value,{prompt="",optionId="",players=[]}={})=>{
  const input=String(value??"");
  if(prompt==="Quantum Teleporter: spend stored Energy to prevent Health loss"&&/^Spend \d+$/.test(input)){
    const n=Number(optionId||input.slice(6));
    return n===0?"Không dùng Energy dự trữ":"Dùng "+n+" Energy dự trữ, chặn "+n+" sát thương";
  }
  if(prompt==="Wings: yield Tokyo to reduce incoming Smash damage?"&&optionId==="leave")
    return "Rời Tokyo, chặn đòn tấn công";
  if(prompt==="Pteranodon Wings: yield Tokyo to reduce incoming Smash damage?"&&optionId==="leave")
    return "Rời Tokyo, giảm một nửa sát thương (làm tròn xuống)";
  if(prompt==="Amphibious: skip this turn and recover 3 HP, or discard"&&optionId==="skip")
    return "Bỏ lượt, hồi tối đa 3 HP";
  if(prompt==="And... Action!: end this turn without resolving dice?"&&optionId==="use")
    return "Bỏ kết quả xúc xắc, kết thúc lượt";
  if(prompt.startsWith("Activate ")&&optionId==="use")return "Kích hoạt thẻ";
  if(prompt.startsWith("Activate ")&&optionId==="decline")return "Không kích hoạt";
  if(prompt.startsWith("Out of Reach:")&&optionId==="protect")
    return input.replace(/^Do not damage /,"Không gây sát thương cho ");
  if(prompt.startsWith("Out of Reach:")&&/^die-\d+$/.test(optionId)){
    const match=/^Discard (claw|heart|energy|[123])$/.exec(input);
    if(match)return "Bỏ xúc xắc "+(Number(optionId.slice(4))+1)+" ("+faceName(match[1])+")";
  }
  if(prompt==="Twin Masers: choose adjacent living Monsters"){
    return optionId.split("|").map(id=>players.find(p=>p.id===id)?.name??id).join(" + ");
  }
  if(Object.hasOwn(OPTIONS,input))return OPTIONS[input];
  return input
    .replace(/^Convert (\d+)$/,"Đổi $1 mặt")
    .replace(/^Discard (claw|heart|energy|[123])$/,(_,face)=>"Bỏ mặt "+faceName(face))
    .replace(/^(?:Convert|Use) (\d+) (claw|heart|energy|[123]) (?:to|as) (claw|heart|energy|[123])$/,
      (_,n,from,to)=>"Đổi "+n+" mặt "+faceName(from)+" thành "+faceName(to))
    .replace(/^Change (\w+) \(([^)]+)\)$/,(_,face,id)=>"Đổi mặt "+faceName(face)+" ("+id+") thành tấn công")
    .replace(/^Reroll (\w+) \(die (\d+)\)$/,(_,face,index)=>"Tung lại xúc xắc "+(Number(index)+1)+" ("+faceName(face)+")")
    .replace(/^Spend (\d+) Energy$/,"Dùng $1 Energy")
    .replace(/^Pay (\d+) Energy$/,"Trả $1 Energy");
};
