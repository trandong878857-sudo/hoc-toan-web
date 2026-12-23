// Seed cây kiến thức Toán 10–12 (SGK Kết nối tri thức) + nhánh V-ACT riêng.
//
// Mã kiến thức dùng đúng mã bài sẵn có của app: "12.9" = Toán 12 Bài 9
// (khớp client/src/schoolYear.ts và summary "Mã bài 12.9" của khóa học),
// nút chương là "12.C3", nút khối là "12". Nhờ vậy câu ngân hàng
// (grade "Lớp 12" + lesson "Bài 9: …") suy được mã kiến thức ngay cả khi
// chưa có question_adaptive_meta — mastery vẫn cập nhật được.
//
// seedKnowledge() idempotent: chạy lại không nhân đôi nút/cạnh, chỉ cập
// nhật tiêu đề/chương/vị trí khi dữ liệu seed đổi; tóm tắt công thức đã
// có trong DB (giáo viên/AI bổ sung) không bị ghi đè bởi chuỗi rỗng.
import { eq } from "drizzle-orm";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import * as schema from "../schema";

export interface KnowledgeSeedNode {
  code: string;
  title: string;
  grade: string;
  chapter: string;
  parentCode: string | null;
  position: number;
  formulaSummaryTex: string;
}

export interface KnowledgeSeedEdge {
  nodeCode: string;
  prerequisiteCode: string;
  weight: number;
}

type ChapterSeed = { name: string; formula: string; lessons: [number, string][] };

