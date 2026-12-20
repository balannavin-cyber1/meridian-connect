// /tape operator view — block D (futures). Read-only, through the tape client.
import { useQuery } from "@tanstack/react-query";
import { tapeClient } from "@/lib/tapeClient";
import { tapeGet, TapeError } from "@/lib/tapeFetch";
import {
  DASH, num, plain, signed, pctOf, classDisplay, prevOfficialText, basisDisplay,
  rollText, srcText, nowLabel, closedContractText, dayDeltaDisplay, dayClassDisplay, ddMon,
  heldComparisonText,
} from "@/lib/futoiStates";
import { isHeld } from "@/lib/reservedDays";
import { Card, hhmm } from "@/pages/TapeFlowBook";
import { SYMBOLS, HeldGap, type MSymbol } from "@/pages/TapeOperator";

type Row = Record<string, unknown>;
export type Futures =
  | { symbol: MSymbol; mode: "minute"; now: Row; spotRows: Row[] }
  | { symbol: MSymbol; mode: "day"; row: Row | null }
  | { symbol: MSymbol; mode: "held"; day: string }
  | { symbol: MSymbol; mode: "pending" }
  | { symbol: MSymbol; mode: "error"; msg: string };

const mono: React.CSSProperties = { fontVariantNumeric: "tabular-nums" };
const NOTICE = "Positioning, not a forecast.";
const PENDING_CODES = ["42501", "42P01", "PGRST205", "PGRST301", "PGRST302"];

const DAY_COLS =
  "symbol,trade_date,f_contracts,f1_contracts,near_expiry,near_close,near_prev_close,prev_date,day_state,d_f,d_f_pct,d_p,day_class,in_roll_week,roll_share,n_contracts";
const dayOf = (v: unknown) => String(v ?? "").slice(0, 10);

async function loadFutures(symbol: MSymbol, day: string): Promise<Futures> {
  // fail-closed: a reserved index-day is never requested
  if (isHeld(symbol, day)) return { symbol, mode: "held", day };
  try {
    // the minute view's day first, and nothing else until it is known not to be held
    const head = await tapeGet<Row>(
      tapeClient.from("v_futoi_board_minute").select("trading_day").eq("symbol", symbol).order("ts", { ascending: false }).range(0, 0),
    );
    const td = head[0]?.trading_day;
    if (td != null && dayOf(td) === day) {
      const [latest, first, lastSpot] = await Promise.all([
        tapeGet<Row>(tapeClient.from("v_futoi_board_minute").select("*").eq("symbol", symbol).eq("trading_day", td)
          .order("ts", { ascending: false }).range(0, 0)),
        tapeGet<Row>(tapeClient.from("v_futoi_board_minute").select("ts,spot").eq("symbol", symbol).eq("trading_day", td)
          .not("spot", "is", null).order("ts", { ascending: true }).range(0, 0)),
        tapeGet<Row>(tapeClient.from("v_futoi_board_minute").select("ts,spot").eq("symbol", symbol).eq("trading_day", td)
          .not("spot", "is", null).order("ts", { ascending: false }).range(0, 0)),
      ]);
      const now = latest[0];
      if (now) {
        if (isHeld(symbol, dayOf(now.trading_day))) return { symbol, mode: "held", day: dayOf(now.trading_day) };
        return { symbol, mode: "minute", now, spotRows: [...first, ...lastSpot] };
      }
    }
    const dayRows = await tapeGet<Row>(
      tapeClient.from("v_futoi_board_day").select(DAY_COLS).eq("symbol", symbol).eq("trade_date", day).range(0, 0),
    );
    const row = dayRows[0] ?? null;
    if (row && isHeld(symbol, dayOf(row.trade_date))) return { symbol, mode: "held", day: dayOf(row.trade_date) };
    return { symbol, mode: "day", row };
  } catch (e) {
    const err = e as TapeError;
    if (err.denied || err.status === 404 || PENDING_CODES.includes(err.code)) return { symbol, mode: "pending" };
    return { symbol, mode: "error", msg: err.message };
  }
}

