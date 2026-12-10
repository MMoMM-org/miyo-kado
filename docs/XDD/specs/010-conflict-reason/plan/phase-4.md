---
title: "Phase 4: Docs, integration and live validation"
status: completed
version: "1.0"
phase: 4
---

# Phase 4: Docs, integration and live validation

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Acceptance Criteria]` — all system-level criteria
- `[ref: SDD/Required Context Sources/Documentation Context]` — doc locations
- `[ref: SDD/Known Technical Issues]` — how-it-works audit table drift
- `docs/live-testing.md` — live vault procedure

**Key Decisions**:
- All four ADRs; docs must describe exactly what Phases 1–3 shipped.

**Dependencies**:
- Phases 1–3.

---

## Tasks

Proves the feature end to end and documents the contract clients build against.

- [x] **T4.1 Integration tests per reason** `[activity: test-strategy]`

  1. Prime: `test/integration/tool-roundtrip.test.ts` (CONFLICT L591, dirty editor L1351, rename L1758) `[ref: SDD/Test Examples as Interface Documentation]`
  2. Test: through the real MCP handler and the real guard/adapters (mocked Obsidian only), one scenario per reason asserting the wire body (`code`, `reason`, unchanged `message`), exactly one matching hint, the file unchanged, and the `failed` audit entry; one NOT_FOUND scenario (failed entry without reason); existing CONFLICT tests unchanged in their assertions
  3. Implement: tests only (fix any gap they reveal in Phases 1–3)
  4. Validate: full validation command green
  5. Success: SDD Acceptance Criteria (Reason, Hint, Audit) all covered end to end `[ref: SDD/Acceptance Criteria]`

- [x] **T4.2 Documentation** `[activity: documentation]`

  1. Prime: `docs/api-reference.md` (L5, L390, L400, L518-528, L608-624, L782-789, L985-1001, L1218, L1956-1972); `docs/how-it-works.md` L139-177; `docs/debug-logging.md` L99-109; `README.md` L39 `[ref: PRD/F4]`
  2. Test: doc review checklist — every reason with cause and recovery in the Error Reference; dirty-editor case listed under CONFLICT; JSON examples show `reason`; audit section describes `failed`, `code`, `reason`, fixes the field table drift (`operation` holds the data type; add `query`, `durationMs`, `permittedCount`, `bodyTouched`, `mode`) and the "every request gets one entry" / L177 statements to match behaviour (pre-chain and rate-limited requests are not recorded); debug-logging mentions `reason`
  3. Implement: doc edits; add a memory entry in `docs/ai/memory/decisions.md` (failed audit outcome, reason contract)
  4. Validate: links resolve; no `*/` inside code comments added; lint unaffected
  5. Success: PRD F4.1, F4.2 `[ref: PRD/F4.1, F4.2]`

- [x] **T4.3 Live validation in the test vault** `[activity: test-strategy]`

  1. Prime: `docs/live-testing.md` `[ref: SDD/Primary Flow]`
  2. Test: in the test vault, open a note, type without saving, send a guarded kado-write → `CONFLICT` + `editor-unsaved` + advisory hint, Notice shown, `failed` entry in `logs/kado-audit.log`; save, retry → success; stale `expectedModified` → `modified-mismatch`; rename onto existing → `already-exists`
  3. Implement: none (fix regressions if found). Do not commit notes created under `test/MiYo-Kado/` (memory: git add -A test sweeps fixtures)
  4. Validate: observed results recorded in the PR description
  5. Success: behaviour confirmed in a real Obsidian `[ref: PRD/F1.3, F3.1]`
  6. Result (2026-12-10): live T-CR.1–T-CR.4 pass on the host (modified-mismatch, modified-required for update and create, already-exists on rename); audit log shows the matching `failed` entries. Manual editor-unsaved check skipped by the user — covered end to end by the integration tests.

- [x] **T4.4 Release and Tomo reply** `[activity: validate]`

  - Full validation command green; open PR with a `feat:` title (minor release, expected 1.5.0). After the release: reply to Tomo in `_outbox/for-tomo/` with the field name `reason`, the five values and the shipped version; set the Tomo handoff `status: done` with the PR/version note. `[ref: PRD/F4.3]`
  - Result (2026-12-10): PR #159 opened (`feat:`, expected 1.5.0). Tomo reply follows the release; tracked in the Tomo handoff.
