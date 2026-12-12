// Kiểm thử nhanh bộ gõ Telex/VNI: gõ từng phím qua applyIme rồi so kết quả.
import { applyIme, type ImeMode } from "./client/src/VietnameseIme";

function typeWord(keys: string, mode: Exclude<ImeMode, "off">): string {
  let value = "";
  for (const key of keys) {
    const result = applyIme(value, value.length, key, mode);
    if (result) value = result.value;
    else value += key;
  }
  return value;
}

const cases: [string, Exclude<ImeMode, "off">, string, string][] = [
  // Telex: thanh điệu
  ["toans", "telex", "toán", "Telex sắc"],
  ["toanf", "telex", "toàn", "Telex huyền"],
  ["toanr", "telex", "toản", "Telex hỏi"],
  ["toanx", "telex", "toãn", "Telex ngã"],
  ["toanj", "telex", "toạn", "Telex nặng"],
  ["toanss", "telex", "toan", "Telex gõ lại dấu thì bỏ dấu"],
  ["toanz", "telex", "toanz", "Telex z khi chưa có dấu thì giữ nguyên chữ z"],
  ["toansz", "telex", "toan", "Telex z bỏ dấu sau khi có dấu"],
  // Telex: mũ / móc / đ
  ["aa", "telex", "â", "Telex aa -> â"],
  ["aw", "telex", "ă", "Telex aw -> ă"],
  ["ee", "telex", "ê", "Telex ee -> ê"],
  ["oo", "telex", "ô", "Telex oo -> ô"],
  ["ow", "telex", "ơ", "Telex ow -> ơ"],
  ["uw", "telex", "ư", "Telex uw -> ư"],
  ["dd", "telex", "đ", "Telex dd -> đ"],
  ["DD", "telex", "Đ", "Telex DD -> Đ"],
  ["khoong", "telex", "không", "Telex khoong -> không"],
  ["ddungs", "telex", "đúng", "Telex ddungs -> đúng"],
  ["vui", "telex", "vui", "Telex vui không dấu"],
  ["vuix", "telex", "vũi", "Telex vui + ngã (ui -> dấu ở u)"],
  ["cuar", "telex", "của", "Telex của (ua -> dấu ở u)"],
  ["muax", "telex", "mũa", "Telex mua + ngã -> mũa (dấu ở u)"],
  ["hoas", "telex", "ho\u00e1", "Telex hoa + sắc -> hóa (oa -> dấu ở a)"],
  ["quas", "telex", "quá", "Telex quá (qu là phụ âm, dấu ở a)"],
  ["quocs", "telex", "quóc", "Telex quocs -> quóc (muốn quốc thì gõ quoocs)"],
  ["gias", "telex", "giá", "Telex giá (gi là phụ âm, dấu ở a)"],
  ["gis", "telex", "gí", "Telex gì: s là sắc nên gis -> gí"],
  ["muonj", "telex", "muọn", "Telex muonj -> muọn (muốn thì gõ muoonj)"],
  ["nguyeenx", "telex", "nguyễn", "Telex nguyễn"],
  ["muoonj", "telex", "muộn", "Telex muoonj -> muộn (uo -> dấu ở ô)"],
  ["tieenf", "telex", "tiền", "Telex tieenf -> tiền (iê -> dấu ở ê)"],
  ["hoaif", "telex", "hoài", "Telex hoài (oai -> dấu ở a giữa)"],
  ["nguwowif", "telex", "người", "Telex người (gõ đủ uw và ow)"],
  ["nguowif", "telex", "ngu\u1eddi", "Telex nguowif thieu w lam u -> dau o o"],
  ["chieeuf", "telex", "chiều", "Telex chiều (iêu -> dấu ở ê giữa)"],
  ["tuaanf", "telex", "tuần", "Telex tuần (uâ -> dấu ở â)"],
  ["khoer", "telex", "khỏe", "Telex khỏe (oe -> dấu ở e)"],
  ["TOANS", "telex", "TOÁN", "Telex hoa"],
  // Telex: không phá chữ thường / số
  ["sang", "telex", "sang", "Telex sang nguyên vẹn"],
  ["frac", "telex", "frac", "Telex frac nguyên vẹn (không có nguyên âm cuối từ để gắn dấu)"],
  ["12", "telex", "12", "Telex số nguyên vẹn"],
  // VNI
  ["toan1", "vni", "toán", "VNI 1 sắc"],
  ["toan2", "vni", "toàn", "VNI 2 huyền"],
  ["toan3", "vni", "toản", "VNI 3 hỏi"],
  ["toan4", "vni", "toãn", "VNI 4 ngã"],
  ["toan5", "vni", "toạn", "VNI 5 nặng"],
  ["toan11", "vni", "toan", "VNI gõ lại số thì bỏ dấu"],
  ["d9", "vni", "đ", "VNI d9 -> đ"],
  ["a6", "vni", "â", "VNI a6 -> â"],
  ["a7", "vni", "ă", "VNI a7 -> ă"],
  ["o6", "vni", "ô", "VNI o6 -> ô"],
  ["o7", "vni", "ơ", "VNI o7 -> ơ"],
  ["u7", "vni", "ư", "VNI u7 -> ư"],
  ["e6", "vni", "ê", "VNI e6 -> ê"],
  ["kho6ng", "vni", "không", "VNI kho6ng -> không"],
  ["12", "vni", "12", "VNI số đứng riêng nguyên vẹn"],
  ["lop12", "vni", "lòp", "VNI lop12: 1 là dấu sắc, 2 đổi dấu thành huyền"],
];

let failed = 0;
for (const [keys, mode, expected, label] of cases) {
  const got = typeWord(keys, mode);
  const ok = got === expected;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}: gõ ${JSON.stringify(keys)} -> ${JSON.stringify(got)} (mong ${JSON.stringify(expected)})`);
}
console.log(failed ? `\n${failed} case chưa đúng` : "\nTất cả đúng");
