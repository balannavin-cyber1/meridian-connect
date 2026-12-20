// /tape operator view — blocks B (side by side) and C (tape at the walls).
// Read-only. Loads only the small wall and label tables plus the cycle rows of
// the current mark; the day's full rows load only inside Details.
import { useQuery } from "@tanstack/react-query";
import { tapeClient } from "@/lib/tapeClient";
import { tapeGet, TapeError } from "@/lib/tapeFetch";
import { newestRun } from "@/lib/newestRun";
import { wallAt, floor5, ms, type WallRow, type WallSide, type Label } from "@/lib/tapeLabels";
import { classDisplay, num, ddMon, balanceDisplay, spotSinceOpen } from "@/lib/futoiStates";
import { isHeld } from "@/lib/reservedDays";
import { Chip, Card, TONE, HATCH, hhmm, grid, n } from "@/pages/TapeFlowBook";
import type { Futures } from "@/pages/TapeFutures";

export type MSymbol = "NIFTY" | "SENSEX";
export const SYMBOLS: MSymbol[] = ["NIFTY", "SENSEX"];
const SIDES: WallSide[] = ["CALL", "PUT"];

type Row = Record<string, unknown>;
type Stored = { label: string; reason: string };
type SideNow = { K: number | null; prevK: number | null; hadPrev: boolean; row: Row | null; build: number | null };

export type IndexData = {
  symbol: MSymbol;
  day: string;
  /** Reserved index-day: nothing was requested and every block shows the named gap. */
  held: boolean;
  /** "live" when tape_live_wall has rows for the day, else the final-table replay path. */
  source: "live" | "final";
  T: number | null; // current mark on the 5-minute grid
  newestTs: number | null; // newest wall mark, as written
  labels: Record<WallSide, Map<number, Stored>>;
  labelErr: string | null;
  sides: Record<WallSide, SideNow>;
  rows: number;
};

const MIN = 60_000;
const mono: React.CSSProperties = { fontVariantNumeric: "tabular-nums" };
const KNOWN: Label[] = ["HIT", "ABSORBED", "THINNING", "QUIET", "NO_READ"];
const WALL_COLS = "ts_ist,call_wall,put_wall";
const CYCLE_COLS = "ts_ist,expiry,strike,leg,buy_5,sell_5,balance_5,resting_imb,classified_share_5,oi_last,oi_delta_5";
const RUN_COLS = ",as_of,live_run_id";

/** One day-and-symbol GET; if the named columns are refused, reads the whole row instead. */
async function getDay(table: string, cols: string, symbol: MSymbol, day: string, more: (q: any) => any): Promise<Row[]> {
  if (isHeld(symbol, day)) throw new TapeError(HELD_TEXT, null, false); // fail-closed: never request a reserved index-day
  const q = (c: string) => more(tapeClient.from(table).select(c).eq("symbol", symbol).eq("trading_day", day));
  try {
    return await tapeGet<Row>(q(cols));
  } catch (e) {
    if ((e as TapeError).denied || cols === "*") throw e;
    return tapeGet<Row>(q("*"));
  }
}

const byTs = (q: any) => q.order("ts_ist", { ascending: true }).range(0, 1999);

const noSide = (): SideNow => ({ K: null, prevK: null, hadPrev: false, row: null, build: null });

