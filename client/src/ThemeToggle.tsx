import { recordHandledCatchV605 } from "./runtimeSafetyV605";
import { useSyncExternalStore } from "react"; import { api } from "./api"; import { updateLogoFavicon } from "./ColorTheme";
export type ThemeMode = "light" | "dark"; export type ThemeAccount = | { kind: "owner" } | { kind: "teacher" }
  | { kind: "student"; accessCode?: string; sessionToken?: string }; let current: ThemeMode = "light"; let account: ThemeAccount | null = null;
let accountKey = ""; const listeners = new Set<() => void>(); let themeSwitchTimer = 0; function applyTheme(next: ThemeMode) { current = next;
  document.documentElement.classList.add("theme-switching"); window.clearTimeout(themeSwitchTimer);
  themeSwitchTimer = window.setTimeout(() => document.documentElement.classList.remove("theme-switching"), 300);
  document.documentElement.setAttribute("data-theme", next); updateLogoFavicon(); for (const listener of listeners) listener(); }
function clearLegacyGuestTheme() { try { window.localStorage.removeItem("ht-theme"); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
export function syncAccountTheme(nextAccount: ThemeAccount | null): void { clearLegacyGuestTheme(); const key = nextAccount ? JSON.stringify(nextAccount) : "";
  if (key === accountKey) return; accountKey = key; account = nextAccount; applyTheme("light"); if (!nextAccount) return; const requestedKey = key;
  void api.getMyTheme({ accountKind: nextAccount.kind, accessCode: nextAccount.kind === "student" ? nextAccount.accessCode : undefined,
    sessionToken: nextAccount.kind === "student" ? nextAccount.sessionToken : undefined, }).then((result) => {
    if (accountKey === requestedKey) applyTheme(result.theme); }).catch(() => { }); }
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function getSnapshot(): ThemeMode { return current; }
export function useThemeMode(): { theme: ThemeMode; toggleTheme: () => void } { const theme = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const toggleTheme = () => { const next: ThemeMode = theme === "dark" ? "light" : "dark"; applyTheme(next); clearLegacyGuestTheme(); if (!account) return;
    const savingAccount = account; void api.updateMyTheme({ accountKind: savingAccount.kind,
      accessCode: savingAccount.kind === "student" ? savingAccount.accessCode : undefined,
      sessionToken: savingAccount.kind === "student" ? savingAccount.sessionToken : undefined, theme: next, }).catch(() => { }); };
  return { theme, toggleTheme }; }
function SunIcon() { return (<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>); }
function MoonIcon() { return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>); }
export function ThemeToggle() { const { theme, toggleTheme } = useThemeMode(); const isDark = theme === "dark";
  const label = isDark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"; return (<button
      type="button"
      className="theme-toggle"
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
    >
      {isDark ? <SunIcon /> : <MoonIcon />}
    </button>); }
