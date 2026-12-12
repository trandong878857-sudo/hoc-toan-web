// Cây MathML tối giản + bộ phân tích XML nhỏ, dùng chung cho hai bộ chuyển
// đổi phía Word (MathML → OMML và MathML → MTEF) trong server/src/docx.ts
// và server/src/mtef.ts. MathML ở đây do chính MathJax của app sinh ra từ
// TeX (SerializedMmlVisitor) nên cú pháp luôn đều đặn: thẻ có namespace
// mặc định, thực thể dạng số &#x....; — bộ phân tích chỉ cần xử lý đúng
// tập đó, gặp cấu trúc lạ thì trả null để phía gọi rơi về dạng TeX $...$.

export interface MmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: MmlNode[];
  // Toàn bộ chữ trực tiếp của nút (đã giải mã thực thể), nối theo thứ tự.
  text: string;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'",
  nbsp: " ", ApplyFunction: "⁡", InvisibleTimes: "⁢",
  InvisibleComma: "⁣", ExponentialE: "ⅇ", DifferentialD: "ⅆ",
  Alpha: "Α", Beta: "Β", Gamma: "Γ", Delta: "Δ", Epsilon: "Ε", Zeta: "Ζ",
  Eta: "Η", Theta: "Θ", Iota: "Ι", Kappa: "Κ", Lambda: "Λ", Mu: "Μ",
  Nu: "Ν", Xi: "Ξ", Pi: "Π", Rho: "Ρ", Sigma: "Σ", Tau: "Τ",
  Upsilon: "Υ", Phi: "Φ", Chi: "Χ", Psi: "Ψ", Omega: "Ω",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ϵ",
  zeta: "ζ", eta: "η", theta: "θ", iota: "ι", kappa: "κ", lambda: "λ",
  mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ",
  upsilon: "υ", phi: "ϕ", chi: "χ", psi: "ψ", omega: "ω",
  infty: "∞", le: "≤", ge: "≥", ne: "≠", times: "×", cdot: "·",
  pm: "±", mp: "∓", in: "∈", notin: "∉", subset: "⊂", cup: "∪", cap: "∩",
  Rightarrow: "⇒", Leftrightarrow: "⇔", rightarrow: "→", leftarrow: "←",
  sum: "∑", prod: "∏", int: "∫", sqrt: "√", partial: "∂", nabla: "∇",
  approx: "≈", equiv: "≡", cong: "≅", sim: "∼", propto: "∝",
  angle: "∠", perp: "⊥", parallel: "∥", cdots: "⋯", ldots: "…",
  Prime: "″", prime: "′", degree: "°", euro: "€",
};

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-fA-F]+|#\d+|[A-Za-z]+);/g, (whole, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      const code = Number.parseInt(body.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    if (body.startsWith("#")) {
      const code = Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED_ENTITIES[body] ?? whole;
  });
}

// Phân tích một tài liệu MathML (đúng một phần tử gốc <math>) thành cây.
// Trả null khi XML không cân bằng / không có gốc — phía gọi coi như công
// thức không chuyển sạch được.
export function parseMathMl(xml: string): MmlNode | null {
  const stack: MmlNode[] = [];
  let root: MmlNode | null = null;
  let cursor = 0;
  const pushText = (raw: string) => {
    const current = stack[stack.length - 1];
    if (current && raw) current.text += decodeEntities(raw);
  };
  while (cursor < xml.length) {
    const lt = xml.indexOf("<", cursor);
    if (lt < 0) { pushText(xml.slice(cursor)); break; }
    if (lt > cursor) pushText(xml.slice(cursor, lt));
    if (xml.startsWith("<!--", lt)) {
      const end = xml.indexOf("-->", lt + 4);
      if (end < 0) return null;
      cursor = end + 3;
      continue;
    }
    if (xml.startsWith("<?", lt)) {
      const end = xml.indexOf("?>", lt + 2);
      if (end < 0) return null;
      cursor = end + 2;
      continue;
    }
    const gt = xml.indexOf(">", lt + 1);
    if (gt < 0) return null;
    const rawTag = xml.slice(lt + 1, gt);
    cursor = gt + 1;
    if (rawTag.startsWith("/")) {
      const name = rawTag.slice(1).trim();
      const node = stack.pop();
      if (!node || node.tag !== name) return null;
      if (!stack.length) root = node;
      continue;
    }
    const selfClosing = rawTag.endsWith("/");
    const tagBody = selfClosing ? rawTag.slice(0, -1) : rawTag;
    const nameMatch = tagBody.match(/^([A-Za-z][\w:.-]*)/);
    if (!nameMatch) return null;
    const tag = (nameMatch[1] ?? "").replace(/^.*:/, "");
    const attrs: Record<string, string> = {};
    const attrText = tagBody.slice((nameMatch[1] ?? "").length);
    for (const attrMatch of attrText.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"|([\w:.-]+)\s*=\s*'([^']*)'/g)) {
      const name = attrMatch[1] ?? attrMatch[3] ?? "";
      const value = attrMatch[2] ?? attrMatch[4] ?? "";
      if (name) attrs[name.replace(/^.*:/, "")] = decodeEntities(value);
    }
    const node: MmlNode = { tag, attrs, children: [], text: "" };
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(node);
    if (selfClosing) {
      if (!parent) root = node;
    } else {
      stack.push(node);
    }
  }
  if (stack.length) return null;
  return root && root.tag === "math" ? root : root;
}

// Chữ "hiển thị" của một nút lá (mi/mn/mo/mtext): gồm cả chữ của các nút
// con dạng chữ nếu có (MathJax đôi khi bọc thêm mrow một phần tử).
export function leafText(node: MmlNode): string {
  if (!node.children.length) return node.text;
  return node.text + node.children.map((child) => leafText(child)).join("");
}
