// /tape operator view — block D (futures). Read-only, through the tape client.
import { useQuery } from "@tanstack/react-query";
import { tapeClient } from "@/lib/tapeClient";
import { tapeGet, TapeError } from "@/lib/tapeFetch";
import {
  DASH, num, plain, signed, pctOf, classDisplay, prevOfficialText, basisDisplay,
  rollText, srcText, nowLabel, closedContractText,
} from "@/lib/futoiStates";
import { Card, hhmm } from "@/pages/TapeFlowBook";
import { SYMBOLS, type MSymbol } from "@/pages/TapeOperator";

type Row = Record<string, unknown>;
export type Futures =
  | { symbol: MSymbol; mode: "minute"; now: Row; openSpot: number | null }
  | { symbol: MSymbol; mode: "day"; row: Row | null }
  | { symbol: MSymbol; mode: "pending" }
  | { symbol: MSymbol; mode: "error"; msg: string };

const mono: React.CSSProperties = { fontVariantNumeric: "tabular-nums" };
const NOTICE = "Positioning, not a forecast.";
const PENDING_CODES = ["42501", "42P01", "PGRST205", "PGRST301", "PGRST302"];

async function loadFutures(symbol: MSymbol, day: string): Promise<Futures> {
  try {
    const latest = await tapeGet<Row>(
      tapeClient.from("v_futoi_board_minute").select("*").eq("symbol", symbol).order("ts", { ascending: false }).range(0, 0),
    );
    const now = latest[0];
    if (now && String(now.trading_day ?? "").slice(0, 10) === day) {
      const first = await tapeGet<Row>(
        tapeClient.from("v_futoi_board_minute").select("ts,spot").eq("symbol", symbol)
          .not("spot", "is", null).order("ts", { ascending: true }).range(0, 0),
      );
      return { symbol, mode: "minute", now, openSpot: num(first[0]?.spot) };
    }
    const dayRows = await tapeGet<Row>(
      tapeClient.from("v_futoi_board_day").select("*").eq("symbol", symbol).eq("trade_date", day).range(0, 0),
    );
    return { symbol, mode: "day", row: dayRows[0] ?? null };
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

function Minute({ r }: { r: Row }) {
  const gap = r.src === "gap";
  const held = r.direction_held === true;
  const oi = (v: unknown) => (gap ? "gap" : plain(v, 0, " contracts"));
  const dOi = (v: unknown) => (gap ? "gap" : signed(v, 0, " contracts"));
  const tone = (v: unknown) => (gap ? "var(--ink-3)" : oiTone(v));
  const prev = prevOfficialText(r.prev_official_state, r.held_reason, r.direction_held);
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
          : <Line k="ΔF since previous official close" v={prev} sub={held ? undefined : prevDate} />}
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

const unitFor = (k: string) =>
  /pct/.test(k) ? " %" : /^d_p|spot|basis|close|settle|price/.test(k) ? " pts" : /contracts|^f\d?(_|$)|^d_f|oi/.test(k) ? " contracts" : "";

function Day({ row }: { row: Row | null }) {
  if (!row) return <div className="text-[12px]" style={{ color: "var(--ink-2)" }}>no official figure</div>;
  const keys = Object.keys(row).filter((k) => k !== "symbol" && k !== "trade_date");
  return (
    <>
      <div className="text-[11px]" style={{ color: "var(--ink-2)" }}>official end-of-day figures; the minute view is available for the latest session only</div>
      <div className="mt-2 grid gap-0.5">
        {keys.map((k) => {
          const v = row[k];
          const text = v == null ? DASH : typeof v === "number"
            ? (/^d_/.test(k) ? signed : plain)(v, Number.isInteger(v) ? 0 : 2, unitFor(k))
            : String(v);
          return <Line key={k} k={k} v={text} color={/^d_f/.test(k) ? oiTone(v) : undefined} />;
        })}
      </div>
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
              : f.mode === "day" ? <Day row={f.row} />
              : <Minute r={f.now} />}
          </Card>
        );
      })}
    </div>
  );
}
