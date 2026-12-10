---
title: "Phase 2: Reason on the wire and matching hints"
status: completed
version: "1.0"
phase: 2
---

# Phase 2: Reason on the wire and matching hints

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Internal API Changes]` — wire shape and key order
- `[ref: SDD/Implementation Examples/Example: hint per reason]`
- `[ref: SDD/Implementation Boundaries]` — non-CONFLICT bodies byte-identical

**Key Decisions**:
- ADR-4: top-level `reason`, only on CONFLICT; one hint per reason; `editor-unsaved` and `already-exists` advisory (no `do`).

**Dependencies**:
- Phase 1 (CoreError carries the reason).

---

## Tasks

Makes the reason visible to clients and gives each cause a next step that resolves it.

- [x] **T2.1 mapError serializes reason** `[activity: backend-api]`

  1. Prime: `src/mcp/response-mapper.ts` L32-35 (`withHints`), L136-140 (`mapError`); `test/mcp/response-mapper.test.ts` ~L544 `[ref: SDD/Internal API Changes]`
  2. Test: CONFLICT body is `{code, reason, message, _hints?}` in that key order; non-CONFLICT body has no `reason` key and is byte-identical to today's output (snapshot of the JSON string)
  3. Implement: include `reason` when the error is a CONFLICT
  4. Validate: mapper tests pass; types check
  5. Success: PRD F1.6 `[ref: PRD/F1.6]`

- [x] **T2.2 conflictHint per reason** `[activity: backend-api]`

  1. Prime: `src/mcp/hints.ts` L25-65 (`Hint`, `pathOf`, `conflictHint`); `test/mcp/hints.test.ts` L26 `[ref: SDD/Implementation Examples/Example: hint per reason]`
  2. Test: one test per reason checking `do`, `with` and the key phrase of `why` per the SDD table; `editor-unsaved` and `already-exists` have no `do`; exactly one conflict hint per CONFLICT; rename `already-exists` does not suggest reading the source
  3. Implement: lookup from reason to hint; keep `forbiddenHint` and the other hint producers untouched
  4. Validate: hint tests pass
  5. Success: PRD F2.1–F2.5 `[ref: PRD/F2.1-F2.5]`

- [x] **T2.3 Tool descriptions mention the reason** `[activity: backend-api]`

  1. Prime: `src/mcp/tool-shapes.ts` L41, L48-49, L126-132 `[ref: PRD/Should Have]`
  2. Test: description strings for kado-write, kado-delete, kado-rename mention that CONFLICT carries a `reason` (existing description tests, if any, updated; otherwise a small string assertion)
  3. Implement: one short sentence per affected description; keep wording compact (descriptions are sent with every tools/list)
  4. Validate: tests pass; lint (sentence-case rules do not apply to descriptions, but check)
  5. Success: Should-have covered `[ref: PRD/Should Have]`

- [x] **T2.4 Phase Validation** `[activity: validate]`

  - Full validation command green. Commit: `feat(mcp): return the conflict reason and a matching hint`.