async function loadIndex(symbol: MSymbol, day: string): Promise<IndexData> {
  if (isHeld(symbol, day)) {
    return {
      symbol, day, held: true, source: "final", T: null, newestTs: null,
      labels: { CALL: new Map(), PUT: new Map() }, labelErr: null,
      sides: { CALL: noSide(), PUT: noSide() }, rows: 0,
    };
  }
  const [liveWalls, lab] = await Promise.all([
    getDay("tape_live_wall", WALL_COLS + RUN_COLS, symbol, day, byTs),
    getDay("tape_live_label", "*", symbol, day, byTs).then(
      (rows) => ({ rows, err: null as string | null }),
      (e: TapeError) => { if (e.denied) throw e; return { rows: [] as Row[], err: e.message }; },
    ),
  ]);
  const source = liveWalls.length ? "live" : "final";
  const wallRows = source === "live"
    ? newestRun("tape_live_wall", liveWalls)
    : await getDay("tape_chain_runs", WALL_COLS, symbol, day, byTs);
  const walls = wallRows.filter((r) => typeof r.ts_ist === "string") as unknown as WallRow[];
  let rows = liveWalls.length + lab.rows.length + (source === "final" ? wallRows.length : 0);

  // stored labels, as seen: insert-only, so the first label for a mark wins
  const labels: Record<WallSide, Map<number, Stored>> = { CALL: new Map(), PUT: new Map() };
  for (const r of lab.rows) {
    const w = String(r.wall ?? "").toUpperCase();
    const side: WallSide | null = w.startsWith("CALL") || w === "CE" ? "CALL" : w.startsWith("PUT") || w === "PE" ? "PUT" : null;
    if (!side || typeof r.ts_ist !== "string" || r.label == null) continue;
    const t = floor5(ms(r.ts_ist));
    if (!labels[side].has(t)) labels[side].set(t, { label: String(r.label), reason: typeof r.reason === "string" ? r.reason : "" });
  }

  const newestTs = walls.reduce<number | null>((m, r) => { const t = ms(r.ts_ist); return m == null || t > m ? t : m; }, null);
  const T = newestTs == null ? null : floor5(newestTs);
  const sides = {} as Record<WallSide, SideNow>;
  for (const s of SIDES) {
    const cur = T == null ? null : wallAt(walls, s, T);
    const prev = T == null ? null : wallAt(walls, s, T - 5 * MIN);
    sides[s] = { K: cur?.strike ?? null, prevK: prev?.strike ?? null, hadPrev: prev != null, row: null, build: null };
  }

  const strikes = [...new Set(SIDES.map((s) => sides[s].K).filter((k): k is number => k != null))];
  if (T != null && strikes.length) {
    // the current mark plus the two before it: the cards' 15-minute OI build needs all three
    const marks = [T, T - 5 * MIN, T - 10 * MIN];
    const tsList = [...new Set(marks.flatMap((t) => {
      const raw = walls.filter((r) => ms(r.ts_ist) === t).map((r) => r.ts_ist);
      return raw.length ? raw : [new Date(t).toISOString()];
    }))];
    const live = source === "live";
    const fetched = await getDay(live ? "tape_live_cycle" : "tape_strike_cycle", CYCLE_COLS + (live ? RUN_COLS : ""), symbol, day,
      (q) => q.in("ts_ist", tsList).in("strike", strikes).range(0, 999));
    rows += fetched.length;
    let cycles = fetched;
    if (live) {
      // newest run as named by the wall table; if this slice carries none of it, by the slice itself
      cycles = newestRun("tape_live_cycle", fetched, liveWalls);
      if (!cycles.length) cycles = newestRun("tape_live_cycle", fetched);
    }
    const front = [...new Set(cycles.map((r) => String(r.expiry ?? "")))].filter(Boolean).sort()[0] ?? null;
    if (front) cycles = cycles.filter((r) => String(r.expiry) === front);
    for (const s of SIDES) {
      const leg = s === "CALL" ? "CE" : "PE";
      const at = cycles.filter((r) => num(r.strike) === sides[s].K && r.leg === leg && typeof r.ts_ist === "string");
      sides[s].row = at.find((r) => ms(String(r.ts_ist)) === T) ?? null;
      const win = at.filter((r) => { const t = ms(String(r.ts_ist)); return t > T - 15 * MIN && t <= T; });
      sides[s].build = win.length ? win.reduce((sum, r) => sum + (num(r.oi_delta_5) ?? 0), 0) : null;
    }
  }
  return { symbol, day, held: false, source, T, newestTs, labels, labelErr: lab.err, sides, rows };
}

export const HELD_TEXT = "held for the expiry study";

