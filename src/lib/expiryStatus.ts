// Display-only expiry safeguards; diagnostic rows remain untouched.
export const CORRIDOR_DTE0_WORD = "window sized for a full day; walls may sit wider than the priced move";
export const CORRIDOR_DTE0_SENTENCE = "The corridor window is sized for a full day; the walls may sit wider than the priced move";
const WINDOW_KINDS = ["FULL_DAY_SIGMA", "MOVE_TO_STOP", "UNAVAILABLE"] as const;
type WindowKind = (typeof WINDOW_KINDS)[number];
type WallsRow = { window_kind?: unknown; move_to_stop_points?: unknown; move_status?: unknown; put_wall?: unknown; call_wall?: unknown; corridor_state?: unknown; dte?: unknown };
const MOVE_REASONS: Record<string, string> = {
  LATE_EXPIRY: "within 30 minutes of the stop",
  POST_STOP: "contract stopped", NO_FORWARD: "no forward from the quotes",
  NO_USABLE_QUOTE: "no usable quote at the money", STRIKE_FAR: "no strike near the forward",
  WINDOW_EMPTY: "no open interest inside the window", WINDOW_UNSTABLE: "walls change within the quoted spread",
  ANCHOR_UNSTABLE: "walls change with the forward", EVAL_ERROR: "could not be computed",
  MOVE_ABOVE_FULL_DAY: "priced move exceeds a full day",
};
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
  const xw = params.get("xw");
  const windowKind = staging && (xw === "MOVE_TO_STOP" || xw === "UNAVAILABLE") ? xw : null;
  const moveStatus = windowKind === "UNAVAILABLE" ? params.get("xms") : null;
  return { status, dte0, windowKind, moveStatus, active: status != null || dte0 || windowKind != null };
}
export function windowKindOf(row: WallsRow | null | undefined): WindowKind {
  const kind = testOverride().windowKind ?? row?.window_kind;
  return WINDOW_KINDS.find((value) => value === kind) ?? "FULL_DAY_SIGMA";
}
// Only display consumers receive this copy; the source row stays intact.
export function displayWalls<T extends WallsRow>(row: T | null | undefined, override = testOverride()) {
  if (override.windowKind === "UNAVAILABLE" || row?.window_kind === "UNAVAILABLE" && override.windowKind == null) {
    return { ...row, window_kind: "UNAVAILABLE", move_status: override.windowKind === "UNAVAILABLE" ? override.moveStatus : row?.move_status, put_wall: null, call_wall: null, corridor_state: "UNDEFINED" };
  }
  if (override.windowKind === "MOVE_TO_STOP") return { ...row, window_kind: "MOVE_TO_STOP", move_to_stop_points: row?.move_to_stop_points ?? 150 };
  return row;
}
export function moveReason(status: unknown): string {
  return typeof status === "string" && Object.hasOwn(MOVE_REASONS, status) ? MOVE_REASONS[status] : "unavailable";
}
export function shortWord(status: string): string {
  return status === "LATE_EXPIRY" ? "late expiry" : status === "POST_STOP" ? "contract stopped" : status === "STOP_UNKNOWN" ? "stop time unknown" : "status set";
}
export function corridorNote(row: WallsRow | null | undefined, fallback: number | null | undefined): string | undefined {
  const walls = displayWalls(row);
  const kind = windowKindOf(walls);
  if (kind === "UNAVAILABLE") return undefined;
  if (kind === "MOVE_TO_STOP") {
    const points = walls?.move_to_stop_points;
    return `window sized to the move priced to the stop (±${points != null && Number.isFinite(Number(points)) ? Math.round(Number(points)).toLocaleString("en-IN") : "—"} pts)`;
  }
  return corridorDte0(walls, fallback) ? CORRIDOR_DTE0_WORD : undefined;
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
export function corridorDte0(row: WallsRow | null | undefined, fallback: number | null | undefined): boolean {
  if (windowKindOf(row) !== "FULL_DAY_SIGMA") return false;
  if (testOverride().dte0) return true;
  return (row?.dte == null ? fallback : Number(row.dte)) === 0;
}