// Danh mục chương/bài khớp client/src/schoolYear.ts (CHAPTERS) — sửa
// mục lục thì sửa cả hai nơi. Tóm tắt công thức ở mức chương, đủ để học
// sinh ôn nhanh khi làm sai; bài nào cần chi tiết hơn thì bổ sung sau
// qua DB (seed không ghi đè bản đã có).
const CURRICULUM: Record<string, Record<number, ChapterSeed>> = {
  "10": {
    1: { name: "Mệnh đề và tập hợp", formula: "$A\\cap B$, $A\\cup B$, $A\\setminus B$, $C_EA$; mệnh đề phủ định, kéo theo, tương đương.", lessons: [[1, "Mệnh đề"], [2, "Tập hợp và các phép toán trên tập hợp"]] },
    2: { name: "Bất phương trình và hệ bất phương trình bậc nhất hai ẩn", formula: "Miền nghiệm của $ax+by\\le c$ là nửa mặt phẳng; hệ BPT là giao các miền nghiệm.", lessons: [[3, "Bất phương trình bậc nhất hai ẩn"], [4, "Hệ bất phương trình bậc nhất hai ẩn"]] },
    3: { name: "Hệ thức lượng trong tam giác", formula: "$\\dfrac{a}{\\sin A}=2R$; $a^2=b^2+c^2-2bc\\cos A$; $S=\\dfrac12bc\\sin A=\\dfrac{abc}{4R}=pr$.", lessons: [[5, "Giá trị lượng giác của một góc từ 0° đến 180°"], [6, "Hệ thức lượng trong tam giác"]] },
    4: { name: "Vectơ", formula: "$\\overrightarrow{AB}+\\overrightarrow{BC}=\\overrightarrow{AC}$; $\\vec a\\cdot\\vec b=|\\vec a||\\vec b|\\cos(\\vec a,\\vec b)=x_1x_2+y_1y_2$.", lessons: [[7, "Các khái niệm mở đầu"], [8, "Tổng và hiệu của hai vectơ"], [9, "Tích của một vectơ với một số"], [10, "Vectơ trong mặt phẳng tọa độ"], [11, "Tích vô hướng của hai vectơ"]] },
    5: { name: "Các số đặc trưng của mẫu số liệu không ghép nhóm", formula: "$\\overline{x}=\\dfrac{x_1+\\cdots+x_n}{n}$; phương sai $s^2=\\dfrac1n\\left[(x_1-\\overline{x})^2+\\cdots+(x_n-\\overline{x})^2\\right]$; tứ phân vị $Q_1,Q_2,Q_3$.", lessons: [[12, "Số gần đúng và sai số"], [13, "Các số đặc trưng đo xu thế trung tâm"], [14, "Các số đặc trưng đo độ phân tán"]] },
    6: { name: "Hàm số, đồ thị và ứng dụng", formula: "$y=ax^2+bx+c$: đỉnh $x=-\\dfrac{b}{2a}$; dấu tam thức theo $\\Delta=b^2-4ac$ và hệ số $a$.", lessons: [[15, "Hàm số"], [16, "Hàm số bậc hai"], [17, "Dấu của tam thức bậc hai"], [18, "Phương trình quy về phương trình bậc hai"]] },
    7: { name: "Phương pháp tọa độ trong mặt phẳng", formula: "Đường thẳng $ax+by+c=0$; khoảng cách $d(M,\\Delta)=\\dfrac{|ax_0+by_0+c|}{\\sqrt{a^2+b^2}}$; đường tròn $(x-a)^2+(y-b)^2=R^2$.", lessons: [[19, "Phương trình đường thẳng"], [20, "Vị trí tương đối, góc và khoảng cách"], [21, "Đường tròn trong mặt phẳng tọa độ"], [22, "Ba đường conic"]] },
    8: { name: "Đại số tổ hợp", formula: "$A_n^k=\\dfrac{n!}{(n-k)!}$; $C_n^k=\\dfrac{n!}{k!(n-k)!}$; $(a+b)^n=C_n^0a^n+C_n^1a^{n-1}b+\\cdots+C_n^nb^n$.", lessons: [[23, "Quy tắc đếm"], [24, "Hoán vị, chỉnh hợp và tổ hợp"], [25, "Nhị thức Newton"]] },
    9: { name: "Tính xác suất theo định nghĩa cổ điển", formula: "$P(A)=\\dfrac{n(A)}{n(\\Omega)}$ khi các kết quả đồng khả năng.", lessons: [[26, "Biến cố và định nghĩa cổ điển của xác suất"], [27, "Thực hành tính xác suất theo định nghĩa cổ điển"]] },
  },
  "11": {
    1: { name: "Hàm số lượng giác và phương trình lượng giác", formula: "$\\sin^2x+\\cos^2x=1$; $\\sin2x=2\\sin x\\cos x$; $\\cos2x=2\\cos^2x-1$; PT cơ bản $\\sin x=a$, $\\cos x=a$, $\\tan x=a$.", lessons: [[1, "Giá trị lượng giác của góc lượng giác"], [2, "Công thức lượng giác"], [3, "Hàm số lượng giác"], [4, "Phương trình lượng giác cơ bản"]] },
    2: { name: "Dãy số. Cấp số cộng và cấp số nhân", formula: "CSC: $u_n=u_1+(n-1)d$, $S_n=\\dfrac{n(u_1+u_n)}2$; CSN: $u_n=u_1q^{n-1}$, $S_n=u_1\\dfrac{q^n-1}{q-1}$.", lessons: [[5, "Dãy số"], [6, "Cấp số cộng"], [7, "Cấp số nhân"]] },
    3: { name: "Các số đặc trưng đo xu thế trung tâm của mẫu số liệu ghép nhóm", formula: "Số trung bình ghép nhóm dùng giá trị đại diện của nhóm; mốt, trung vị, tứ phân vị theo tần số tích lũy.", lessons: [[8, "Mẫu số liệu ghép nhóm"], [9, "Các số đặc trưng đo xu thế trung tâm"]] },
    4: { name: "Quan hệ song song trong không gian", formula: "Đường thẳng song song mặt phẳng khi không có điểm chung; hai mặt phẳng song song khi chứa hai đường thẳng cắt nhau cùng song song mặt phẳng kia.", lessons: [[10, "Đường thẳng và mặt phẳng trong không gian"], [11, "Hai đường thẳng song song"], [12, "Đường thẳng và mặt phẳng song song"], [13, "Hai mặt phẳng song song"], [14, "Phép chiếu song song"]] },
    5: { name: "Giới hạn. Hàm số liên tục", formula: "$\\lim\\dfrac1{n^k}=0$; $|q|<1\\Rightarrow\\lim q^n=0$; liên tục tại $x_0$: $\\lim_{x\\to x_0}f(x)=f(x_0)$.", lessons: [[15, "Giới hạn của dãy số"], [16, "Giới hạn của hàm số"], [17, "Hàm số liên tục"]] },
    6: { name: "Hàm số mũ và hàm số lôgarit", formula: "$\\log_a b=c\\Leftrightarrow a^c=b$; $\\log_a(xy)=\\log_a x+\\log_a y$; đổi cơ số $\\log_a b=\\dfrac{\\ln b}{\\ln a}$.", lessons: [[18, "Lũy thừa với số mũ thực"], [19, "Lôgarit"], [20, "Hàm số mũ và hàm số lôgarit"], [21, "Phương trình, bất phương trình mũ và lôgarit"]] },
    7: { name: "Quan hệ vuông góc trong không gian", formula: "$d\\perp(P)$ khi $d$ vuông góc hai đường thẳng cắt nhau trong $(P)$; thể tích khối chóp $V=\\dfrac13Bh$, lăng trụ $V=Bh$.", lessons: [[22, "Hai đường thẳng vuông góc"], [23, "Đường thẳng vuông góc với mặt phẳng"], [24, "Phép chiếu vuông góc. Góc giữa đường thẳng và mặt phẳng"], [25, "Hai mặt phẳng vuông góc"], [26, "Khoảng cách"], [27, "Thể tích"]] },
    8: { name: "Các quy tắc tính xác suất", formula: "$P(A\\cup B)=P(A)+P(B)-P(A\\cap B)$; độc lập: $P(A\\cap B)=P(A)P(B)$.", lessons: [[28, "Biến cố hợp, biến cố giao, biến cố độc lập"], [29, "Công thức cộng xác suất"], [30, "Công thức nhân xác suất cho hai biến cố độc lập"]] },
    9: { name: "Đạo hàm", formula: "$(x^n)'=nx^{n-1}$; $(uv)'=u'v+uv'$; $\\left(\\dfrac uv\\right)'=\\dfrac{u'v-uv'}{v^2}$; $(\\sin x)'=\\cos x$, $(\\cos x)'=-\\sin x$.", lessons: [[31, "Định nghĩa và ý nghĩa của đạo hàm"], [32, "Các quy tắc tính đạo hàm"], [33, "Đạo hàm cấp hai"]] },
  },
  "12": {
    1: { name: "Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số", formula: "$f'>0$ hàm đồng biến, $f'<0$ nghịch biến; cực trị khi $f'$ đổi dấu; tiệm cận đứng/ngang/xiên theo giới hạn.", lessons: [[1, "Tính đơn điệu và cực trị của hàm số"], [2, "Giá trị lớn nhất và giá trị nhỏ nhất của hàm số"], [3, "Đường tiệm cận của đồ thị hàm số"], [4, "Khảo sát sự biến thiên và vẽ đồ thị của hàm số"], [5, "Ứng dụng đạo hàm để giải quyết một số vấn đề liên quan đến thực tiễn"]] },
    2: { name: "Vectơ và hệ trục tọa độ trong không gian", formula: "$\\vec a\\cdot\\vec b=x_1x_2+y_1y_2+z_1z_2$; tích có hướng $[\\vec a,\\vec b]$ vuông góc cả hai vectơ.", lessons: [[6, "Vectơ trong không gian"], [7, "Hệ trục tọa độ trong không gian"], [8, "Biểu thức tọa độ của các phép toán vectơ"]] },
    3: { name: "Các số đặc trưng đo độ phân tán của mẫu số liệu ghép nhóm", formula: "Khoảng biến thiên $=x_{\\max}-x_{\\min}$; khoảng tứ phân vị $\\Delta_Q=Q_3-Q_1$; phương sai ghép nhóm theo giá trị đại diện.", lessons: [[9, "Khoảng biến thiên và khoảng tứ phân vị"], [10, "Phương sai và độ lệch chuẩn"]] },
    4: { name: "Nguyên hàm và tích phân", formula: "$\\int x^n dx=\\dfrac{x^{n+1}}{n+1}+C$; $\\int_a^b f(x)dx=F(b)-F(a)$; diện tích $S=\\int_a^b|f(x)-g(x)|dx$.", lessons: [[11, "Nguyên hàm"], [12, "Tích phân"], [13, "Ứng dụng hình học của tích phân"]] },
    5: { name: "Phương pháp tọa độ trong không gian", formula: "Mặt phẳng $ax+by+cz+d=0$; đường thẳng qua $M_0$ chỉ phương $\\vec u$; mặt cầu $(x-a)^2+(y-b)^2+(z-c)^2=R^2$.", lessons: [[14, "Phương trình mặt phẳng"], [15, "Phương trình đường thẳng trong không gian"], [16, "Công thức tính góc trong không gian"], [17, "Phương trình mặt cầu"]] },
    6: { name: "Xác suất có điều kiện", formula: "$P(A\\mid B)=\\dfrac{P(A\\cap B)}{P(B)}$; xác suất toàn phần và Bayes: $P(B\\mid A)=\\dfrac{P(A\\mid B)P(B)}{P(A)}$.", lessons: [[18, "Xác suất có điều kiện"], [19, "Công thức xác suất toàn phần và công thức Bayes"]] },
  },
};

