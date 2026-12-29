import { describe, expect, test } from "bun:test";
import { isPureGuestHomeUrl } from "./main";

describe("K7-4 BootstrapRouter — isPureGuestHomeUrl strict guest routing", () => {
  test("allows pure guest `/` and passive ad attribution params, elevates all app/payment/auth routes to FullApp", () => {
    expect(isPureGuestHomeUrl("/", "", "")).toBe(true);
    expect(isPureGuestHomeUrl("/", "?utm_source=facebook&utm_campaign=thpt2027&fbclid=IwAR123", "")).toBe(true);
    expect(isPureGuestHomeUrl("/", "?gclid=abc&ttclid=def&zarsrc=30", "")).toBe(true);

    // Stored student session/code -> go straight to FullApp
    expect(isPureGuestHomeUrl("/", "", "", true)).toBe(false);

    // SePay return URLs, invited class codes, teacher referrals, auth intents, course/library links & hashes -> FullApp
    expect(isPureGuestHomeUrl("/", "?tron-de=1&order=HTK7M2QX9P4R&payment=success", "")).toBe(false);
    expect(isPureGuestHomeUrl("/", "?join=K7M2QX", "")).toBe(false);
    expect(isPureGuestHomeUrl("/", "?ref=GV123", "")).toBe(false);
    expect(isPureGuestHomeUrl("/", "?auth=login", "")).toBe(false);
    expect(isPureGuestHomeUrl("/", "?teacher-register=1", "")).toBe(false);
    expect(isPureGuestHomeUrl("/", "?course=24", "")).toBe(false);
    expect(isPureGuestHomeUrl("/", "?library=1", "")).toBe(false);
    expect(isPureGuestHomeUrl("/", "", "#thu-vien-de-thi")).toBe(false);
    expect(isPureGuestHomeUrl("/hoc/hom-nay", "", "")).toBe(false);
  });
});
