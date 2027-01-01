export type BuyPanelState = "no-bank" | "cta" | "auth" | "form" | "qr" | "paid"; export function resolveBuyPanelState(input: { loggedIn: boolean;
  bankConfigured: boolean; hasOrder: boolean; orderPaid: boolean; authOpen: boolean; }): BuyPanelState { if (input.orderPaid) return "paid";
  if (input.hasOrder) return "qr"; if (!input.bankConfigured) return "no-bank"; if (!input.loggedIn && input.authOpen) return "auth";
  if (!input.loggedIn) return "cta"; return "form"; }