// Tiên quyết xuyên khối/chương (ngoài chuỗi bài liên tiếp trong khối).
const CROSS_PREREQUISITES: KnowledgeSeedEdge[] = [
  { nodeCode: "11.1", prerequisiteCode: "10.5", weight: 1 },
  { nodeCode: "11.8", prerequisiteCode: "10.13", weight: 1 },
  { nodeCode: "11.28", prerequisiteCode: "10.26", weight: 1 },
  { nodeCode: "11.31", prerequisiteCode: "11.16", weight: 1 },
  { nodeCode: "12.1", prerequisiteCode: "11.32", weight: 1 },
  { nodeCode: "12.6", prerequisiteCode: "10.10", weight: 1 },
  { nodeCode: "12.9", prerequisiteCode: "11.9", weight: 1 },
  { nodeCode: "12.11", prerequisiteCode: "11.32", weight: 1 },
  { nodeCode: "12.14", prerequisiteCode: "10.19", weight: 0.8 },
  { nodeCode: "12.14", prerequisiteCode: "12.8", weight: 1 },
  { nodeCode: "12.18", prerequisiteCode: "11.30", weight: 1 },
];


/** Mã Toán 10–12 mới tính mastery/Gợi ý Toán; mã VACT chỉ gắn thẻ/thống kê. */
export function isMathKnowledgeCode(code: string): boolean {
  return /^(10|11|12)(\.|$)/.test(code);
}
export function isVactKnowledgeCode(code: string): boolean {
  return code === "VACT" || code.startsWith("VACT.");
}

