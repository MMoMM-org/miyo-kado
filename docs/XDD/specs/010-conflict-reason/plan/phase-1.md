---
title: "Phase 1: Conflict reasons at the source"
status: completed
version: "1.0"
phase: 1
---

# Phase 1: Conflict reasons at the source

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Application Data Models]` — ConflictReason, CONFLICT_REASONS, CoreError union
- `[ref: SDD/Implementation Examples/Example: toCoreError]` — with traced walkthrough
- `[ref: SDD/Complex Logic]` — reason precedence follows existing check order
- `[ref: SDD/Implementation Gotchas]`

**Key Decisions**:
- ADR-1: the union makes every `{code: 'CONFLICT'}` literal without a reason a compile error — use `npm run build` as the producer finder.
- ADR-2: `toCoreError` is needed in this phase because the four catch blocks build CoreError from a computed code, which no longer typechecks under the union.

**Dependencies**:
- None. The build is only green again at the end of this phase (T1.1 breaks it on purpose; T1.2–T1.4 repair it).

---

## Tasks

Establishes a reason on every CONFLICT where it is created, and keeps it intact through thrown adapter errors.

- [x] **T1.1 ConflictReason type and CoreError union** `[activity: domain-modeling]`

  1. Prime: `src/types/canonical.ts` L470-500; `test/types/canonical.test.ts` L293 `[ref: SDD/Application Data Models]`
  2. Test: `CONFLICT_REASONS` lists exactly the five values; `isConflictReason` accepts each and rejects unknown strings, `undefined`, non-strings
  3. Implement: `CONFLICT_REASONS`, `ConflictReason`, `isConflictReason`, `CoreError` as discriminated union (CONFLICT ⇒ `reason` required; others ⇒ `reason?: never`). Keep `CoreErrorCode` unchanged.
  4. Validate: unit tests pass; `npm run build` now lists the CONFLICT producers that need a reason (expected, fixed by T1.2–T1.4)
  5. Success: type rejects a CONFLICT without reason and a non-CONFLICT with one `[ref: SDD/ADR-1]`

- [x] **T1.2 Reasons in the concurrency guard** `[activity: backend-api]`

  1. Prime: `src/core/concurrency-guard.ts` (sites L41, L61, L103, L119); `test/core/concurrency-guard.test.ts` `[ref: SDD/Complex Logic]`
  2. Test: delete stale → `modified-mismatch`; rename source stale → `modified-mismatch`; update existing file without expectedModified → `modified-required`; write stale → `modified-mismatch`; expectedModified set but file gone → `modified-mismatch`; NaN expectedModified case keeps its current code and gets the matching reason; messages unchanged. Use real numeric mtimes (memory: mocked getFileMtime hides concurrency bugs)
  3. Implement: add `reason` at the four CONFLICT sites; no logic change
  4. Validate: guard tests pass; existing message assertions untouched
  5. Success: PRD F1.1, F1.2 `[ref: PRD/F1.1, F1.2]`

- [x] **T1.3 Reasons in the Obsidian adapters** `[activity: backend-api]`

  1. Prime: `src/obsidian/note-adapter.ts` (NoteAdapterError L18, conflictError L35, conflictEditorError L340, staleSectionConflict L348); `src/obsidian/file-adapter.ts` L42; `src/obsidian/rename-adapter.ts` (RenameAdapterError L25, conflictError L39, call sites ~L113, ~L135); `test/obsidian/note-adapter.test.ts` L388ff, per-mode dirty tests (L909, L1012, L1119, L1270, L1378, L1436) `[ref: SDD/Application Data Models]`
  2. Test: thrown errors carry `reason`: dirty editor (full write and every partial mode) → `editor-unsaved`; stale heading splice → `heading-moved`; note create on existing path, binary create on existing path → `already-exists`; rename target occupied (pre-check and race path) → `already-exists`; non-CONFLICT adapter errors carry no reason; messages and the Notice unchanged
  3. Implement: `NoteAdapterError` and `RenameAdapterError` keep `readonly reason?: ConflictReason` from the CoreError they wrap; set the reason in the conflict factories. `DeleteAdapterError` / `InlineFieldAdapterError` unchanged
  4. Validate: adapter tests pass; no `as TFile`/adapter-class casts (obsidianmd lint)
  5. Success: PRD F1.3, F1.4, F1.5 `[ref: PRD/F1.3-F1.5]`

- [x] **T1.4 toCoreError replaces the four catch-block conversions** `[activity: backend-api]`

  1. Prime: catch blocks in `src/mcp/tool-read-write.ts` (~L58, ~L113) and `src/mcp/tool-delete-rename.ts` (~L77, ~L186); `src/mcp/tool-support.ts` `[ref: SDD/Implementation Examples/Example: toCoreError]`
  2. Test (`test/mcp/tool-support.test.ts` or existing equivalent): every row of the SDD walkthrough table — CONFLICT with valid reason passes through; NOT_FOUND / VALIDATION_ERROR pass without reason; CONFLICT without or with unknown reason → INTERNAL_ERROR generic; plain Error → INTERNAL_ERROR generic
  3. Implement: `toCoreError(err)` in tool-support.ts; replace the four blocks; keep the debug line, now with `reason` when present
  4. Validate: `npm run build` green; `npm run typecheck:test` green (update test literals building `code: 'CONFLICT'` to include a reason); `npm test` green; lint clean
  5. Success: a thrown CONFLICT keeps its reason up to the handler `[ref: SDD/ADR-2]`

- [x] **T1.5 Phase Validation** `[activity: validate]`

  - Run `npm run build && npm run typecheck:test && npm test && npm run lint`. Verify all 9 producer sites from SDD Quality Requirements carry a reason (grep `code: 'CONFLICT'` in src/ — every hit has `reason`). Commit: `feat(errors): add a reason to every CONFLICT` (no release on its own until merged with the rest).