/** Both indices in parallel. Polls every 60 s only today, and stops once access is pending. */
export function useFutures(day: string, isToday: boolean) {
  return useQuery<Futures[]>({
    queryKey: ["tape-futoi", day],
    queryFn: () => Promise.all(SYMBOLS.map((s) => loadFutures(s, day))),
    refetchInterval: (q) => (isToday && !q.state.data?.some((f) => f.mode === "pending") ? 60_000 : false),
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: isToday ? 0 : Infinity,
  });
}

// colour carries sign only: cool = open interest added, warm = open interest removed
const oiTone = (v: unknown) => { const x = num(v); return x == null || x === 0 ? "var(--ink-1)" : x > 0 ? "var(--cool)" : "var(--warm)"; };

function Line({ k, v, color, sub }: { k: string; v: string; color?: string; sub?: string }) {
  return (
    <div className="flex justify-between gap-3 text-[12px]">
      <span style={{ color: "var(--ink-3)" }}>{k}</span>
      <span className="text-right" style={{ ...mono, color: color ?? "var(--ink-1)" }}>
        {v}{sub ? <span style={{ color: "var(--ink-3)" }}> {sub}</span> : null}
      </span>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-2">
      <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]" style={{ color: "var(--ink-3)" }}>{title}</div>
      <div className="grid gap-0.5">{children}</div>
    </div>
  );
}

function Minute({ symbol, r }: { symbol: MSymbol; r: Row }) {
  const gap = r.src === "gap";
  const held = r.direction_held === true;
  const oi = (v: unknown) => (gap ? "gap" : plain(v, 0, " contracts"));
  const dOi = (v: unknown) => (gap ? "gap" : signed(v, 0, " contracts"));
  const tone = (v: unknown) => (gap ? "var(--ink-3)" : oiTone(v));
  const comparisonHeld = heldComparisonText(symbol, r.prev_official_date);
  const prev = comparisonHeld ?? prevOfficialText(r.prev_official_state, r.held_reason, r.direction_held);
  const prevDate = typeof r.prev_official_date === "string" ? `vs ${r.prev_official_date}` : undefined;
  const tags = [nowLabel(r.post_close), srcText(r.src)].filter(Boolean);
  const closed = closedContractText(r.includes_closed_contract);
  const cls = (c: unknown) => classDisplay(c, r.class_state, r.held_reason, r.direction_held);
  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span style={{ ...mono, color: "var(--ink-2)" }}>{typeof r.ts === "string" ? `${hhmm(Date.parse(r.ts))} IST` : "time unavailable"}</span>
        {tags.map((t) => <span key={t} className="rounded px-1.5 py-0.5" style={{ border: "1px solid var(--line-2)", color: "var(--ink-2)" }}>{t}</span>)}
      </div>
      <Group title="Open interest">
        <Line k="F · total positions" v={oi(r.f_contracts)} />
        <Line k="F1 · near month" v={oi(r.f1_contracts)} />
        <Line k="ΔF since the open" v={dOi(r.d_f_open)} color={tone(r.d_f_open)} sub={gap ? undefined : `· ${signed(r.d_f_open_pct, 2, " %")}`} />
        {prev == null
          ? <Line k="ΔF since previous official close" v={dOi(r.d_f_prev_official)} color={tone(r.d_f_prev_official)}
              sub={gap ? prevDate : `· ${signed(pctOf(r.d_f_prev_official, r.f_prev_official), 2, " %")}${prevDate ? ` · ${prevDate}` : ""}`} />
          : <Line k="ΔF since previous official close" v={prev} sub={comparisonHeld || held ? undefined : prevDate} />}
      </Group>
      <Group title="Class">
        <Line k="15 min" v={cls(r.class_15)} />
        <Line k="30 min" v={cls(r.class_30)} />
        <Line k="60 min" v={cls(r.class_60)} />
      </Group>
      <Group title="Price change">
        <Line k="since the open" v={signed(r.d_p_open, 2, " pts")} />
        <Line k="15 min" v={signed(r.d_p_15, 2, " pts")} />
        <Line k="30 min" v={signed(r.d_p_30, 2, " pts")} />
        <Line k="60 min" v={signed(r.d_p_60, 2, " pts")} />
      </Group>
      <Group title="Basis and roll">
        <Line k="basis" v={basisDisplay(r.basis, r.basis_state)} />
        <Line k="roll share" v={rollText(r.in_roll_week, r.roll_share)} />
      </Group>
      {closed && <div className="mt-2 text-[11px]" style={{ color: "var(--ink-2)" }}>{closed}</div>}
    </>
  );
}

