# Architecture rules
- Keep expiry-status suppression in the shared display helper and use each figure's own source row; diagnostic data and calculations must remain intact.
- Restrict expiry test overrides to a BASE_URL beginning with /staging/ so production ignores test parameters.
- Resolve corridor window kinds and override wall values in shared display helpers without mutating source rows, so all displays agree while diagnostics stay intact.
