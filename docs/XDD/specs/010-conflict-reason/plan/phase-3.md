---
title: "Phase 3: Audited failures"
status: completed
version: "1.0"
phase: 3
---

# Phase 3: Audited failures

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Data Storage Changes]` — AuditEntry additions
- `[ref: SDD/Error Handling]` — failure-point table (which points log, which stay unchanged)
- `[ref: SDD/Runtime View/Primary Flow]`

**Key Decisions**:
- ADR-3: `logFailed` mirrors `logAllowed`/`logDenied`; `decision: 'failed'`, `code`, `reason` (CONFLICT only); no status-bar activity; logs the debug line itself; never throws; rename TIMEOUT stays `denied`/`timeout`.

**Dependencies**:
- Phase 1 (toCoreError, reasons). Independent of Phase 2 in code, but run after it (same handler files).

---

## Tasks

Gives the vault owner an audit trail of requests that passed the permission checks and then failed.

- [x] **T3.1 AuditEntry 'failed' and logFailed** `[activity: backend-api]`

  1. Prime: `src/core/audit-logger.ts` L22-47, L235-240; `src/mcp/tool-logging.ts` (logAllowed L48-100, logDenied L102-139, emitActivity) `[ref: SDD/Data Storage Changes]`
  2. Test (`test/mcp/tool-logging.test.ts` or existing audit tests): failed entry for a plain path request has `decision:'failed'`, `code`, `path`, `operation`, `dataType`, no content fields; CONFLICT adds `reason`; non-CONFLICT has no `reason` key; rename entry uses `path`=source, `query`=target; auditLogger missing or throwing → no throw; onActivity is NOT called; allowed/denied entries unchanged (no `code`/`reason` keys)
  3. Implement: extend `AuditEntry`; add `logFailed(tool, deps, keyId, request, error: CoreError)` reusing the rename/path branches (extract a shared entry-base helper if it removes duplication with logDenied)
  4. Validate: tests pass; types check
  5. Success: PRD F3.2, F3.3, F3.5 `[ref: PRD/F3.2, F3.3, F3.5]`

- [x] **T3.2 Call logFailed at every post-gate failure** `[activity: backend-api]`

  1. Prime: `src/mcp/tool-read-write.ts` (read router error ~L52, read catch, write guard ~L98, write router error ~L108, write catch); `src/mcp/tool-delete-rename.ts` (delete guard ~L57, delete router error ~L68, delete catch, rename guard ~L137, rename router error ~L181, rename catch; TIMEOUT path untouched) `[ref: SDD/Error Handling]`
  2. Test (handler level, `test/mcp/tools*.test.ts` / roundtrip): for each tool, a guard refusal (where applicable), a router CoreError and an adapter throw each produce exactly one `failed` entry with the right code/reason; permission denial still produces one `denied` entry and no `failed`; audit disabled → no entry; pre-chain failures (no key, invalid write args) → no entry; rename TIMEOUT still `denied`/`timeout`
  3. Implement: replace the separate `kadoLog('<tool> error')` lines at these points with `logFailed` (it writes the debug line), then return `mapError(...)` as today
  4. Validate: full validation command green
  5. Success: PRD F3.1, F3.4, F3.6 `[ref: PRD/F3.1, F3.4, F3.6]`

- [x] **T3.3 Phase Validation** `[activity: validate]`

  - Full validation command green. Commit: `feat(audit): record requests that fail after the permission checks`.
