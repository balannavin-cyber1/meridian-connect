// Newest-run rule for the live tape tables — pure: no I/O, no clock.
// Per (trading_day, symbol) the row with the greatest as_of names the newest
// run; rows of any other live_run_id are dropped. tape_live_label is exempt
// (insert-only, first label wins) and is returned untouched.

export type RunRow = { live_run_id?: unknown; as_of?: unknown; trading_day?: unknown; symbol?: unknown };

export const RUN_SCOPED = ["tape_live_cycle", "tape_live_events", "tape_live_wall"];

const asOfMs = (v: unknown): number =>
  typeof v === "string" ? Date.parse(v) : typeof v === "number" ? v : NaN;
const groupOf = (r: RunRow) => `${r.trading_day ?? ""}|${r.symbol ?? ""}`;
const sameId = (a: unknown, b: unknown) => (a ?? null) === (b ?? null);

/** live_run_id of the greatest-as_of row, per (trading_day, symbol). */
export function newestRunIds(rows: RunRow[]): Map<string, unknown> {
  const best = new Map<string, { t: number; id: unknown }>();
  for (const r of rows) {
    const t = asOfMs(r.as_of);
    if (!Number.isFinite(t)) continue;
    const g = groupOf(r);
    const b = best.get(g);
    if (!b || t >= b.t) best.set(g, { t, id: r.live_run_id });
  }
  return new Map([...best].map(([g, b]) => [g, b.id]));
}

/**
 * Keeps only the newest run's rows. `ref` is the row set that names the newest
 * run; it defaults to `rows` themselves. A group with no readable as_of in
 * `ref` is left as it is.
 */
export function newestRun<T extends object>(table: string, rows: T[], ref: object[] = rows): T[] {
  if (!RUN_SCOPED.includes(table)) return rows;
  const ids = newestRunIds(ref as RunRow[]);
  return rows.filter((row) => {
    const r = row as RunRow;
    const g = groupOf(r);
    return !ids.has(g) || sameId(r.live_run_id, ids.get(g));
  });
}