/** The named gap for a reserved index-day: neutral, hatched, the date and nothing else. */
export function HeldGap({ day, compact }: { day: string; compact?: boolean }) {
  return (
    <div className={`rounded-md ${compact ? "px-2 py-1" : "px-3 py-4"} text-[12px]`}
      style={{ background: HATCH, border: "1px solid var(--line-2)" }}>
      <span className="rounded px-1.5 py-0.5" style={{ background: "var(--s1)", color: "var(--ink-2)" }}>
        {HELD_TEXT} <span style={{ ...mono, color: "var(--ink-3)" }}>· {ddMon(day)}</span>
      </span>
    </div>
  );
}

/** Both indices in parallel. Polls every 30 s only when the selected day is today. */
export function useTapeTop(day: string, isToday: boolean) {
  return useQuery<IndexData[], TapeError>({
    queryKey: ["tape-top", day],
    queryFn: () => Promise.all(SYMBOLS.map((s) => loadIndex(s, day))),
    refetchInterval: isToday ? 30_000 : false,
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: isToday ? 0 : Infinity,
  });
}

/** Consecutive 5-minute marks, ending at T, that carry the same stored label. */
function heldCycles(m: Map<number, Stored>, T: number): number {
  const cur = m.get(T);
  if (!cur) return 0;
  let c = 0;
  for (let t = T; m.get(t)?.label === cur.label; t -= 5 * MIN) c++;
  return c;
}

function LabelNow({ d, side }: { d: IndexData; side: WallSide }) {
  const st = d.T == null ? undefined : d.labels[side].get(d.T);
  if (!st) {
    return <span className="rounded px-2 py-0.5 text-[11px]" style={{ border: "1px dashed var(--line-2)", color: "var(--ink-3)" }}>no label on record</span>;
  }
  const held = heldCycles(d.labels[side], d.T!);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5" title={st.reason || undefined}>
      {KNOWN.includes(st.label as Label)
        ? <Chip label={st.label as Label} />
        : <span className="rounded px-2 py-0.5 text-[11px] font-bold" style={{ border: "1px solid var(--line-2)", color: "var(--ink-1)" }}>{st.label}</span>}
      <span className="text-[11px]" style={{ ...mono, color: "var(--ink-2)" }}>· {held} {held === 1 ? "cycle" : "cycles"}</span>
    </span>
  );
}

export function Freshness({ d, isToday, now }: { d: IndexData; isToday: boolean; now: number }) {
  const live = isToday && d.newestTs != null && now - d.newestTs <= 7 * MIN;
  if (d.held) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px]">
        <span className="font-semibold tracking-[0.08em]" style={{ color: "var(--ink-2)" }}>{d.symbol}</span>
        <span className="rounded px-2 py-0.5" style={{ background: HATCH, border: "1px solid var(--line-2)", color: "var(--ink-2)" }}>{HELD_TEXT}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px]">
      <span className="font-semibold tracking-[0.08em]" style={{ color: "var(--ink-2)" }}>{d.symbol}</span>
      {live
        ? <span className="rounded px-2 py-0.5 font-bold tracking-[0.08em]" style={{ background: "var(--ink-1)", color: "var(--bg)" }}>LIVE</span>
        : <span className="rounded px-2 py-0.5" style={{ ...mono, border: "1px solid var(--line-2)", color: "var(--ink-2)" }}>
            {d.newestTs != null ? `No new cycle since ${hhmm(d.newestTs)}` : "No cycle on record"}
          </span>}
    </span>
  );
}

function futuresCell(f: Futures | undefined): string {
  if (!f) return "loading";
  if (f.mode === "held") return HELD_TEXT;
  if (f.mode === "pending") return "futures not readable yet (access pending)";
  if (f.mode === "error") return "futures request failed";
  if (f.mode === "day") return f.row ? "official end-of-day figures only" : "no official figure";
  const r = f.now;
  return classDisplay(r.class_30, r.class_state, r.held_reason, r.direction_held);
}