const dateText = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 10) : DASH);

function Day({ symbol, row }: { symbol: MSymbol; row: Row | null }) {
  if (!row) return <div className="text-[12px]" style={{ color: "var(--ink-2)" }}>no official figure</div>;
  const ok = row.day_state === "ok";
  // Neither a held session's price nor a comparison derived from it may be shown.
  const comparisonHeld = heldComparisonText(symbol, row.prev_date);
  return (
    <>
      <div className="text-[11px]" style={{ ...mono, color: "var(--ink-2)" }}>official session {ddMon(row.trade_date)}</div>
      <Group title="Open interest">
        <Line k="F · total positions" v={plain(row.f_contracts, 0, " contracts")} />
        <Line k="F1 · near month" v={plain(row.f1_contracts, 0, " contracts")} />
        <Line k="ΔF from the previous session" v={comparisonHeld ?? dayDeltaDisplay(row.day_state, row.d_f)} color={!comparisonHeld && ok ? oiTone(row.d_f) : undefined}
          sub={!comparisonHeld && ok && num(row.d_f) != null ? `· ${signed(row.d_f_pct, 2, " %")}` : undefined} />
        <Line k="previous session" v={dateText(row.prev_date)} />
        <Line k="contracts listed" v={plain(row.n_contracts, 0)} />
      </Group>
      <Group title="Class">
        <Line k="day" v={comparisonHeld ?? dayClassDisplay(row.day_class, row.day_state)} />
      </Group>
      <Group title="Near month">
        <Line k="near contract expiry" v={dateText(row.near_expiry)} />
        <Line k="official close" v={plain(row.near_close, 2, " pts")} />
        <Line k="same contract, previous close" v={comparisonHeld ?? plain(row.near_prev_close, 2, " pts")} />
        <Line k="near price change" v={comparisonHeld ?? signed(row.d_p, 2, " pts")} />
      </Group>
      <Group title="Roll">
        <Line k="roll share" v={rollText(row.in_roll_week, row.roll_share)} />
      </Group>
    </>
  );
}

/** Block D — one futures card per index, each carrying the fixed notice. */
export function FuturesBlocks({ data }: { data: Futures[] | undefined }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {SYMBOLS.map((s) => {
        const f = data?.find((x) => x.symbol === s);
        return (
          <Card key={s} title={`${s} futures`}>
            <div className="mb-1.5 text-[11px] font-semibold" style={{ color: "var(--ink-1)" }}>{NOTICE}</div>
            {!f ? <div className="h-24 rounded" style={{ background: "var(--s2)" }} />
              : f.mode === "pending" ? <div className="text-[12px]" style={{ color: "var(--ink-2)" }}>futures not readable yet (access pending)</div>
              : f.mode === "error" ? <div className="text-[12px]" style={{ color: "var(--ink-2)" }}>futures request failed · {f.msg}</div>
              : f.mode === "held" ? <HeldGap day={f.day} />
              : f.mode === "day" ? <Day symbol={s} row={f.row} />
              : <Minute symbol={s} r={f.now} />}
          </Card>
        );
      })}
    </div>
  );
}
