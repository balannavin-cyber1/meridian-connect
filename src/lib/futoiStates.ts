// Futures-block display text — pure: every named state maps to its words here.
// No I/O, no clock. NULL is a named absence ("–"), never 0.
import { isHeld } from "./reservedDays";

/** A free day's comparison must not disclose a reserved index-day. */
export function heldComparisonText(symbol: "NIFTY" | "SENSEX", previousDate: unknown): string | null {
  return typeof previousDate === "string" && isHeld(symbol, previousDate)
    ? "comparison with a held day: held for the expiry study"
    : null;
}

export const DASH = "–";

export function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
}

const fmt = (a: number, d: number) => a.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });

/** A figure with its unit; NULL in → "–". */
export function plain(v: unknown, d = 0, unit = ""): string {
  const x = num(v);
  return x == null ? DASH : `${x < 0 ? "−" : ""}${fmt(Math.abs(x), d)}${unit}`;
}

/** A change with its sign written out (+/−); NULL in → "–". */
export function signed(v: unknown, d = 0, unit = ""): string {
  const x = num(v);
  return x == null ? DASH : `${x > 0 ? "+" : x < 0 ? "−" : ""}${fmt(Math.abs(x), d)}${unit}`;
}

/** Feed balance is a ratio, not a quantity; keep its two decimal places. */
export function balanceDisplay(v: unknown): string {
  const x = num(v);
  return x == null ? DASH : x.toFixed(2);
}

/** Compare the first and last timed non-NULL spots from the same session. */
export function spotSinceOpen(rows: { ts?: unknown; spot?: unknown }[]): string {
  const spots = rows.filter((r) => num(r.spot) != null && typeof r.ts === "string" && Number.isFinite(Date.parse(r.ts)))
    .sort((a, b) => Date.parse(String(a.ts)) - Date.parse(String(b.ts)));
  if (!spots.length) return "no spot";
  const last = spots[spots.length - 1];
  const time = new Date(String(last.ts)).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
  return `${signed(num(last.spot)! - num(spots[0].spot)!, 2, " pts")} (to ${time})`;
}

/** 100 × change ÷ base; NULL or a zero base in → null. */
export function pctOf(change: unknown, base: unknown): number | null {
  const c = num(change), b = num(base);
  return c == null || b == null || b === 0 ? null : (100 * c) / b;
}

const CLASS: Record<string, string> = {
  long_buildup: "Long build-up (price ↑, OI ↑)",
  short_covering: "Short covering (price ↑, OI ↓)",
  short_buildup: "Short build-up (price ↓, OI ↑)",
  long_unwinding: "Long unwinding (price ↓, OI ↓)",
  flat: "Flat",
};

export function classText(cls: unknown): string {
  return typeof cls === "string" && Object.hasOwn(CLASS, cls) ? CLASS[cls] : DASH;
}

const held = (reason: unknown) => (typeof reason === "string" && reason ? `held · ${reason}` : "held");

export function classStateText(state: unknown, heldReason: unknown): string {
  if (state === "held_nifty_near_drift") return held(heldReason);
  if (state === "gap") return "gap";
  if (state === "near_closed") return "near contract closed (expiry day)";
  if (state === "post_close") return "post-close read";
  return DASH;
}

/** One 15/30/60-minute class cell. A held direction is never shown as a class. */
export function classDisplay(cls: unknown, state: unknown, heldReason: unknown, directionHeld: unknown): string {
  if (directionHeld === true) return held(heldReason);
  return cls == null ? classStateText(state, heldReason) : classText(cls);
}

/** Previous-official-close change: null means "show the figures". */
export function prevOfficialText(state: unknown, heldReason: unknown, directionHeld: unknown): string | null {
  if (directionHeld === true || state === "held_nifty_near_drift") return held(heldReason);
  if (state === "ok") return null;
  if (state === "expiry_settled") return "previous day was an expiry; not comparable";
  if (state === "official_missing") return "no official figure";
  return DASH;
}

export function basisDisplay(basis: unknown, state: unknown): string {
  if (state === "ok") return plain(basis, 2, " pts");
  if (state === "cash_auction") return `${plain(basis, 2, " pts")} · cash closing auction (15:31–15:45)`;
  if (state === "no_spot") return "no spot";
  if (state === "near_closed") return "near contract closed";
  if (state === "post_close") return "post-close";
  return DASH;
}

export function rollText(inRollWeek: unknown, rollShare: unknown): string {
  if (inRollWeek !== true) return "not roll week";
  const s = num(rollShare);
  return s == null ? DASH : plain(s * 100, 1, " %");
}

export function srcText(src: unknown): string {
  if (src === "mixed_fyers") return "Fyers fill (operator only)";
  if (src === "gap") return "gap";
  return "";
}

export function nowLabel(postClose: unknown): string {
  return postClose === true ? "post-close read 15:55" : "";
}

export function closedContractText(flag: unknown): string {
  return flag === true ? "an expiring contract is carried at its 15:30 value" : "";
}

/** Raw NIFTY ΔF over 15/30/60 min is provisional while the direction is held. */
export function rawDeltaNote(directionHeld: unknown): string {
  return directionHeld === true ? "held — provisional" : "";
}

/** End-of-day `day_state`: null means "show the figures". */
export function dayStateText(state: unknown): string | null {
  if (state === "ok") return null;
  if (state === "no_previous") return "no previous day";
  if (state === "expiry_settled") return "after expiry; not comparable";
  return DASH;
}

/** End-of-day ΔF from the previous session: a figure only when `day_state` is ok. */
export function dayDeltaDisplay(state: unknown, dF: unknown): string {
  return dayStateText(state) ?? signed(dF, 0, " contracts");
}

/** End-of-day class: the minute wording; with no class, the `day_state` text. */
export function dayClassDisplay(cls: unknown, state: unknown): string {
  return cls == null ? (dayStateText(state) ?? DASH) : classText(cls);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-11" → "11 Dec"; anything else → "–". */
export function ddMon(date: unknown): string {
  const m = typeof date === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(date) : null;
  const mon = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return m && mon ? `${m[3]} ${mon}` : DASH;
}

export const FUTOI_FNS: Record<string, (...a: unknown[]) => unknown> = {
  plain: (v, d, u) => plain(v, d as number, u as string),
  signed: (v, d, u) => signed(v, d as number, u as string),
  pctOf, classText, classStateText, classDisplay, prevOfficialText,
  basisDisplay, rollText, srcText, nowLabel, closedContractText, rawDeltaNote,
  dayStateText, dayDeltaDisplay, dayClassDisplay, ddMon,
  heldComparisonText: (symbol, date) => heldComparisonText(symbol as "NIFTY" | "SENSEX", date),
  balanceDisplay,
  spotSinceOpen: (rows) => spotSinceOpen(rows as { ts?: unknown; spot?: unknown }[]),
};
