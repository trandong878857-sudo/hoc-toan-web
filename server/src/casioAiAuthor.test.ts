import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { Actions } from "./actions";
import {
  CASIO_EMULATOR_SCHEMA_PROMPT,
  KNTT_CASIO_BLUEPRINTS,
  VALID_BRIDGE_KEYS,
  matchLessonToKnttCasioBlueprint,
  normalizeCasioAiDraft,
  pickBestAnchorCandidates,
  sanitizeBridgeKeys,
} from "./casioAiAuthor";
import { ensureCasioSkillsMigration } from "./casioSkillsService";
import { createMigratedTestDb } from "./testDb";
import type { Ctx } from "./standalone/shim";

function fakeCtx(db: ReturnType<typeof createMigratedTestDb>["db"], isOwner = true): Ctx {
  return {
    db: (() => db) as unknown as Ctx["db"],
    viewer: isOwner ? { isOwner: true } : undefined,
    blobs: {
      getUrl: async (key: string) => `/blobs/${key}`,
    },
    invalidateQueries: () => {},
  } as unknown as Ctx;
}

describe("casioAiAuthor (whitelist bridge.js, KNTT scanner & 1-click lesson assign)", () => {
  test("sanitizeBridgeKeys ánh xạ tên phím thật 580/880 và loại bỏ 100% phím AI bịa", () => {
    const raw = [
      "SHIFT",
      "HOME",
      "▼",
      "3",
      "1",
      "TOOLS",
      "FORMAT",
      "EXE",
      "AC",
      "S<=>D",
      "×",
      "calc",      // bịa / không nằm trong bridge.js
      "solve",     // bịa
      "sto",       // bịa
      "alpha",     // bịa
      "fake_key",  // bịa
      "equals",
    ];
    const cleaned = sanitizeBridgeKeys(raw);
    expect(cleaned).toEqual([
      "shift",
      "menu",
      "cursor-down",
      "3",
      "1",
      "optn",
      "toggle-exact",
      "equals",
      "clear",
      "toggle-exact",
      "multiply",
      "equals",
    ]);
    for (const k of cleaned) {
      expect(VALID_BRIDGE_KEYS.has(k)).toBe(true);
    }

    // Kiểm tra System Prompt khóa chặt sơ đồ fx-580VN X & fx-880BTG và chuẩn SGK KNTT
    expect(CASIO_EMULATOR_SCHEMA_PROMPT).toContain("SHIFT -> MENU");
    expect(CASIO_EMULATOR_SCHEMA_PROMPT).toContain("\\sigma_x");
    expect(CASIO_EMULATOR_SCHEMA_PROMPT).toContain("Q_k");
    expect(CASIO_EMULATOR_SCHEMA_PROMPT).toContain("TOOLS");
    expect(CASIO_EMULATOR_SCHEMA_PROMPT).toContain("FORMAT");

    // Kiểm tra normalizeCasioAiDraft lọc sạch keys trước khi trả về
    const norm = normalizeCasioAiDraft(
      {
        code: "  BPT Bậc Hai 10  ",
        topic: "Toán 10 · BPT bậc hai",
        badge: "MENU A",
        title: "Giải BPT bậc hai",
        steps580Tex: "MENU → A → 2 → nhập hệ số",
        steps880Tex: "HOME → Inequality → nhập hệ số → EXE",
        keys580: ["menu", "negative", "2", "invented-btn", "equals"],
        keys880: ["HOME", "TOOLS", "not-a-key", "EXE"],
        expectedTex: "$x \\in (1; 3)$",
        tipTex: "Đọc đúng chiều dấu bất phương trình.",
      },
      { grade: "Lớp 10", lesson: "Bài 17: Dấu của tam thức bậc hai" },
    );
    expect(norm.code).toBe("bpt-bac-hai-10");
    expect(norm.keys580).toEqual(["menu", "negative", "2", "equals"]);
    expect(norm.keys880).toEqual(["menu", "optn", "equals"]);
  });

  test("matchLessonToKnttCasioBlueprint nhận đúng ~17 nhóm bài bấm máy KNTT và bỏ qua bài lý thuyết / hình không gian thuần", () => {
    expect(KNTT_CASIO_BLUEPRINTS.length).toBe(17);

    // Các bài CÓ kỹ thuật Casio thiết thực
    expect(matchLessonToKnttCasioBlueprint("Lớp 10", "Bài 4: Hệ bất phương trình bậc nhất hai ẩn")?.key).toBe("k10-he-bpt-hai-an");
    expect(matchLessonToKnttCasioBlueprint("Lớp 10", "Bài 6: Hệ thức lượng trong tam giác")?.key).toBe("k10-he-thuc-luong-tam-giac");
    expect(matchLessonToKnttCasioBlueprint("Lớp 10", "Bài 17: Dấu của tam thức bậc hai")?.key).toBe("k10-bpt-bac-hai");
    expect(matchLessonToKnttCasioBlueprint("Lớp 10", "Bài 24: Hoán vị, chỉnh hợp và tổ hợp")?.key).toBe("k10-to-hop-xac-suat");
    expect(matchLessonToKnttCasioBlueprint("Lớp 10", "Bài 13: Các số đặc trưng đo xu thế trung tâm")?.key).toBe("k10-thong-ke-khong-ghep-nhom");
    expect(matchLessonToKnttCasioBlueprint("Lớp 11", "Bài 8: Mẫu số liệu ghép nhóm")?.key).toBe("k11-thong-ke-ghep-nhom");
    expect(matchLessonToKnttCasioBlueprint("Lớp 11", "Bài 16: Giới hạn của hàm số")?.key).toBe("k11-gioi-han");
    expect(matchLessonToKnttCasioBlueprint("Lớp 12", "Bài 10: Phương sai và độ lệch chuẩn của mẫu số liệu ghép nhóm")?.key).toBe("k12-phuong-sai-ghep-nhom");
    expect(matchLessonToKnttCasioBlueprint("Lớp 12", "Bài 12: Tích phân")?.key).toBe("k12-nguyen-ham-tich-phan");
    expect(matchLessonToKnttCasioBlueprint("Lớp 12", "Bài 18: Xác suất có điều kiện")?.key).toBe("k12-xac-suat-co-dieu-kien");

    // Các bài lý thuyết / hình không gian tổng hợp PHẢI bị bỏ qua
    expect(matchLessonToKnttCasioBlueprint("Lớp 10", "Bài 1: Mệnh đề")).toBeNull();
    expect(matchLessonToKnttCasioBlueprint("Lớp 10", "Bài 2: Tập hợp và các phép toán trên tập hợp")).toBeNull();
    expect(matchLessonToKnttCasioBlueprint("Lớp 11", "Bài 11: Hai đường thẳng song song")).toBeNull();
    expect(matchLessonToKnttCasioBlueprint("Lớp 11", "Bài 25: Hai mặt phẳng vuông góc")).toBeNull();
    expect(matchLessonToKnttCasioBlueprint("Lớp 12", "Hoạt động thực hành trải nghiệm")).toBeNull();
  });

  test("pickBestAnchorCandidates ưu tiên câu Mức 1 ngắn gọn, có số liệu cụ thể và không dính hình TikZ", () => {
    const picked = pickBestAnchorCandidates([
      {
        id: 101,
        grade: "Lớp 10",
        lesson: "Bài 17: Dấu của tam thức bậc hai",
        questionType: "multiple_choice",
        level: 3,
        status: "approved",
        promptTex: "Tìm tham số $m$ để $x^2 - 2mx + 4 > 0$ với mọi $x \\in \\mathbb{R}$.",
        optionsJson: "[]",
        answerTex: "A",
        explanationTex: "Giải delta âm.",
        casioSkillCodes: "[]",
      },
      {
        id: 102,
        grade: "Lớp 10",
        lesson: "Bài 17: Dấu của tam thức bậc hai",
        questionType: "multiple_choice",
        level: 1,
        status: "approved",
        promptTex: "Quan sát hình vẽ sau @@TIKZ@@ để xét dấu tam thức.",
        optionsJson: "[]",
        answerTex: "B",
        explanationTex: "Nhìn hình.",
        casioSkillCodes: "[]",
      },
      {
        id: 103,
        grade: "Lớp 10",
        lesson: "Bài 17: Dấu của tam thức bậc hai",
        questionType: "short_answer",
        level: 1,
        status: "approved",
        promptTex: "Giải bất phương trình $x^2 - 5x + 6 \\le 0$.",
        optionsJson: "[]",
        answerTex: "[2; 3]",
        explanationTex: "Bấm MENU A trên fx-580VN X cho kết quả $2 \\le x \\le 3$.",
        casioSkillCodes: "[]",
      },
    ]);

    expect(picked[0]?.id).toBe(103);
    expect(picked[0]?.level).toBe(1);
  });

  test("scanKnttCasioCandidates & approveAndAssignCasioSkillToLesson duyệt và gán tự động cho toàn bộ câu hỏi của bài học", async () => {
    const { sqlite, db } = createMigratedTestDb({ foreignKeys: false });
    ensureCasioSkillsMigration(
      sqlite as unknown as Parameters<typeof ensureCasioSkillsMigration>[0],
      join(import.meta.dir, "..", "..", "drizzle"),
    );

    const ownerCtx = fakeCtx(db, true);
    const nonOwnerCtx = fakeCtx(db, false);

    // Tạo 3 bài học: 2 bài Casio (BPT bậc hai Lớp 10 + Giới hạn Lớp 11) và 1 bài lý thuyết (Mệnh đề Lớp 10)
    await Actions.saveBankLesson.handler(ownerCtx, {
      grade: "Lớp 10",
      chapter: "Chương I",
      title: "Bài 1: Mệnh đề",
    });
    await Actions.saveBankLesson.handler(ownerCtx, {
      grade: "Lớp 10",
      chapter: "Chương VI",
      title: "Bài 17: Dấu của tam thức bậc hai",
    });
    await Actions.saveBankLesson.handler(ownerCtx, {
      grade: "Lớp 11",
      chapter: "Chương V",
      title: "Bài 16: Giới hạn của hàm số",
    });

    // Thêm 2 câu vào bài BPT bậc hai (1 câu M1 + 1 câu M2) và 1 câu vào bài Mệnh đề
    const q1 = await Actions.saveBankQuestion.handler(ownerCtx, {
      grade: "Lớp 10",
      lesson: "Bài 17: Dấu của tam thức bậc hai",
      questionType: "short_answer",
      level: 1,
      promptTex: "Giải bất phương trình $x^2 - 4x + 3 < 0$.",
      options: [],
      answerTex: "(1; 3)",
      explanationTex: "Bấm MENU A nhập 1, -4, 3.",
      tags: "bpt",
    });
    const q2 = await Actions.saveBankQuestion.handler(ownerCtx, {
      grade: "Lớp 10",
      lesson: "Bài 17: Dấu của tam thức bậc hai",
      questionType: "short_answer",
      level: 2,
      promptTex: "Tìm tập nghiệm của bất phương trình $2x^2 - 7x + 3 \\ge 0$.",
      options: [],
      answerTex: "(-oo; 1/2] U [3; +oo)",
      explanationTex: "Bấm MENU A.",
      tags: "bpt",
    });
    const qTheory = await Actions.saveBankQuestion.handler(ownerCtx, {
      grade: "Lớp 10",
      lesson: "Bài 1: Mệnh đề",
      questionType: "short_answer",
      level: 1,
      promptTex: "Mệnh đề phủ định của $2 > 1$ là gì?",
      options: [],
      answerTex: "2 <= 1",
      explanationTex: "Phủ định trực tiếp.",
      tags: "menh-de",
    });

    // Non-owner bị chặn ở cả scan lẫn approveAndAssign
    await expect(Actions.scanKnttCasioCandidates.handler(nonOwnerCtx, {})).rejects.toThrow();

    // Owner quét 3 bài -> chỉ khớp đúng 2 bài bấm Casio (bỏ qua Bài 1: Mệnh đề)
    const scan = await Actions.scanKnttCasioCandidates.handler(ownerCtx, {});
    expect(scan.stats.totalLessonsScanned).toBe(3);
    expect(scan.stats.matchedLessonsCount).toBe(2);
    const bptItem = scan.items.find((i) => i.lesson === "Bài 17: Dấu của tam thức bậc hai")!;
    expect(bptItem.candidates[0]?.id).toBe(q1.id);
    expect(bptItem.totalQuestions).toBe(2);
    expect(bptItem.level1Count).toBe(1);

    // Admin bấm "✓ Duyệt & Gán cho toàn bài học" (cố tình truyền kèm 1 mã phím giả để xác nhận bộ lọc whitelist)
    const approved = await Actions.approveAndAssignCasioSkillToLesson.handler(ownerCtx, {
      code: "bpt-bac-hai-menu-a-10",
      topic: "Toán 10 · Bất phương trình bậc hai",
      badge: "MENU A · Inequality",
      title: "Giải nhanh bất phương trình bậc hai một ẩn",
      anchorQuestionId: q1.id,
      promptTex: "Giải bất phương trình $x^2 - 4x + 3 < 0$.",
      steps580Tex: "MENU → (-) (A) → 2 → chọn dạng $< 0$ → nhập $1, -4, 3$ → `=`.",
      steps880Tex: "HOME → Inequality → bậc 2 → chọn $< 0$ → nhập $1, -4, 3$ → `EXE`.",
      keys580: ["menu", "negative", "2", "fake_ai_key", "equals"],
      keys880: ["HOME", "2", "bad_button", "EXE"],
      expectedTex: "$1 < x < 3$",
      tipTex: "Kiểm tra hệ số $a$ trước khi nhập $a, b, c$ vào MENU A.",
      showOnStorefront: false,
      sortOrder: 20,
      grade: "Lớp 10",
      lesson: "Bài 17: Dấu của tam thức bậc hai",
    });

    expect(approved.code).toBe("bpt-bac-hai-menu-a-10");
    expect(approved.assignedCount).toBe(2);
    expect(approved.skippedCount).toBe(0);
    expect(approved.totalLessonQuestions).toBe(2);

    // Kiểm tra mảng keys đã lọc sạch phím giả trong CSDL
    const skillsList = await Actions.listCasioSkills.handler(ownerCtx, { codes: ["bpt-bac-hai-menu-a-10"] });
    expect(skillsList.skills[0]?.keys580).toEqual(["menu", "negative", "2", "equals"]);
    expect(skillsList.skills[0]?.keys880).toEqual(["menu", "2", "equals"]);
    expect(skillsList.skills[0]?.linkedQuestionCount).toBe(2);

    // Kiểm tra cả q1 và q2 đều đã được gán, còn qTheory (Bài 1: Mệnh đề) không bị chạm
    const bank = await Actions.listQuestionBank.handler(ownerCtx, { search: "", limit: 30, offset: 0, sortBy: "newest" });
    expect(bank.questions.find((q) => q.id === q1.id)?.casioSkillCodes).toEqual(["bpt-bac-hai-menu-a-10"]);
    expect(bank.questions.find((q) => q.id === q2.id)?.casioSkillCodes).toEqual(["bpt-bac-hai-menu-a-10"]);
    expect(bank.questions.find((q) => q.id === qTheory.id)?.casioSkillCodes).toEqual([]);

    // Gọi lại lần 2 phải idempotent (0 câu bị ghi trùng)
    const secondApprove = await Actions.approveAndAssignCasioSkillToLesson.handler(ownerCtx, {
      id: approved.skillId,
      code: "bpt-bac-hai-menu-a-10",
      topic: "Toán 10 · Bất phương trình bậc hai",
      badge: "MENU A · Inequality",
      title: "Giải nhanh bất phương trình bậc hai một ẩn",
      anchorQuestionId: q1.id,
      promptTex: "Giải bất phương trình $x^2 - 4x + 3 < 0$.",
      steps580Tex: "MENU → A",
      steps880Tex: "HOME → Inequality",
      keys580: ["menu", "negative"],
      keys880: ["menu"],
      expectedTex: "$1 < x < 3$",
      tipTex: "Mẹo $a \\ne 0$.",
      showOnStorefront: true,
      sortOrder: 20,
      grade: "Lớp 10",
      lesson: "Bài 17: Dấu của tam thức bậc hai",
    });
    expect(secondApprove.assignedCount).toBe(0);
    expect(secondApprove.skippedCount).toBe(2);
  });
});
