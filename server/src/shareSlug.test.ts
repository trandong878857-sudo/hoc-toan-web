import { describe, expect, test } from "bun:test";
import {
  buildSharePath,
  decodeQuestionSlug,
  encodeQuestionSlug,
  isShareFrameType,
  isValidPublicSlug,
} from "./shareSlug";

const TEST_SECRET = "test-share-secret-0123456789abcdef0123456789abcdef";

describe("shareSlug", () => {
  test("mã hóa & giải mã hai chiều ID câu hỏi không cần bảng tra cứu phụ", () => {
    for (const id of [1, 7, 42, 25990, 25991, 123456, 9876543]) {
      const slug = encodeQuestionSlug(id, TEST_SECRET);
      expect(slug.startsWith("q_")).toBe(true);
      if (id >= 100) expect(slug).not.toContain(String(id));
      expect(decodeQuestionSlug(slug, TEST_SECRET)).toBe(id);
    }

    // 2 ID liền kề cho slug hoàn toàn khác nhau, không đoán tuần tự được
    const s1 = encodeQuestionSlug(25990, TEST_SECRET);
    const s2 = encodeQuestionSlug(25991, TEST_SECRET);
    expect(s1).not.toBe(s2);
    expect(s1.slice(-8)).not.toBe(s2.slice(-8));
  });

  test("từ chối tuyệt đối ID số trần, slug sửa tay dù 1 ký tự hoặc sai secret (-> null / 404)", () => {
    expect(decodeQuestionSlug("25990", TEST_SECRET)).toBeNull();
    expect(decodeQuestionSlug("1", TEST_SECRET)).toBeNull();
    expect(decodeQuestionSlug("q_25990", TEST_SECRET)).toBeNull();
    expect(decodeQuestionSlug("", TEST_SECRET)).toBeNull();

    const valid = encodeQuestionSlug(25990, TEST_SECRET);
    // Đổi 1 ký tự bất kỳ ở payload hoặc chữ ký HMAC
    const lastCh = valid[valid.length - 1]!;
    const flippedLast = lastCh === "a" ? "b" : "a";
    expect(decodeQuestionSlug(valid.slice(0, -1) + flippedLast, TEST_SECRET)).toBeNull();

    const midCh = valid[3]!;
    const flippedMid = midCh === "x" ? "y" : "x";
    expect(decodeQuestionSlug(valid.slice(0, 3) + flippedMid + valid.slice(4), TEST_SECRET)).toBeNull();

    // Sai secret
    expect(decodeQuestionSlug(valid, "another-secret-0123456789abcdef0123456789")).toBeNull();
  });

  test("kiểm tra loại đường dẫn và ghép query ?calc=580|880", () => {
    expect(isShareFrameType("casio")).toBe(true);
    expect(isShareFrameType("cau-hoi")).toBe(true);
    expect(isShareFrameType("kien-thuc")).toBe(true);
    expect(isShareFrameType("khac")).toBe(false);

    expect(isValidPublicSlug("BM_SHORT_12_23")).toBe(true);
    expect(isValidPublicSlug("11.1.1")).toBe(true);
    expect(isValidPublicSlug("../etc/passwd")).toBe(false);

    expect(buildSharePath("casio", "BM_SHORT_12_23", "880")).toBe("/s/casio/BM_SHORT_12_23?calc=880");
    expect(buildSharePath("cau-hoi", "q_abc12345678")).toBe("/s/cau-hoi/q_abc12345678");
  });
});