// Nhánh ĐGNL/V-ACT tách khỏi lộ trình Toán: ngôn ngữ, logic, phân tích
// số liệu, suy luận khoa học. Câu Toán V-ACT gắn mã Toán 10–12 làm mã
// chính và có thể kèm VACT.MATH làm mã phụ để thống kê phần thi.
const VACT_NODES: KnowledgeSeedNode[] = [
  ["VACT","Đánh giá năng lực V-ACT",null,"V-ACT",1],
  ["VACT.LANG","Sử dụng ngôn ngữ","VACT","Sử dụng ngôn ngữ",2],
  ["VACT.LANG.VI","Tiếng Việt: đọc hiểu, từ vựng và ngữ pháp","VACT.LANG","Sử dụng ngôn ngữ",1],
  ["VACT.LANG.EN","Tiếng Anh: đọc hiểu, từ vựng và ngữ pháp","VACT.LANG","Sử dụng ngôn ngữ",2],
  ["VACT.LOGIC","Tư duy logic","VACT","Tư duy logic",3],
  ["VACT.LOGIC.PROP","Suy luận mệnh đề và điều kiện","VACT.LOGIC","Tư duy logic",1],
  ["VACT.LOGIC.COUNT","Đếm, sắp xếp và tổ hợp ứng dụng","VACT.LOGIC","Tư duy logic",2],
  ["VACT.LOGIC.SEQUENCE","Dãy, quy luật và suy luận mẫu","VACT.LOGIC","Tư duy logic",3],
  ["VACT.DATA","Phân tích số liệu","VACT","Phân tích số liệu",4],
  ["VACT.DATA.TABLE","Đọc bảng, biểu đồ và dữ kiện","VACT.DATA","Phân tích số liệu",1],
  ["VACT.DATA.RATIO","Tỉ lệ, phần trăm và trung bình ứng dụng","VACT.DATA","Phân tích số liệu",2],
  ["VACT.DATA.STATS","Thống kê và xác suất ứng dụng","VACT.DATA","Phân tích số liệu",3],
  ["VACT.SCIENCE","Suy luận khoa học","VACT","Suy luận khoa học",5],
  ["VACT.SCIENCE.DATA","Đọc và xử lí dữ kiện khoa học","VACT.SCIENCE","Suy luận khoa học",1],
  ["VACT.SCIENCE.EXPERIMENT","Biến, thí nghiệm và quan hệ nhân quả","VACT.SCIENCE","Suy luận khoa học",2],
  ["VACT.SCIENCE.MODEL","Mô hình hoá và giải quyết vấn đề khoa học","VACT.SCIENCE","Suy luận khoa học",3],
  ["VACT.MATH","Toán học V-ACT (mã phụ, mã chính là Toán 10–12)","VACT","Toán học V-ACT",6],
].map(([code,title,parentCode,chapter,position])=>({code:String(code),title:String(title),grade:"V-ACT",chapter:String(chapter),parentCode:parentCode?String(parentCode):null,position:Number(position),formulaSummaryTex:""}));

