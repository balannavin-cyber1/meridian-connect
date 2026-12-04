import { statusOf, statusWord, testOverride, corridorDte0 } from "./expiryStatus";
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
    if (testOverride(base, "?xs=POST_STOP&xdte0=1").active) throw new Error("Override escaped staging");
  }
  for (const status of ["LATE_EXPIRY", "POST_STOP", "STOP_UNKNOWN"]) {
    if (testOverride("/staging/", `?xs=${status}`).status !== status) throw new Error("Staging status override failed");
  }
  if (!testOverride("/staging/", "?xdte0=1").dte0 || testOverride("/staging/", "?xs=SOMETHING_NEW").active) throw new Error("Staging DTE override failed");
  if (!testOverride().active && (!corridorDte0({ dte: 0 }, 3) || !corridorDte0({}, 0) || corridorDte0({ dte: 2 }, 0))) throw new Error("Corridor DTE precedence failed");
  console.log(`expiryStatus ${passed} of ${vectors.length}`);
}
