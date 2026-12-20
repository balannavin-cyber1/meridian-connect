import futoi from "./futoiStates.vectors.json";
import runs from "./newestRun.vectors.json";
import { FUTOI_FNS } from "./futoiStates";
import { newestRun, type RunRow } from "./newestRun";
import reserved from "./reservedDays.vectors.json";
import { isHeld } from "./reservedDays";

/** Runs the futures-state vectors and logs `FUTOI STATES <passed> of <total>`. */
export function runFutoiVectors(): number[] {
  const failed: number[] = [];
  for (const v of futoi.vectors) {
    const fn = FUTOI_FNS[v.fn];
    const got = fn ? fn(...(v.args as unknown[])) : undefined;
    if (JSON.stringify(got) !== JSON.stringify(v.expected)) failed.push(v.id);
  }
  console.info(`FUTOI STATES ${futoi.vectors.length - failed.length} of ${futoi.vectors.length}`);
  return failed;
}

/** Runs the newest-run vectors and logs `NEWEST RUN <passed> of <total>`. */
export function runNewestRunVectors(): number[] {
  const failed: number[] = [];
  for (const v of runs.vectors) {
    const kept = newestRun(v.table, v.rows as (RunRow & { k: string })[]).map((r) => r.k);
    if (JSON.stringify(kept) !== JSON.stringify(v.expectedKeep)) failed.push(v.id);
  }
  console.info(`NEWEST RUN ${runs.vectors.length - failed.length} of ${runs.vectors.length}`);
  return failed;
}

/** Runs the reserved index-day vectors and logs `RESERVED DAYS <passed> of <total>`. */
export function runReservedDayVectors(): number[] {
  const failed: number[] = [];
  for (const v of reserved.vectors) {
    if (isHeld(v.symbol as "NIFTY" | "SENSEX", v.day) !== v.expected) failed.push(v.id);
  }
  console.info(`RESERVED DAYS ${reserved.vectors.length - failed.length} of ${reserved.vectors.length}`);
  return failed;
}
