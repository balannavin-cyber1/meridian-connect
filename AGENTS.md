# Architecture rules
- Keep expiry-status suppression in the shared display helper and use each figure's own source row; diagnostic data and calculations must remain intact.
- Restrict expiry test overrides to a BASE_URL beginning with /staging/ so production ignores test parameters.
- Resolve corridor window kinds and override wall values in shared display helpers without mutating source rows, so all displays agree while diagnostics stay intact.
- Apply the newest-run rule through `src/lib/newestRun.ts` on every read of the live tape cycle, event and wall tables (labels are exempt), so stale runs never reach a display.
- On `/tape`, load the day's full cycle and event rows only inside Details when it is opened; the operator view reads only walls, labels and the current mark's cycle rows, to keep it fast.
- Check `isHeld` from `src/lib/reservedDays.ts` before every `/tape` request and inside each tape fetch helper, so a reserved index-day is never requested or drawn (fail-closed).
