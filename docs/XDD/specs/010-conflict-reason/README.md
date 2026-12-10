# Specification: 010-conflict-reason

## Status

| Field | Value |
|-------|-------|
| **Created** | 2026-12-09 |
| **Current Phase** | Implemented |
| **Decomposition tier** | Incremental |
| **Model tier** | hard |
| **Last Updated** | 2026-12-10 |

## Documents

| Document | Status | Notes |
|----------|--------|-------|
| requirements.md | completed | Approved 2026-12-09 |
| solution.md | completed | ADR-1..4 confirmed 2026-12-09 |
| plan/ | completed | 4 phases, 14 tasks (Incremental) |

**Status values**: `pending` | `in_progress` | `completed` | `skipped`

**Decomposition tier**: `Direct` (no plan) | `Incremental` (phase plan). Set by the classifier at the decomposition step and confirmed by the user; leave the placeholder until then. Read back by `spec.py --read`, which treats anything it does not recognise as absent.

**Model tier**: `routine` | `hard` | `frontier`. The classifier recommends it at the decomposition step and the user confirms it; leave the placeholder until then. `spec.py --read` treats anything it does not recognise as absent.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-09 | Spec created | Tomo handoff 2026-11-13 (`_inbox/from-tomo/2026-11-13_tomo-to-kado_distinguish-the-two-conflict-causes.md`) |
| 2026-12-09 | Start with PRD, Standard research mode | Small additive change; two parallel research agents (code paths, audit log) |
| 2026-12-09 | `reason` covers all CONFLICT causes, not only Tomo's two | Research found five CONFLICT causes (modified-mismatch, modified-required, editor-unsaved, heading-moved, already-exists); one consistent contract, each with a matching hint |
| 2026-12-09 | Audit all post-gate failures (write/delete/rename/read) | Today only gate decisions are audited; docs (`how-it-works.md:177`) already claim failures are audited. Metadata only. |
| 2026-12-09 | Audited failures use new `decision: 'failed'` + optional `code`/`reason` | Keeps `denied` meaning "a permission gate refused"; optional fields follow the `bodyTouched` precedent (decisions.md 2026-05-20) |
| 2026-12-09 | PRD approved, continue to SDD | 4 Must-have features, 20 acceptance criteria; target release 1.5.0 (minor) |
| 2026-12-09 | SDD written; ADR-1..4 confirmed | ADR-1 CoreError union (CONFLICT requires reason); ADR-2 shared toCoreError; ADR-3 logFailed + decision failed, rename TIMEOUT unchanged; ADR-4 top-level `reason` on the wire |
| 2026-12-09 | Decomposition tier: Incremental | Classifier recommended Incremental (change_type=feature, 4 Must-have features, 0 new components; rule 1 via feature_count >= 2). Accepted. |
| 2026-12-09 | Model tier: hard | Classifier recommended hard (novel_pattern=true: CoreError union; adr_count=4; high_risks=0). Accepted. |
| 2026-12-09 | Plan written: 4 phases, no parallel tasks | Phases: reasons at source → wire + hints → audited failures → docs/integration/live. Sequential because tasks share handler files and one working tree (parallel implementers race on commits). |
| 2026-12-09 | Deviation: create on an existing path answers `modified-required`, not `already-exists` | Found in T4.1: the guard cannot tell a create from an update without expectedModified and refuses first. User chose: keep behaviour, document it, widen the modified-required hint with the create intent. PRD F1 criterion split, SDD hint table and AC updated. |
| 2026-12-09 | Deviation: `editor-unsaved` message reworded | Found in T4.2 review: the frozen message said "Re-read it and retry" while the hint says re-reading alone does not help; both appear in one body. User chose to reword the message to "Save or close it … then re-read and retry". Clients branch on `reason`, not message text. |
| 2026-12-10 | Implementation complete | PR #159 (feat/conflict-reason, `feat:` → expected 1.5.0): CONFLICT `reason` (5 values) + hint per reason, audit `failed` entries, docs; 1906/1906 tests; live T-CR.1–4 pass. |

## Context

A guarded `kado-write` answers `CONFLICT` for two different causes with the same code and the same hint:

- mtime mismatch (`src/core/concurrency-guard.ts`) — fixed by re-reading and retrying with the new `modified`.
- open editor with unsaved changes (`src/obsidian/note-adapter.ts`, `isFileOpenAndDirty` / `conflictEditorError`) — fixed only when the user saves or closes the note; a re-read does not help.

`src/mcp/hints.ts` `conflictHint` gives both the re-read hint. Tomo asks for an additive, structured way to tell the causes apart (code stays `CONFLICT`), a matching hint, and optionally refused writes in the audit log as metadata. Tomo currently classifies by message substring and will switch to the structured field; it needs the field name and the release version.

---
*This file is managed by the xdd-meta skill.*
