// Reserved index-days for the expiry study — pure: no I/O, no clock. Fail-closed:
// inside the window an index-day is held unless it is on the free list.
// Adding a confirmed free day is a one-line change to FREE_DAYS.

export const RESERVED_WINDOW = { from: "2026-11-27", to: "2027-01-29" }; // inclusive, IST trading_day
export const FREE_DAYS: Record<"NIFTY" | "SENSEX", string[]> = {
  NIFTY:  ["2026-12-02", "2026-12-03", "2026-12-09", "2026-12-10", "2026-12-16"],
  SENSEX: ["2026-11-27", "2026-11-30", "2026-12-04", "2026-12-07", "2026-12-11", "2026-12-14", "2026-12-18", "2026-12-21"],
};

/** True when the day is inside the reserved window and not on the index's free list. */
export function isHeld(symbol: "NIFTY" | "SENSEX", day: string): boolean {
  const d = String(day).slice(0, 10);
  return d >= RESERVED_WINDOW.from && d <= RESERVED_WINDOW.to && !FREE_DAYS[symbol].includes(d);
}
