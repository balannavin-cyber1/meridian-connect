// Shared GET helper for the operator tape proxy. Read-only.

export class TapeError extends Error {
  status: number | null;
  code: string;
  denied: boolean;
  constructor(message: string, status: number | null, denied: boolean, code = "") {
    super(message);
    this.status = status;
    this.denied = denied;
    this.code = code;
  }
}

type Res = { data: unknown; error: { message?: string; code?: string } | null; status?: number; statusText?: string };

export function checkResponse(res: Res) {
  const status = res.status ?? null;
  if (status === 401 || status === 403) {
    throw new TapeError("Operator only", status, true, res.error?.code ?? "");
  }
  if (res.error) {
    const code = res.error.code ?? "";
    const msg = res.error.message ?? "request failed";
    if (code === "401" || code === "403") throw new TapeError("Operator only", Number(code), true, code);
    // HTML body (proxy absent / SPA fallback) surfaces as a JSON parse failure.
    if (/SyntaxError|not valid JSON|Unexpected token/i.test(msg)) throw new TapeError("Operator only", status, true, code);
    throw new TapeError(msg, status, false, code);
  }
  if (typeof res.data === "string") {
    // HTML or unexpected body — treat as the proxy refusing us.
    throw new TapeError("Operator only", status, true);
  }
}

// A non-JSON (HTML) body makes the client throw a SyntaxError before we see a
// response — that means the proxy isn't serving us, so treat it as denied.
export function asTapeError(e: unknown): TapeError {
  if (e instanceof TapeError) return e;
  const msg = e instanceof Error ? e.message : String(e);
  if (e instanceof SyntaxError || /SyntaxError|not valid JSON|Unexpected token/i.test(msg)) {
    return new TapeError("Operator only", null, true);
  }
  return new TapeError(msg || "request failed", null, false);
}

/** Awaits one GET and returns its rows, or throws a TapeError. */
export async function tapeGet<T>(q: PromiseLike<Res>): Promise<T[]> {
  try {
    const res = await q;
    checkResponse(res);
    return (res.data ?? []) as T[];
  } catch (e) {
    throw asTapeError(e);
  }
}
