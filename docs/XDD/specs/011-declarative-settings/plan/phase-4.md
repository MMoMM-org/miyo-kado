---
title: "Phase 4: Docs, live validation and release"
status: in_progress
version: "1.0"
phase: 4
---

# Phase 4: Docs, live validation and release

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Acceptance Criteria]` — all system-level criteria
- `[ref: PRD/F6]` — documentation
- `research.md` "Tests and docs impact" — doc locations
- `docs/live-testing.md`; Hashi `plan/manual-qa-checklist.md` as a model for the live checklist

**Key Decisions**:
- Live checks run on the host (the container cannot reach Obsidian); output goes to `live-test.log`, the vault owner reports what the UI shows.

**Dependencies**:
- Phases 1–3.

---

## Tasks

Documents the new settings, proves them in a real Obsidian, and ships.

- [x] **T4.1 Documentation** `[activity: documentation]`

  1. Prime: `docs/configuration.md`, `README.md`, `docs/example-configs.md`, `docs/api-reference.md`, `docs/how-it-works.md`, `docs/development.md`, `docs/live-testing.md`, `docs/ai/memory/troubleshooting.md` (lines in `research.md`) `[ref: PRD/F6.1, F6.2]`
  2. Test: doc review checklist — no "tab" wording for Kado's own settings areas; sections/pages named as in the UI; search mentioned; Obsidian ≥ 1.14 stated in README and installation; key on/off documented; troubleshooting hot-reload entry says `update()`; screenshots marked TODO (#137) where stale; `THIRD_PARTY_NOTICES.md` linked from README
  3. Implement: doc edits; memory entry in `docs/ai/memory/decisions.md` (declarative settings, key ref, bindings); `docs/development.md` L60 still lists `tabs/` as "General, GlobalSecurity, ApiKey tab renderers" (T3.2 review); reword history-style source comments left by the cut-over: `definitions/security.ts:58` "Parity with the old tab…" and the "replaces tabs/X.ts" / "at the Phase 3 cut-over" file headers in `definitions/api-key.ts`, `security.ts`, `general.ts` (T3.2 review, advisory)
  4. Validate: links resolve; lint unaffected
  5. Success: PRD F6.1, F6.2 `[ref: PRD/F6.1, F6.2]`

- [x] **T4.2 Live validation in Obsidian** `[activity: test-strategy]`

  1. Prime: `docs/live-testing.md`, Hashi `manual-qa-checklist.md` `[ref: SDD/Acceptance Criteria]`
  2. Test: write `plan/live-checklist.md` and run it with the vault owner on the host (test vault, Obsidian ≥ 1.14): settings search finds "Rate limit", "Audit logging", "token"; header first and not in search; 門 icon in the sidebar (light + dark theme); typing in port/rate limit/key name keeps focus; Enable toggles server and status bar; port locked while running; create key → Notice + list entry, open page, rename (stays), regenerate (stays, new secret), disable (refused by a client, list "Disabled", status bar count), delete (back to list); Permission test keeps its form after leaving and coming back; settings search for "dry run" / "simulate" finds the Permission test page (aliases live only in the page description; T2.4) and "token" finds the API keys; import applies immediately; `npm run test:live 2>&1 | tee live-test.log` still green
  3. Implement: none (fix regressions if found). Do not commit notes created under `test/MiYo-Kado/`
  4. Validate: results recorded in `live-checklist.md` and the PR description
  5. Success: behaviour confirmed in a real Obsidian `[ref: PRD/F1–F5]`

- [ ] **T4.3 Release and handoff** `[activity: validate]`

  - Full validation command green; open PR with a `feat:` title (minor release); after the release set the Kokoro handoff `status: done` with spec/PR/version and reply in `_outbox/for-kokoro/` if Kokoro asked for confirmation. `[ref: PRD/Success Metrics]`
