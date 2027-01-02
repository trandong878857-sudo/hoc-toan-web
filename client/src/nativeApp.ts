import { recordHandledCatchV605 } from "./runtimeSafetyV605";
import { Capacitor } from "@capacitor/core"; export type AppPlatform = "ios" | "android" | "web"; export function nativePlatform(): AppPlatform { try {
    const platform = Capacitor.getPlatform(); if (platform === "ios" || platform === "android") return platform; } catch (_errV605) { recordHandledCatchV605(_errV605); }
  return "web"; }
export function isNativeApp(platform: AppPlatform = nativePlatform()): boolean { return platform !== "web"; }
export function shouldShowInAppBackButton(): boolean { if (isNativeApp()) return true; if (typeof window === "undefined") return false; try {
    const standaloneMedia = window.matchMedia?.("(display-mode: standalone)")?.matches === true;
    const iosStandalone = Boolean((window.navigator as any)?.standalone === true); return standaloneMedia || iosStandalone; } catch { return false; } }