/** Toàn bộ nút seed: 3 khối + chương + bài (mã bài "12.9"). */
export function knowledgeSeedNodes(): KnowledgeSeedNode[] {
  const nodes: KnowledgeSeedNode[] = [];
  for (const grade of ["10", "11", "12"]) {
    nodes.push({
      code: grade,
      title: `Toán ${grade}`,
      grade,
      chapter: "",
      parentCode: null,
      position: Number(grade),
      formulaSummaryTex: "",
    });
    const chapters = CURRICULUM[grade] ?? {};
    for (const [chapterKey, chapter] of Object.entries(chapters)) {
      const chapterNo = Number(chapterKey);
      const chapterCode = `${grade}.C${chapterNo}`;
      nodes.push({
        code: chapterCode,
        title: chapter.name,
        grade,
        chapter: chapter.name,
        parentCode: grade,
        position: chapterNo,
        formulaSummaryTex: chapter.formula,
      });
      for (const [lessonNo, title] of chapter.lessons) {
        nodes.push({
          code: `${grade}.${lessonNo}`,
          title: `Bài ${lessonNo}: ${title}`,
          grade,
          chapter: chapter.name,
          parentCode: chapterCode,
          position: lessonNo,
          formulaSummaryTex: chapter.formula,
        });
      }
    }
  }
  nodes.push(...VACT_NODES);
  return nodes;
}

/** Cạnh tiên quyết: bài sau cần bài trước trong cùng khối + cạnh xuyên khối. */
export function knowledgeSeedEdges(): KnowledgeSeedEdge[] {
  const edges: KnowledgeSeedEdge[] = [];
  for (const grade of ["10", "11", "12"]) {
    const lessonNos = Object.values(CURRICULUM[grade] ?? {})
      .flatMap((chapter) => chapter.lessons.map(([n]) => n))
      .sort((a, b) => a - b);
    for (let i = 1; i < lessonNos.length; i += 1) {
      edges.push({
        nodeCode: `${grade}.${lessonNos[i]}`,
        prerequisiteCode: `${grade}.${lessonNos[i - 1]}`,
        weight: 0.5,
      });
    }
  }
  edges.push(...CROSS_PREREQUISITES);
  return edges;
}

/**
 * Mã kiến thức suy từ grade + lesson của câu ngân hàng
 * ("Lớp 12" + "Bài 9: …" -> "12.9"). Không suy được thì null —
 * câu ĐGNL ("Toán học"…) không ép mã.
 */
export function knowledgeCodeFromBankLesson(grade: string, lesson: string): string | null {
  const gradeNo = /(\d{1,2})/.exec(grade ?? "")?.[1];
  const lessonNo = /^\s*Bài\s+(\d{1,2})\b/.exec(lesson ?? "")?.[1];
  if (!gradeNo || !lessonNo) return null;
  if (!["10", "11", "12"].includes(gradeNo)) return null;
  return `${gradeNo}.${Number(lessonNo)}`;
}

