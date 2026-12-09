---
title: "Tell CONFLICT causes apart: a structured reason, matching hints, and audited failures"
status: draft
version: "1.0"
---

# Solution Design Document

## Validation Checklist

### CRITICAL GATES (Must Pass)

- [x] All required sections are complete
- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Architecture pattern is clearly stated with rationale
- [x] **All architecture decisions confirmed by user**
- [x] Every interface has specification

### QUALITY CHECKS (Should Pass)

- [x] All context sources are listed with relevance ratings
- [x] Project commands are discovered from actual project files
- [x] Constraints → Strategy → Design → Implementation path is logical
- [x] Every component in diagram has directory mapping
- [x] Error handling covers all error types
- [x] Quality requirements are specific and measurable
- [x] Component names consistent across diagrams
- [x] A developer could implement from this design
- [x] Implementation examples use actual schema column names (not pseudocode), verified against migration files — N/A (no database); examples use the real TypeScript field names
- [x] Complex queries include traced walkthroughs with example data showing how the logic evaluates

---

## Constraints

- **CON-1 (additive contract):** `code` and `message` keep their meaning; existing success responses and existing audit entries (`allowed`, `denied`) are byte-for-byte unchanged in shape. New fields only.
- **CON-2 (metadata only):** audit entries never carry note content (existing rule, `docs/how-it-works.md`).
- **CON-3 (no disclosure change):** client-facing redaction rules (`redactTagDenial`, `canReadPath`) are untouched; audited failures happen only after the permission chain approved the request path.
- **CON-4 (project rules):** TypeScript strict, no `any`; TDD (src/CLAUDE.md); `obsidianmd` lint rules; build typechecks `src/` only, `npm run typecheck:test` covers tests.
- **CON-5 (release):** `feat:` commit → minor release (1.5.0).

## Implementation Context

### Required Context Sources

#### Documentation Context
```yaml
- doc: docs/XDD/specs/010-conflict-reason/requirements.md
  relevance: CRITICAL
  why: "Features 1-4 and their acceptance criteria"
- doc: docs/api-reference.md
  relevance: HIGH
  why: "Error reference (~L1956), kado-write/delete/rename CONFLICT examples (L390-400, L518-528, L608-624, L782, L985-1001), _hints contract (L5)"
- doc: docs/how-it-works.md
  relevance: HIGH
  why: "Audit log section (L139-177) — field table and the claim that failures are recorded"
- doc: docs/ai/memory/decisions.md
  relevance: MEDIUM
  why: "bodyTouched precedent for optional audit fields (2026-05-20); disclosure rules"
- doc: docs/debug-logging.md
  relevance: LOW
  why: "Error log lines carry `code`; add `reason`"
```

#### Code Context
```yaml
- file: src/types/canonical.ts
  relevance: CRITICAL
  why: "CoreErrorCode / CoreError (L476-490) — becomes a union with ConflictReason"
- file: src/core/concurrency-guard.ts
  relevance: CRITICAL
  why: "Four CONFLICT sites (L41 delete, L61 rename, L103 missing expectedModified, L119 mismatch)"
- file: src/obsidian/note-adapter.ts
  relevance: CRITICAL
  why: "NoteAdapterError (L18), conflictError (L35), conflictEditorError (L340), staleSectionConflict (L348)"
- file: src/obsidian/file-adapter.ts
  relevance: HIGH
  why: "Binary create 'File already exists' (L42)"
- file: src/obsidian/rename-adapter.ts
  relevance: HIGH
  why: "RenameAdapterError (L25), 'Target already exists' (L39)"
- file: src/obsidian/delete-adapter.ts, src/obsidian/inline-field-adapter.ts
  relevance: LOW
  why: "Own adapter error classes; produce no CONFLICT; must still pass through toCoreError"
- file: src/mcp/tool-read-write.ts, src/mcp/tool-delete-rename.ts
  relevance: CRITICAL
  why: "Post-gate failure points and the four duplicated catch blocks"
- file: src/mcp/tool-support.ts
  relevance: HIGH
  why: "Home of shared tool helpers (isCoreError, extractKeyId) — gets toCoreError"
- file: src/mcp/response-mapper.ts
  relevance: HIGH
  why: "mapError (L136) serializes CoreError"
- file: src/mcp/hints.ts
  relevance: HIGH
  why: "conflictHint (L54) — becomes reason-specific"
- file: src/mcp/tool-logging.ts
  relevance: HIGH
  why: "logAllowed / logDenied — gets logFailed"
- file: src/core/audit-logger.ts
  relevance: HIGH
  why: "AuditEntry (L22-47)"
- file: src/mcp/tool-shapes.ts
  relevance: MEDIUM
  why: "Tool descriptions mentioning CONFLICT (L41, 48-49, 126-132) — Should-have"
```

