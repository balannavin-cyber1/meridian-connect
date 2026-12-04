// Display-only expiry safeguards; diagnostic rows remain untouched.
export const CORRIDOR_DTE0_WORD = "window sized for a full day; walls may sit wider than the priced move";
const WORDS: Record<string, string> = {
  LATE_EXPIRY: "late expiry: not shown",
  POST_STOP: "contract stopped: not shown",
  STOP_UNKNOWN: "stop time unknown: not shown",
};
export function testOverride(base = import.meta.env?.BASE_URL ?? "/", search = typeof window === "undefined" ? "" : window.location.search) {
  const params = new URLSearchParams(search);
  const xs = params.get("xs");
  const staging = base.startsWith("/staging/");
  const status = staging && xs != null && Object.hasOwn(WORDS, xs) ? xs : null;
  const dte0 = staging && params.get("xdte0") === "1";
  return { status, dte0, active: status != null || dte0 };
}
export function statusOf(row: { expiry_status?: unknown } | null | undefined): string | null {
  return typeof row?.expiry_status === "string" && row.expiry_status.length > 0 ? row.expiry_status : null;
}
export function displayStatus(row: { expiry_status?: unknown } | null | undefined): string | null {
  return testOverride().status ?? statusOf(row);
}
export function statusWord(s: string): string {
  return Object.hasOwn(WORDS, s) ? WORDS[s] : "not shown";
}
export function corridorDte0(row: { dte?: unknown } | null | undefined, fallback: number | null | undefined): boolean {
  if (testOverride().dte0) return true;
  return (row?.dte == null ? fallback : Number(row.dte)) === 0;
}