/**
 * Mã kiến thức suy từ tiêu đề/tóm tắt bài học trong khóa
 * ("Mã bài 12.9" hoặc "C3 · B9 …" kèm khối của khóa).
 */
export function knowledgeCodeFromCourseLesson(
  title: string,
  summary: string,
  courseGrade: string,
): string | null {
  const fromSummary = /Mã bài\s*(10|11|12)\.(\d{1,2})/.exec(summary ?? "");
  if (fromSummary) return `${fromSummary[1]}.${Number(fromSummary[2])}`;
  const fromTitle = /\bC\d+\s*·\s*B(\d{1,2})\b/.exec(title ?? "");
  const gradeNo = /(\d{1,2})/.exec(courseGrade ?? "")?.[1];
  if (fromTitle && gradeNo && ["10", "11", "12"].includes(gradeNo)) {
    return `${gradeNo}.${Number(fromTitle[1])}`;
  }
  const direct = /^\s*(10|11|12)\.(\d{1,2})\b/.exec(title ?? "");
  if (direct) return `${direct[1]}.${Number(direct[2])}`;
  return null;
}

export interface SeedKnowledgeResult {
  nodesTotal: number;
  nodesInserted: number;
  nodesUpdated: number;
  edgesTotal: number;
  edgesInserted: number;
}

type SeedDb = BunSQLiteDatabase<typeof schema>;

/**
 * Ghi seed vào DB (idempotent). Chạy trong app context qua action
 * adaptiveSeedKnowledge (owner) — không sửa DB trực tiếp bằng sqlite.
 */
export async function seedKnowledge(db: SeedDb): Promise<SeedKnowledgeResult> {
  const nodes = knowledgeSeedNodes();
  const existing = await db.select().from(schema.knowledgeNodes);
  const byCode = new Map(existing.map((row) => [row.code, row]));
  let inserted = 0;
  let updated = 0;

  // Hai lượt: lượt 1 tạo/cập nhật nút chưa gắn cha, lượt 2 gắn parent_id
  // khi mọi mã đã có id (cha luôn đứng trước con trong danh sách seed,
  // nhưng nút cũ tạo dở từ ensureKnowledgeNode có thể thiếu cha).
  for (const node of nodes) {
    const row = byCode.get(node.code);
    if (!row) {
      const [created] = await db.insert(schema.knowledgeNodes).values({
        code: node.code,
        title: node.title,
        grade: node.grade,
        chapter: node.chapter,
        formulaSummaryTex: node.formulaSummaryTex,
        parentId: null,
        position: node.position,
      }).returning();
      if (created) byCode.set(node.code, created);
      inserted += 1;
    }
  }
  for (const node of nodes) {
    const row = byCode.get(node.code);
    if (!row) continue;
    const parentId = node.parentCode ? (byCode.get(node.parentCode)?.id ?? null) : null;
    const formulaSummaryTex = row.formulaSummaryTex || node.formulaSummaryTex;
    if (
      row.title !== node.title
      || row.grade !== node.grade
      || row.chapter !== node.chapter
      || row.parentId !== parentId
      || row.position !== node.position
      || row.formulaSummaryTex !== formulaSummaryTex
    ) {
      await db.update(schema.knowledgeNodes).set({
        title: node.title,
        grade: node.grade,
        chapter: node.chapter,
        formulaSummaryTex,
        parentId,
        position: node.position,
      }).where(eq(schema.knowledgeNodes.id, row.id));
      updated += 1;
    }
  }

  const edges = knowledgeSeedEdges();
  let edgesInserted = 0;
  for (const edge of edges) {
    const node = byCode.get(edge.nodeCode);
    const prerequisite = byCode.get(edge.prerequisiteCode);
    if (!node || !prerequisite) continue;
    const [created] = await db.insert(schema.knowledgePrerequisites).values({
      nodeId: node.id,
      prerequisiteNodeId: prerequisite.id,
      weight: edge.weight,
    }).onConflictDoNothing().returning();
    if (created) edgesInserted += 1;
  }

  return {
    nodesTotal: nodes.length,
    nodesInserted: inserted,
    nodesUpdated: updated,
    edgesTotal: edges.length,
    edgesInserted,
  };
}