#### External APIs (if applicable)
None. Obsidian APIs are used as today; no new calls.

### Implementation Boundaries

- **Must Preserve:** response shape for all non-CONFLICT errors; `message` texts (Tomo's substring fallback keeps working); allowed/denied audit entries; the in-Obsidian Notice for the dirty editor; the order of checks (guard → adapter dirty check → heading splice); rename TIMEOUT audited as `denied`/`timeout`.
- **Can Modify:** CoreError type, adapter error classes, catch blocks in the four tools, conflictHint, AuditEntry, tool-logging, docs.
- **Must Not Touch:** permission gates, tag-access redaction, rate limiter, open-notes privacy (individual note paths never audited), search/graph/open-notes tools.

### External Interfaces

#### System Context Diagram

```mermaid
graph LR
    Client[MCP client e.g. Tomo] -->|kado-read / write / delete / rename| Tools[MCP tool handlers]
    Tools --> Gates[Permission chain]
    Tools --> Guard[Concurrency guard]
    Tools --> Router[Core router → Obsidian adapters]
    Tools -->|CoreError + reason| Mapper[mapError + deriveHints]
    Mapper -->|code, reason, message, _hints| Client
    Tools -->|allowed / denied / failed| Audit[(Audit log NDJSON in vault)]
```

#### Interface Specifications

```yaml
# Inbound Interfaces
inbound:
  - name: "MCP tools kado-read, kado-write, kado-delete, kado-rename"
    type: MCP (Streamable HTTP, JSON-RPC)
    format: JSON
    authentication: Bearer API key
    doc: docs/api-reference.md
    data_flow: "Error responses gain `reason` on CONFLICT"

# Outbound Interfaces
outbound: []   # no new external calls

# Data Interfaces
data:
  - name: "Audit log"
    type: NDJSON file in the vault (logs/kado-audit.log by default)
    connection: vault.adapter append via AuditLogger
    doc: docs/how-it-works.md#audit-log
    data_flow: "New entries with decision 'failed', code, optional reason"
```

### Cross-Component Boundaries (if applicable)
Single plugin, no cross-team boundary. The contract consumer is Tomo (separate repo); it is informed via handoff after release.

### Project Commands

```bash
# Core Commands (from package.json)
Install: npm ci
Build:   npm run build          # tsc src/ + esbuild
Typecheck tests: npm run typecheck:test
Test:    npm test               # vitest
Lint:    npm run lint
```

## Solution Strategy

- **Architecture pattern:** existing layered plugin (core types → Obsidian adapters → MCP tool handlers → response mapper). The reason is born where the conflict is detected (guard or adapter), carried inside `CoreError`, and read by three consumers: `mapError` (wire), `deriveHints` (hint), `logFailed` (audit).
- **Integration approach:** type-level enforcement (CONFLICT requires a reason) so every producer is updated by the compiler; one shared `toCoreError` replaces four copies of the catch-block conversion; one new logging function mirrors `logAllowed`/`logDenied`.
- **Justification:** keeps the change additive (CON-1), removes duplication the change would otherwise multiply, and makes "a future CONFLICT without a reason" a compile error (PRD risk 2).
- **Key decisions:** ADR-1 to ADR-4 below.

## Building Block View

### Components

```mermaid
graph TD
    T[canonical.ts: CoreError union + ConflictReason] --> G[concurrency-guard.ts]
    T --> A[note/file/rename adapters]
    G --> H[tool handlers: read/write/delete/rename]
    A -->|throw *AdapterError with reason| H
    H --> S[tool-support.ts: toCoreError]
    H --> M[response-mapper.ts: mapError]
    H --> HI[hints.ts: conflictHint by reason]
    H --> L[tool-logging.ts: logFailed]
    L --> AU[audit-logger.ts: AuditEntry]
```

**Responsibility matrix (PRD → one owning component):**

| PRD requirement | Owner |
|---|---|
| F1 reason on mtime CONFLICTs (mismatch, required) | concurrency-guard.ts |
| F1 reason on editor-unsaved, heading-moved, already-exists | note-adapter.ts / file-adapter.ts / rename-adapter.ts |
| F1 reason survives a thrown adapter error | tool-support.ts `toCoreError` |
| F1 reason on the wire, code+message unchanged | response-mapper.ts `mapError` |
| F2 one cause-specific hint | hints.ts `conflictHint` |
| F3 failed requests audited with code/reason | tool-logging.ts `logFailed` (+ AuditEntry type in audit-logger.ts) |
| F3 call sites after the gates | tool-read-write.ts, tool-delete-rename.ts |
| F4 docs + Tomo reply | docs/api-reference.md, docs/how-it-works.md, docs/debug-logging.md, handoff reply |
| Should: tool descriptions mention reason | tool-shapes.ts |

### Directory Map

```
src/
├── types/canonical.ts            # MODIFY: ConflictReason, CONFLICT_REASONS, CoreError union, isConflictReason
├── core/
│   ├── concurrency-guard.ts      # MODIFY: reason on 4 CONFLICT sites
│   └── audit-logger.ts           # MODIFY: AuditEntry decision 'failed', code?, reason?
├── obsidian/
│   ├── note-adapter.ts           # MODIFY: NoteAdapterError keeps reason; 3 conflict factories set it
│   ├── file-adapter.ts           # MODIFY: already-exists reason
│   └── rename-adapter.ts         # MODIFY: RenameAdapterError keeps reason; already-exists
└── mcp/
    ├── tool-support.ts           # MODIFY: toCoreError(err)
    ├── tool-read-write.ts        # MODIFY: use toCoreError; call logFailed on post-gate failures
    ├── tool-delete-rename.ts     # MODIFY: same
    ├── tool-logging.ts           # MODIFY: logFailed
    ├── response-mapper.ts        # MODIFY: mapError emits reason
    ├── hints.ts                  # MODIFY: conflictHint per reason
    └── tool-shapes.ts            # MODIFY: description sentence (Should)
docs/api-reference.md, docs/how-it-works.md, docs/debug-logging.md   # MODIFY
test/ (core, obsidian, mcp, integration)                                # MODIFY/ADD tests
```

### Interface Specifications

#### Interface Documentation References
```yaml
interfaces:
  - name: "MCP error response"
    doc: docs/api-reference.md (Error Reference + per-tool CONFLICT sections)
    relevance: CRITICAL
  - name: "Audit log entry"
    doc: docs/how-it-works.md#audit-log
    relevance: HIGH
```

#### Data Storage Changes

No database. Audit log NDJSON entry gains, only on failures:

```yaml
AuditEntry (additions):
  decision: 'allowed' | 'denied' | 'failed'   # 'failed' is new
  code?: CoreErrorCode                        # present only when decision = 'failed'
  reason?: ConflictReason                     # present only when code = 'CONFLICT'
```

#### Internal API Changes

```yaml
# MCP error body (wire)
Error response (isError: true), text content JSON:
  code: CoreErrorCode                 # unchanged
  reason: ConflictReason              # NEW, present iff code == "CONFLICT"
  message: string                     # unchanged
  _hints?: Hint[]                     # unchanged contract; CONFLICT hint now per reason
```

Key order in the serialized JSON: `code`, `reason` (if any), `message`, `_hints` (if any).

#### Application Data Models

```typescript
// src/types/canonical.ts
export const CONFLICT_REASONS = [
	'modified-mismatch',  // stale expectedModified (write/delete/rename source), or file gone since read
	'modified-required',  // update of an existing file without expectedModified
	'editor-unsaved',     // target note open in an editor with unsaved changes
	'heading-moved',      // cached heading span stale during a heading splice
	'already-exists',     // create/binary create/rename target path occupied
] as const;
export type ConflictReason = typeof CONFLICT_REASONS[number];
export function isConflictReason(v: unknown): v is ConflictReason;

interface CoreErrorBase { message: string; gate?: string; }
export type CoreError =
	| (CoreErrorBase & { code: Exclude<CoreErrorCode, 'CONFLICT'>; reason?: never })
	| (CoreErrorBase & { code: 'CONFLICT'; reason: ConflictReason });
```

Adapter error classes (`NoteAdapterError`, `RenameAdapterError`) keep the full `CoreError` they were built from: `readonly code`, plus `readonly reason?: ConflictReason` copied from the error. `DeleteAdapterError` and `InlineFieldAdapterError` are unchanged (they never raise CONFLICT; the union forbids it at construction).

#### Integration Points

```yaml
# Inter-Component Communication
- from: concurrency-guard / adapters
  to: tool handlers
  protocol: return GateResult (guard) / throw *AdapterError (adapters)
  data_flow: "CoreError with reason"
- from: tool handlers
  to: mapError, deriveHints, logFailed
  protocol: function call
  data_flow: "the same CoreError object for all three"

# External System Integration
- service: Tomo (MCP client)
  integration: reads `reason`; replaces its message-substring classifier
  critical_data: reason values (closed set), field name, release version
```

### Implementation Examples

#### Example: toCoreError (replaces four catch-block copies)

**Why this example:** it is the single choke point that decides whether a thrown error keeps its reason; getting the fallback wrong would mislabel conflicts.

```typescript
// src/mcp/tool-support.ts
const PASSTHROUGH = new Set<CoreErrorCode>(['CONFLICT', 'NOT_FOUND', 'VALIDATION_ERROR']);

/** Converts anything an adapter threw into a client-safe CoreError. */
export function toCoreError(err: unknown): CoreError {
	const e = err as {code?: unknown; reason?: unknown; message?: unknown};
	const message = typeof e.message === 'string' ? e.message : String(err);
	if (e.code === 'CONFLICT') {
		// A CONFLICT without a known reason is a programming error (the type
		// forbids it) — never guess a reason, fail closed as INTERNAL_ERROR.
		return isConflictReason(e.reason)
			? {code: 'CONFLICT', reason: e.reason, message}
			: INTERNAL;
	}
	if (PASSTHROUGH.has(e.code as CoreErrorCode)) return {code: e.code as Exclude<CoreErrorCode,'CONFLICT'>, message};
	return INTERNAL; // {code: 'INTERNAL_ERROR', message: 'An unexpected error occurred'}
}
```

Traced walkthrough:

| Thrown | Result |
|---|---|
| `NoteAdapterError{code:'CONFLICT', reason:'editor-unsaved', message:'File a.md is open…'}` | `{code:'CONFLICT', reason:'editor-unsaved', message:'File a.md is open…'}` |
| `RenameAdapterError{code:'NOT_FOUND', message:'File not found: x'}` | `{code:'NOT_FOUND', message:'File not found: x'}` |
| `{code:'CONFLICT'}` (no reason — bug) | `INTERNAL_ERROR` (and the raw error goes to kadoLog by the caller) |
| `new Error('disk full')` | `INTERNAL_ERROR` with the generic message (raw text only in kadoLog, as today) |

Callers keep today's debug line: `kadoLog('<tool> error', {...debugFields, code, reason, err: String(err)})`.

#### Example: hint per reason

```typescript
// src/mcp/hints.ts — conflictHint
modified-mismatch → {do:'kado-read', with:{operation, path}, why:'The file changed since your last read. Re-read it, then retry with the new "modified" value as expectedModified.'}
heading-moved     → {do:'kado-read', with:{operation, path}, why:'The heading moved since it was indexed. Re-read the note, then retry.'}
modified-required → {do:'kado-read', with:{operation, path}, why:'Updating an existing file needs the "modified" value from a read. Read it, then retry with that value as expectedModified. If you meant to create a new note, the path is taken — choose another path.'}
editor-unsaved    → {why:'The note is open in Obsidian with unsaved changes. Ask the user to save (Cmd/Ctrl+S) or close the note, then retry. Re-reading alone does not resolve this.'}
already-exists    → {why:'The target path is already taken. Choose another path, or update the existing file (read it first for expectedModified).'}
```

`editor-unsaved` and `already-exists` are advisory (no `do`): a tool call would not fix them. For rename, `path` is the source (today's `pathOf`), so `already-exists` deliberately does not suggest reading the source.

#### Test Examples as Interface Documentation

```typescript
it('editor-unsaved CONFLICT carries reason, advisory hint and a failed audit entry', async () => {
	// dirty open editor mocked as in tool-roundtrip.test.ts:1351
	const res = await callTool('kado-write', {operation: 'note', path: 'a.md', content: 'x', expectedModified: mtime});
	const body = JSON.parse(res.content[0].text);
	expect(body).toMatchObject({code: 'CONFLICT', reason: 'editor-unsaved'});
	expect(body._hints).toHaveLength(1);
	expect(body._hints[0].do).toBeUndefined();
	expect(auditEntries()).toContainEqual(expect.objectContaining({decision: 'failed', code: 'CONFLICT', reason: 'editor-unsaved', path: 'a.md'}));
});
```

## Runtime View

### Primary Flow

#### Primary Flow: guarded write refused by an unsaved editor

1. Client calls kado-write with `expectedModified`.
2. Permission chain allows → concurrency guard allows (mtime matches).
3. Router → note-adapter `writeViaProcess` → `isFileOpenAndDirty` true → Notice shown → throws `NoteAdapterError{code:'CONFLICT', reason:'editor-unsaved'}`.
4. Handler catch → `toCoreError` → `logFailed('kado-write', …, error)` → `mapError(error, deriveHints(...))`.
5. Client receives `{code:'CONFLICT', reason:'editor-unsaved', message, _hints:[advisory]}`.

```mermaid
sequenceDiagram
    actor C as Client
    participant H as kado-write handler
    participant G as Concurrency guard
    participant A as Note adapter
    participant L as logFailed
    C->>H: write(path, content, expectedModified)
    H->>G: validateConcurrency
    G-->>H: allowed
    H->>A: router(request)
    A--xH: NoteAdapterError(CONFLICT, editor-unsaved)
    H->>H: toCoreError
    H->>L: audit {decision: failed, code, reason}
    H-->>C: {code, reason, message, _hints}
```

### Error Handling

| Failure point (after the permission chain) | Tools | Client gets | Audit |
|---|---|---|---|
| Guard refuses (CONFLICT with reason, or VALIDATION_ERROR for destructive partial without expectedModified) | write, delete, rename | CoreError as returned | failed + code (+ reason) |
| Router returns CoreError | read, write, delete, rename | as returned | failed + code (+ reason) |
| Adapter throws known code | read, write, delete, rename | via toCoreError | failed + code (+ reason) |
| Adapter throws anything else / CONFLICT without reason | all four | INTERNAL_ERROR generic | failed + INTERNAL_ERROR |
| Rename TIMEOUT | rename | TIMEOUT (unchanged) | denied / gate timeout (unchanged) |
| Before the chain (no key, mapWriteRequest throws), permission denial, rate limit | all | unchanged | unchanged (none / denied / none) |

`logFailed` never throws (same try/catch discipline as `logAllowed`), never emits the status-bar activity event, and writes the debug line itself so call sites lose their separate `kadoLog('<tool> error')` call (one log per failure, as today).

### Complex Logic (if applicable)

Reason precedence for one write (Rule 3 of the PRD) follows the existing check order, so no new logic is needed — traced:

| Situation | First refusing check | Reason |
|---|---|---|
| stale expectedModified + dirty editor | guard (runs before router) | modified-mismatch |
| no expectedModified on existing file + dirty editor | guard | modified-required |
| fresh expectedModified + dirty editor + moved heading | adapter dirty check (before splice) | editor-unsaved |
| fresh expectedModified + clean editor + moved heading | splice inside vault.process | heading-moved |
| expectedModified set, file deleted meanwhile | guard (currentMtime undefined ≠ expected) | modified-mismatch |

## Deployment View

### Single Application Deployment
- **Environment:** Obsidian desktop plugin; ships via semantic-release on `main` (`feat:` → 1.5.0).
- **Configuration:** none new; audit logging uses the existing enable toggle.
- **Dependencies:** none new.
- **Performance:** one extra audit line per failed request; failures are rare compared with successes.

### Multi-Component Coordination (if applicable)
Kado ships first; Tomo switches its classifier afterwards. Because the field is additive and `message` texts are unchanged, order does not matter for correctness.

## Cross-Cutting Concepts

### Pattern Documentation
```yaml
# Existing patterns used
- pattern: "CoreError + mapError + deriveHints (src/mcp)"
  relevance: CRITICAL
  why: "Reason rides on the existing error object and hint pipeline"
- pattern: "logAllowed / logDenied in tool-logging.ts"
  relevance: HIGH
  why: "logFailed mirrors their structure (rename source/target, try/catch)"
- pattern: "Optional audit fields, absent when not applicable (bodyTouched, decisions.md 2026-05-20)"
  relevance: HIGH
  why: "code/reason follow it"

# New patterns
- pattern: "Discriminated CoreError union (code CONFLICT ⇒ reason required)"
  relevance: HIGH
  why: "Compiler enforces a reason on every conflict"
```

### User Interface & UX (if applicable)
No settings UI change. The existing in-Obsidian Notice for the dirty editor stays. Audit log is viewed via the existing "View audit log" button.

### System-Wide Patterns
- **Security:** no new disclosure to clients; audited failures occur only after the chain approved the path; content never logged. Open-notes is not affected (not one of the four tools).
- **Error handling:** central `toCoreError`; fail closed to INTERNAL_ERROR for unknown shapes.
- **Logging:** kadoLog error lines gain `reason`; audit gains `failed`.

### Multi-Component Patterns (if applicable)
N/A.

## Architecture Decisions

- [x] **ADR-1 Reason typing:** `CoreError` becomes a discriminated union; `code: 'CONFLICT'` requires `reason: ConflictReason`, other codes cannot carry one.
  - Rationale: the compiler finds every producer now and refuses future reason-less conflicts (PRD risk 2).
  - Trade-offs: every CoreError literal with a computed code needs narrowing; the four catch blocks that did this are replaced by toCoreError (ADR-2).
  - User confirmed: **Yes (2026-12-09)**

- [x] **ADR-2 Shared toCoreError:** one helper in `src/mcp/tool-support.ts` replaces the four duplicated catch-block conversions in kado-read, kado-write, kado-delete, kado-rename; adapter error classes keep the reason; a thrown CONFLICT without a valid reason becomes INTERNAL_ERROR.
  - Rationale: the duplication is exactly where the reason was being dropped; one place to get it right.
  - Trade-offs: touches four handlers; fail-closed fallback could hide a bug as INTERNAL_ERROR — mitigated by the raw error in kadoLog and tests per producer.
  - User confirmed: **Yes (2026-12-09)**

- [x] **ADR-3 Audit via logFailed:** new `logFailed(tool, deps, keyId, request, error)` in `tool-logging.ts`, called at every post-gate failure of the four tools; `AuditEntry.decision` gains `'failed'` plus optional `code` and `reason`; no status-bar animation for failures; rename TIMEOUT stays `denied`/`timeout`.
  - Rationale: mirrors logAllowed/logDenied; keeps `denied` meaning "permission gate refused"; no change to existing entries.
  - Trade-offs: audit readers see a third decision value; TIMEOUT remains the one inconsistent entry (documented).
  - User confirmed: **Yes (2026-12-09)**

- [x] **ADR-4 Wire shape:** top-level `reason` next to `code` in the error body, only on CONFLICT; one hint per reason from a lookup; `editor-unsaved` and `already-exists` hints are advisory (no tool call).
  - Rationale: matches Tomo's ask (`CONFLICT` with `reason: …`); flattest for clients.
  - Trade-offs: a future need for more detail fields would add further top-level keys.
  - User confirmed: **Yes (2026-12-09)**

## Quality Requirements

- **Correctness:** 100% of CONFLICT producers (9 sites: guard ×4, note-adapter ×3, file-adapter ×1, rename-adapter ×1 factory used at 2 call sites) carry a reason — enforced by `tsc` and one test per site.
- **Compatibility:** all existing tests pass with unchanged assertions on `code` and `message`; non-CONFLICT error bodies are byte-identical.
- **Robustness:** audit logging failure never changes the tool response (try/catch, as today).
- **Build:** `npm run build`, `npm run typecheck:test`, `npm test`, `npm run lint` green.

## Acceptance Criteria

**Reason (PRD Feature 1)**
- [ ] WHEN a write, delete or rename carries an `expectedModified` that differs from the current mtime (or the file is gone), THE SYSTEM SHALL return CONFLICT with `reason: "modified-mismatch"`.
- [ ] WHEN an update of an existing file omits `expectedModified`, THE SYSTEM SHALL return CONFLICT with `reason: "modified-required"`.
- [ ] WHEN a note write in any mode targets a note open in an editor with unsaved changes, THE SYSTEM SHALL return CONFLICT with `reason: "editor-unsaved"` and leave the file unchanged.
- [ ] WHEN a heading-targeted splice finds the cached heading span stale, THE SYSTEM SHALL return CONFLICT with `reason: "heading-moved"`.
- [ ] WHEN a rename targets an occupied path, or a file appears at a create's path after the concurrency check, THE SYSTEM SHALL return CONFLICT with `reason: "already-exists"`.
- [ ] WHEN a create (write without `expectedModified`) targets an existing path, THE SYSTEM SHALL return CONFLICT with `reason: "modified-required"` and a hint that also names the create intent (deviation 2026-12-09).
- [ ] THE SYSTEM SHALL serialize non-CONFLICT errors exactly as before (no `reason` key) and keep `code` and `message` on CONFLICT unchanged.

**Hint (PRD Feature 2)**
- [ ] WHEN a CONFLICT is returned, THE SYSTEM SHALL attach exactly one conflict hint whose text matches the reason per the table in "Example: hint per reason".

**Audit (PRD Feature 3)**
- [ ] WHEN kado-read, kado-write, kado-delete or kado-rename fails after the permission chain allowed it, and audit logging is enabled, THE SYSTEM SHALL write one entry with `decision: "failed"`, `code`, and (for CONFLICT) `reason`, and no content.
- [ ] THE SYSTEM SHALL keep allowed and denied entries unchanged and write no entry when audit logging is disabled.

**Docs (PRD Feature 4)**
- [ ] THE SYSTEM's API reference SHALL list all reason values with cause and recovery; the audit-log docs SHALL describe `failed`, `code`, `reason` and match actual behaviour.

## Risks and Technical Debt

### Known Technical Issues
- The audit log file is readable through kado-read by keys whose scope covers `logs/**` (existing; out of scope — candidate issue).
- `docs/how-it-works.md` audit table drifted from code (`operation` holds the data type; `query`, `durationMs`, `permittedCount`, `bodyTouched`, `mode` missing) — fixed alongside F4 since the section is rewritten anyway.

### Technical Debt
- Rename TIMEOUT remains audited as `denied`/`timeout` (ADR-3).
- `AuditLogger.doFlush` retry-prepend effectively never fires (deps swallow errors) — unrelated, not touched.

### Implementation Gotchas
- `test/__mocks__` / tests that build `CoreError` literals with `code: 'CONFLICT'` must add a reason or `typecheck:test` fails (memory: build does not typecheck tests).
- `tools.test.ts` mocks `getFileMtime → undefined`; test the guard reasons through the real guard with numeric mtimes (memory: mocked getFileMtime hides concurrency bugs).
- Rename's `already-exists` is raised at two call sites (pre-check and race) through one factory — test both.
- Do not use `as` casts to adapter classes; narrow via `instanceof` or duck typing (obsidianmd lint).

## Glossary

### Domain Terms

| Term | Definition | Context |
|------|------------|---------|
| Guarded write | A write that sends `expectedModified` from a prior read | Optimistic concurrency |
| Dirty editor | A note open in Obsidian whose editor buffer differs from the saved file | editor-unsaved reason |
| Post-gate failure | A request the permission chain allowed that still failed | What `failed` audits |

### Technical Terms

| Term | Definition | Context |
|------|------------|---------|
| CoreError | Kado's internal error object `{code, message, gate?, reason?}` | src/types/canonical.ts |
| Hint | `{do?, with?, why}` next-step suggestion in `_hints` | src/mcp/hints.ts |
| NDJSON | One JSON object per line | Audit log format |

### API/Interface Terms

| Term | Definition | Context |
|------|------------|---------|
| `reason` | Machine-readable cause of a CONFLICT, one of five values | MCP error body, audit entry |
| `decision: "failed"` | Audit outcome for post-gate failures | Audit log |
