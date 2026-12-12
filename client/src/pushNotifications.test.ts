// Test đường dẫn mở khi bấm vào thông báo đẩy — chỉ nhận đúng các
// đường trong app, còn lại chỉ mở app (trả null).
// Chạy: bun test client/src/pushNotifications.test.ts
import { describe, expect, test } from "bun:test";
import { resolveNotificationPath } from "./pushNotifications";

describe("resolveNotificationPath", () => {
  test("đường trong app thì nhận", () => {
    expect(resolveNotificationPath("/")).toBe("/");
    expect(resolveNotificationPath("/hoc/thu-vien")).toBe("/hoc/thu-vien");
    expect(resolveNotificationPath("/hoc/vao-lop")).toBe("/hoc/vao-lop");
    expect(resolveNotificationPath("/hoc/nhiem-vu")).toBe("/hoc/nhiem-vu");
    expect(resolveNotificationPath("/khoa-hoc")).toBe("/khoa-hoc");
    expect(resolveNotificationPath("/thu-vien")).toBe("/thu-vien");
    expect(resolveNotificationPath("/ban-khoa-hoc")).toBe("/ban-khoa-hoc");
  });

  test("đuôi / thừa thì gọt, vẫn nhận", () => {
    expect(resolveNotificationPath("/hoc/thu-vien/")).toBe("/hoc/thu-vien");
    expect(resolveNotificationPath("/khoa-hoc/")).toBe("/khoa-hoc");
  });

  test("đường lạ / ngoài app / có query / rỗng thì từ chối", () => {
    expect(resolveNotificationPath("/admin")).toBeNull();
    expect(resolveNotificationPath("/hoc/thu-vien?x=1")).toBeNull();
    expect(resolveNotificationPath("/hoc/thu-vien#neo")).toBeNull();
    expect(resolveNotificationPath("https://hocgihocdi.online/hoc/thu-vien")).toBeNull();
    expect(resolveNotificationPath("")).toBeNull();
    expect(resolveNotificationPath(null)).toBeNull();
    expect(resolveNotificationPath(undefined)).toBeNull();
  });
});
