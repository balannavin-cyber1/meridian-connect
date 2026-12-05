import { statusOf, statusWord, testOverride, corridorDte0, windowKindOf, moveReason, shortWord, displayWalls } from "./expiryStatus";
const vectors: [unknown, string | null, string][] = [
  [null, null, "shown"], ["", null, "shown"],
  ["LATE_EXPIRY", "LATE_EXPIRY", "late expiry: not shown"],
  ["POST_STOP", "POST_STOP", "contract stopped: not shown"],
  ["STOP_UNKNOWN", "STOP_UNKNOWN", "stop time unknown: not shown"],
  ["SOMETHING_NEW", "SOMETHING_NEW", "not shown"],
];
// Run the row vectors independently of an active browser override.
{
  let passed = 0;
  for (const [value, expected, word] of vectors) {
    const status = statusOf({ expiry_status: value });
    if (status !== expected || (status == null ? "shown" : statusWord(status)) !== word) throw new Error(`expiryStatus failed: ${value}`);
    passed++;
  }
  for (const base of ["/", "/production/", "/staging"]) {
    if (testOverride(base, "?xs=POST_STOP&xdte0=1&xw=UNAVAILABLE&xms=POST_STOP").active) throw new Error("Override escaped staging");
    passed++;
  }
  for (const status of ["LATE_EXPIRY", "POST_STOP", "STOP_UNKNOWN"]) {
    if (testOverride("/staging/", `?xs=${status}`).status !== status) throw new Error("Staging status override failed");
    passed++;
  }
  if (!testOverride("/staging/", "?xdte0=1").dte0 || testOverride("/staging/", "?xs=SOMETHING_NEW").active) throw new Error("Staging DTE override failed");
  passed++;
  if (!testOverride().active && (!corridorDte0({ dte: 0 }, 3) || !corridorDte0({}, 0) || corridorDte0({ dte: 2 }, 0))) throw new Error("Corridor DTE precedence failed");
  if (!testOverride().active) {
    const kinds: [unknown, string][] = [[undefined, "FULL_DAY_SIGMA"], ["FULL_DAY_SIGMA", "FULL_DAY_SIGMA"], ["MOVE_TO_STOP", "MOVE_TO_STOP"], ["UNAVAILABLE", "UNAVAILABLE"], ["UNKNOWN", "FULL_DAY_SIGMA"]];
    for (const [value, expected] of kinds) {
      if (windowKindOf({ window_kind: value }) !== expected) throw new Error(`Window kind failed: ${value}`);
      passed++;
    }
    for (const kind of ["MOVE_TO_STOP", "UNAVAILABLE"]) {
      if (corridorDte0({ window_kind: kind, dte: 0 }, 0)) throw new Error("Full-day label escaped full-day window");
      passed++;
    }
  }
  const reasons: [unknown, string][] = [
    ["LATE_EXPIRY", "within 30 minutes of the stop"],
    ["POST_STOP", "contract stopped"], ["NO_FORWARD", "no forward from the quotes"],
    ["NO_USABLE_QUOTE", "no usable quote at the money"], ["STRIKE_FAR", "no strike near the forward"],
    ["WINDOW_EMPTY", "no open interest inside the window"], ["WINDOW_UNSTABLE", "walls change within the quoted spread"],
    ["ANCHOR_UNSTABLE", "walls change with the forward"], ["EVAL_ERROR", "could not be computed"],
    ["MOVE_ABOVE_FULL_DAY", "priced move exceeds a full day"], ["OK", "unavailable"], ["UNKNOWN", "unavailable"], [null, "unavailable"],
  ];
  for (const [value, expected] of reasons) {
    if (moveReason(value) !== expected) throw new Error(`Move reason failed: ${value}`);
    passed++;
  }
  for (const [value, expected] of [["LATE_EXPIRY", "late expiry"], ["POST_STOP", "contract stopped"], ["STOP_UNKNOWN", "stop time unknown"], ["UNKNOWN", "status set"]]) {
    if (shortWord(value) !== expected) throw new Error(`Short status failed: ${value}`);
    passed++;
  }
  const row = { window_kind: "FULL_DAY_SIGMA", put_wall: 24000, call_wall: 25000, corridor_state: "INSIDE", move_to_stop_points: null, move_status: null };
  const late = displayWalls(row, testOverride("/staging/", "?xw=UNAVAILABLE&xms=LATE_EXPIRY"));
  if (late?.move_status !== "LATE_EXPIRY" || late?.put_wall !== null || late?.call_wall !== null) throw new Error("Staging late-expiry override failed");
  passed++;
  for (const base of ["/", "/production/", "/staging"]) {
    const override = testOverride(base, "?xw=UNAVAILABLE&xms=LATE_EXPIRY");
    if (override.active || override.moveStatus !== null || displayWalls(row, override) !== row) throw new Error("Late-expiry override escaped staging");
    passed++;
  }
  const unavailable = displayWalls(row, testOverride("/staging/", "?xw=UNAVAILABLE&xms=POST_STOP"));
  if (unavailable?.put_wall !== null || unavailable?.call_wall !== null || unavailable?.corridor_state !== "UNDEFINED" || unavailable?.move_status !== "POST_STOP" || row.put_wall !== 24000) throw new Error("Unavailable display override failed or mutated source");
  passed++;
  const move = displayWalls(row, testOverride("/staging/", "?xw=MOVE_TO_STOP"));
  if (move?.window_kind !== "MOVE_TO_STOP" || move?.move_to_stop_points !== 150 || move?.put_wall !== 24000) throw new Error("Move override failed");
  passed++;
  const measured = displayWalls({ ...row, move_to_stop_points: 123.6 }, testOverride("/staging/", "?xw=MOVE_TO_STOP"));
  if (measured?.move_to_stop_points !== 123.6) throw new Error("Move override replaced measured points");
  passed++;
  const production = displayWalls(row, testOverride("/", "?xw=UNAVAILABLE&xms=POST_STOP"));
  if (production !== row) throw new Error("Production window override was applied");
  passed++;
  console.log(`expiryStatus ${passed} of ${passed}`);
}