function spotCell(f: Futures | undefined): string {
  if (!f || f.mode !== "minute") return "no spot";
  return spotSinceOpen(f.spotRows);
}

/** Block B — one row per index, for the current mark. */
export function SideBySide({ data, futures }: { data: IndexData[]; futures: Futures[] | undefined }) {
  const th = "px-3 py-1.5 text-left text-[10px] font-semibold uppercase tracking-[0.08em]";
  const td = "px-3 py-2 align-middle";
  return (
    <div className="overflow-x-auto rounded-md" style={{ background: "var(--s1)", border: "1px solid var(--line)" }}>
      <table className="w-full text-[12px]" style={{ borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ color: "var(--ink-3)", borderBottom: "1px solid var(--line)" }}>
            {["index", "mark (IST)", "call wall", "put wall", "futures · 30 min", "spot since open"].map((h) => <th key={h} className={th}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {data.map((d, i) => {
            const f = futures?.find((x) => x.symbol === d.symbol);
            if (d.held) {
              return (
                <tr key={d.symbol} style={{ borderTop: i ? "1px solid var(--line)" : undefined }}>
                  <td className={`${td} text-[13px] font-bold tracking-[0.08em]`} style={{ color: "var(--ink-1)" }}>{d.symbol}</td>
                  <td className={td} colSpan={5}><HeldGap day={d.day} compact /></td>
                </tr>
              );
            }
            return (
              <tr key={d.symbol} style={{ borderTop: i ? "1px solid var(--line)" : undefined }}>
                <td className={`${td} text-[13px] font-bold tracking-[0.08em]`} style={{ color: "var(--ink-1)" }}>{d.symbol}</td>
                <td className={`${td} text-[15px] font-semibold`} style={{ ...mono, color: "var(--ink-1)" }}>{d.T == null ? "no cycle" : hhmm(d.T)}</td>
                <td className={td}><LabelNow d={d} side="CALL" /></td>
                <td className={td}><LabelNow d={d} side="PUT" /></td>
                <td className={td} style={{ color: "var(--ink-1)" }}>{futuresCell(f)}</td>
                <td className={td} style={{ ...mono, color: "var(--ink-1)" }}>{spotCell(f)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="px-3 py-1.5 text-[11px]" style={{ color: "var(--ink-3)", borderTop: "1px solid var(--line)" }}>
        Futures: Positioning, not a forecast.
      </div>
    </div>
  );
}

function WallNow({ d, side }: { d: IndexData; side: WallSide }) {
  const s = d.sides[side];
  if (d.T == null) return <Card title={`${side} wall`}><div className="text-[12px]" style={{ color: "var(--ink-3)" }}>no cycle on record</div></Card>;
  const row = s.row;
  const label = d.labels[side].get(d.T);
  const share = num(row?.classified_share_5);
  const moved = !s.hadPrev ? "first mark" : s.prevK != null && s.K != null && s.prevK !== s.K ? `moved from ${n(s.prevK)}` : "unchanged";
  const val = (k: string, v: string) => (
    <div className="flex justify-between gap-2 text-[12px]"><span style={{ color: "var(--ink-3)" }}>{k}</span><span style={{ ...mono, color: "var(--ink-1)" }}>{v}</span></div>
  );
  return (
    <Card title={`${side} wall`}>
      <LabelNow d={d} side={side} />
      {label?.label === "NO_READ" && label.reason && <div className="mt-1 text-[11px]" style={{ color: "var(--ink-3)" }}>{label.reason}</div>}
      <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
        <span className="text-[15px] font-semibold" style={{ ...mono, color: "var(--ink-1)" }}>{s.K == null ? "no wall" : n(s.K)}</span>
        <span className="text-[11px]" style={{ color: "var(--ink-2)" }}>{side === "CALL" ? "CE" : "PE"} · {moved}</span>
      </div>
      {!row ? <div className="mt-2 text-[12px]" style={{ color: "var(--ink-3)" }}>no tape row for this strike at this mark</div> : <div className="mt-2 grid gap-0.5">
        {val("aggressive buy (5 min)", n(row.buy_5, 0, " units (feed quantity)"))}
        {val("aggressive sell (5 min)", n(row.sell_5, 0, " units (feed quantity)"))}
        {val("balance (5 min)", balanceDisplay(row.balance_5))}
        <div className="text-[11px]" style={{ color: "var(--ink-3)" }}>ratio, -1 to +1</div>
        {val("open interest", n(row.oi_last, 0, " units (feed quantity)"))}
        {val("OI build (15 min)", s.build == null ? "no value" : n(s.build, 0, " units (feed quantity)"))}
        {val("resting imbalance", n(row?.resting_imb, 2))}
        {val("classified share (5 min)", share == null ? "no value" : n(share * 100, 1, " %"))}
      </div>}
    </Card>
  );
}

function DayStrip({ d, side, cells }: { d: IndexData; side: WallSide; cells: number[] }) {
  return (
    <div className="mb-1.5">
      <div className="mb-0.5 text-[10px] uppercase tracking-[0.08em]" style={{ color: "var(--ink-3)" }}>{side}</div>
      <div className="flex h-5 gap-px">
        {cells.map((t) => {
          const st = d.labels[side].get(t);
          const known = st && KNOWN.includes(st.label as Label);
          const bg = !st ? "transparent" : st.label === "NO_READ" || !known ? HATCH : TONE[st.label as Exclude<Label, "NO_READ">];
          return (
            <div key={t} className="flex-1" style={{ background: bg }}
              title={`${hhmm(t)} IST · ${st ? `${st.label}${st.reason ? ` · ${st.reason}` : ""}` : "no label on record"}`} />
          );
        })}
      </div>
    </div>
  );
}

/** Block C — NIFTY and SENSEX columns, each with CALL and PUT wall cards and the day's label strips. */
export function TapeAtWalls({ data, day }: { data: IndexData[]; day: string }) {
  const cells = grid(day);
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {data.map((d) => (
        <div key={d.symbol}>
          <div className="mb-1.5 flex flex-wrap items-baseline gap-2">
            <span className="text-[13px] font-bold tracking-[0.08em]" style={{ color: "var(--ink-1)" }}>{d.symbol}</span>
            <span className="text-[11px]" style={{ ...mono, color: "var(--ink-3)" }}>
              {d.held ? "" : d.T == null ? "no cycle on record" : `mark ${hhmm(d.T)} IST`}{d.source === "final" && d.T != null ? " · final-table replay" : ""}
            </span>
          </div>
          {d.held ? <HeldGap day={d.day} /> : <>
          <div className="grid gap-2 sm:grid-cols-2">
            {SIDES.map((s) => <WallNow key={s} d={d} side={s} />)}
          </div>
          <div className="mt-2 rounded-md p-2" style={{ background: "var(--s1)", border: "1px solid var(--line)" }}>
            <div className="mb-1 text-[10px]" style={{ ...mono, color: "var(--ink-3)" }}>labels as recorded · 09:20 – 15:30 IST · 5 min</div>
            {SIDES.map((s) => <DayStrip key={s} d={d} side={s} cells={cells} />)}
            {d.labelErr && <div className="text-[11px]" style={{ color: "var(--ink-3)" }}>labels unavailable · {d.labelErr}</div>}
          </div>
          </>}
        </div>
      ))}
    </div>
  );
}

export function LabelLegend() {
  return (
    <div className="mt-2 flex flex-wrap gap-3 text-[10px]" style={{ color: "var(--ink-3)" }}>
      {KNOWN.map((l) => (
        <span key={l} className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-3" style={{ background: l === "NO_READ" ? HATCH : TONE[l as Exclude<Label, "NO_READ">] }} />
          {l === "NO_READ" ? "NO_READ (hatched)" : l}
        </span>
      ))}
      <span>blank = no label on record</span>
    </div>
  );
}
