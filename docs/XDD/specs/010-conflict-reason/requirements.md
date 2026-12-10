---
title: "Tell CONFLICT causes apart: a structured reason, matching hints, and audited failures"
status: approved
version: "1.0"
---

# Product Requirements Document

## Validation Checklist

### CRITICAL GATES (Must Pass)

- [x] All required sections are complete
- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Problem statement is specific and measurable
- [x] Every feature has testable acceptance criteria (Gherkin format)
- [x] No contradictions between sections

### QUALITY CHECKS (Should Pass)

- [x] Problem is validated by evidence (not assumptions)
- [x] Context → Problem → Solution flow makes sense
- [x] Every persona has at least one user journey
- [x] All MoSCoW categories addressed (Must/Should/Could/Won't)
- [x] Every metric has corresponding tracking events
- [x] No feature redundancy (check for duplicates)
- [x] No technical implementation details included
- [x] A new team member could understand this PRD

---

## Product Overview

### Vision
When Kado refuses a change with `CONFLICT`, the AI client knows *why* and *what fixes it* without guessing from message text, and the vault owner can see every refused or failed request in the audit log.

### Problem Statement
Kado answers `CONFLICT` for five different causes with one code and one hint ("the file changed since your last read — re-read and retry"):

| Cause | What actually fixes it |
|---|---|
| The note changed since the client read it (stale "modified" value) | re-read, retry |
| An update of an existing file came without the "modified" value from a read | read first, then retry with it |
| The note is open in Obsidian with unsaved edits | the **user** saves or closes the note; a re-read does not help |
| A heading the client targets moved since it was indexed | re-read, retry |
| The target path is already taken (create, rename target) | pick another path, or update instead of create |

Evidence (Tomo spec 045 live walk, 2026-11-13): an `update-time-on-edit` plugin kept an open note dirty. Every guarded write was refused, a minute apart, each after a fresh re-read, because the hint sent Tomo into a re-read loop that can never succeed. The refusals were not in the audit log either, so the cause took a developer-console session to find. Tomo now classifies the cause by matching message substrings — fragile: any rewording on Kado's side silently degrades it to "unknown".

Today the audit log records only permission-gate decisions. Any request that passes the gates and then fails (CONFLICT, not found, invalid input, internal error) leaves no trace there, although the user docs (`docs/how-it-works.md`) state that such failures are recorded.

### Value Proposition
- AI clients branch on a stable, documented reason instead of parsing prose, and get a next step that works for that cause (no futile retry loops, the user is asked to save when that is the fix).
- Vault owners can answer "why did the agent's write not land?" from the audit log alone.
- The change is additive: existing clients that read only `code` and `message` keep working unchanged.

## User Personas

### Primary Persona: AI client developer (e.g. the Tomo maintainer)
- **Demographics:** Developer of an MCP client or agent workflow that writes to an Obsidian vault through Kado; high technical expertise.
- **Goals:** Automated write workflows that recover on their own when recovery is possible, and that stop and ask the human when only the human can resolve the situation.
- **Pain Points:** One error code with one generic hint for five situations; must parse message text to tell them apart; gets stuck in re-read loops on the unsaved-editor case.

### Secondary Personas
**Vault owner (Kado user)**
- **Demographics:** Obsidian user who connects one or more AI agents to their vault through Kado; moderate technical expertise, comfortable opening a log file.
- **Goals:** Trust and oversee what agents do in the vault; diagnose why an agent's change did not land.
- **Pain Points:** Refused and failed requests do not appear in the audit log; diagnosing them needs the developer console.

## User Journey Maps

### Primary User Journey: Client recovers from a refused write
1. **Awareness:** A guarded write comes back as `CONFLICT`.
2. **Consideration:** The client reads the machine-readable reason instead of the message text.
3. **Adoption:** The client developer switches from substring matching to the reason field once the release that ships it is announced.
4. **Usage:** Per reason the client follows the matching hint — re-read and retry; read first; ask the user to save or close the note; choose another path.
5. **Retention:** No futile retry loops; fewer stuck automated runs; the human is involved only when needed.

### Secondary User Journeys
**Vault owner diagnoses a failed agent request**
1. The owner notices an agent reported that a change did not land.
2. The owner opens the audit log (settings → "View audit log").
3. The owner finds the request marked as failed, with its error code and, for conflicts, the reason.
4. The owner acts (saves the open note, disables a plugin that keeps notes dirty, adjusts the agent).

## Feature Requirements

### Must Have Features

#### Feature 1: Structured conflict reason on every CONFLICT
- **User Story:** As an AI client developer, I want every `CONFLICT` response to carry a stable machine-readable reason so that my client can branch on the cause without parsing message text.
- **Acceptance Criteria:**
  - [ ] Given a client read a note and the note changed afterwards, When the client writes, deletes or renames it with the old "modified" value, Then the response has code `CONFLICT` and reason `modified-mismatch`
  - [ ] Given an existing note, When the client updates it without a "modified" value, Then the response has code `CONFLICT` and reason `modified-required`
  - [ ] Given the target note is open in Obsidian with unsaved edits, When the client writes to it in any note write mode (full or partial), Then the response has code `CONFLICT` and reason `editor-unsaved`, and the note is unchanged
  - [ ] Given a heading-targeted write whose heading moved since it was indexed, When the client writes, Then the response has code `CONFLICT` and reason `heading-moved`
  - [ ] Given the target path already holds a file, When the client renames something onto it, or the file appears while a create is in progress, Then the response has code `CONFLICT` and reason `already-exists`
  - [ ] Given the target path already holds a file, When the client sends a create (a write without a "modified" value), Then the response has code `CONFLICT` and reason `modified-required`, because a create and an update without a "modified" value cannot be told apart (deviation 2026-12-09)
  - [ ] Given any of the above, When the client reads only `code` and `message`, Then both are present with the same meaning as before this change

#### Feature 2: Cause-specific next-step hint
- **User Story:** As an AI client developer, I want the hint attached to a conflict to describe the step that actually resolves that cause so that my client (or the model driving it) does not retry blindly.
- **Acceptance Criteria:**
  - [ ] Given reason `editor-unsaved`, When the response is returned, Then the hint tells the client to ask the user to save or close the note and then retry, and states that re-reading alone does not help
  - [ ] Given reason `modified-mismatch` or `heading-moved`, When the response is returned, Then the hint tells the client to re-read and retry with the new "modified" value
  - [ ] Given reason `modified-required`, When the response is returned, Then the hint tells the client to read the file first and pass its "modified" value
  - [ ] Given reason `already-exists`, When the response is returned, Then the hint tells the client to choose another path or update the existing file instead
  - [ ] Given any conflict reason, When the response is returned, Then exactly one conflict hint is attached (no generic hint alongside a specific one)

#### Feature 3: Failed requests in the audit log
- **User Story:** As a vault owner, I want requests that passed the permission checks but then failed to appear in the audit log so that I can see why an agent's change did not land.
- **Acceptance Criteria:**
  - [ ] Given audit logging is enabled, When a read, write, delete or rename passes the permission checks and then fails, Then one audit entry is written, marked as failed, with the error code
  - [ ] Given such a failure is a conflict, When the entry is written, Then it also carries the conflict reason
  - [ ] Given any audited failure, When the entry is written, Then it contains metadata only (who, operation, path, outcome, code, reason) and never note content
  - [ ] Given a request denied by a permission gate, When the entry is written, Then it stays marked as denied with the gate, exactly as today
  - [ ] Given a successful request, When the entry is written, Then it is unchanged from today (no code or reason fields)
  - [ ] Given audit logging is disabled, When a request fails, Then no audit entry is written

#### Feature 4: Documented contract
- **User Story:** As an AI client developer, I want the reason field, its values and their meaning documented so that I can build against it and know from which version it is available.
- **Acceptance Criteria:**
  - [ ] Given the API reference, When a developer looks up `CONFLICT`, Then every reason value, its cause and its recovery step are listed, including the unsaved-editor case
  - [ ] Given the audit log documentation, When an owner reads it, Then the failed outcome and its code and reason fields are described, and the statement about which requests are recorded matches the behaviour
  - [ ] Given the release ships, When it is published, Then the Tomo handoff is answered with the field name, the values and the version

### Should Have Features
- Tool descriptions that the AI model sees mention that a conflict comes with a reason (so a model, not just a client program, is steered by it).

### Could Have Features
- None for this phase.

### Won't Have (This Phase)
- A new top-level error code (e.g. `EDITOR_DIRTY`): the code stays `CONFLICT` so existing clients are unaffected.
- Reasons for error codes other than `CONFLICT`.
- Auditing requests that never reach the permission checks (missing key, malformed input rejected before the checks, rate-limited requests).
- Auditing failures of the search, graph, open-notes and other vault-wide tools.
- Excluding the audit log file from vault reads by keys whose scope covers it (existing exposure, separate issue).
- Changing the in-Obsidian notice shown to the user for the unsaved-editor case.

## Detailed Feature Specifications

### Feature: Structured conflict reason on every CONFLICT
**Description:** Every `CONFLICT` response names exactly one of five reasons. The reason is decided at the place the conflict is detected and travels unchanged to the client, the hint and the audit log.

**User Flow:**
1. Client sends a guarded write, delete or rename.
2. System detects a conflict, refuses the change, and returns code `CONFLICT`, a human-readable message, the reason, and a hint matching the reason.
3. Client branches on the reason: retries automatically (`modified-mismatch`, `heading-moved`, `modified-required`), asks the user (`editor-unsaved`), or changes its plan (`already-exists`).

**Business Rules:**
- Rule 1: Every `CONFLICT` carries exactly one reason; non-conflict errors carry none.
- Rule 2: The reason values are a closed, documented set: `modified-mismatch`, `modified-required`, `editor-unsaved`, `heading-moved`, `already-exists`. Adding a value later is an additive change; renaming or removing one is breaking.
- Rule 3: When a write meets more than one cause, the reason names the first check that refused it, in the order the checks run today (stale or missing "modified" value before the unsaved-editor check before the heading check).
- Rule 4: The refused change is never partly applied, whatever the reason.

**Edge Cases:**
- Client sends a "modified" value but the file has been deleted meanwhile → `CONFLICT` with `modified-mismatch` (unchanged behaviour); the re-read then reports that the file is gone.
- Editor shows the same content in a reformatted way (frontmatter re-serialized only) → not a conflict (unchanged behaviour).
- Frontmatter or inline-field writes on a note open with unsaved edits → not refused with `editor-unsaved` (unchanged behaviour; Obsidian merges these).
- Rename whose target appears between the check and the move → `CONFLICT` with `already-exists`.
- Create on a path that already exists → `CONFLICT` with `modified-required` (the request is indistinguishable from an update that omitted the "modified" value); its hint also covers the create intent. `already-exists` for a create only occurs when the file appears after the check.

## Success Metrics

### Key Performance Indicators
- **Adoption:** Tomo switches from message-substring classification to the reason field within one Tomo release after the Kado release.
- **Engagement:** 100% of `CONFLICT` responses carry a reason (verified by tests per cause).
- **Quality:** Zero conflicts classified as "unknown" by Tomo after the switch; no client-visible change for clients reading only `code` and `message` (existing tests unchanged in their assertions).
- **Business Impact:** Unsaved-editor conflicts no longer cause automated retry loops; owners can diagnose failed agent requests from the audit log without the developer console.

### Tracking Requirements

| Event | Properties | Purpose |
|-------|------------|---------|
| Audited failed request | key, operation, path, outcome = failed, error code, conflict reason | Owners see refused/failed requests; measures how often each conflict cause occurs |
| Debug log line on failure (existing) | tool, code, reason | Developer diagnosis with verbose logging on |

---

## Constraints and Assumptions

### Constraints
- Additive only: the code `CONFLICT`, the `message` text's role, the existing response fields and existing audit entries keep their meaning.
- Audit entries hold metadata only, never content (existing rule).
- Kado's disclosure rules for client responses stay as they are; the audit log is local to the vault.
- Ships as a minor release (new feature, no breaking change).

### Assumptions
- Tomo (and other clients) ignore unknown response fields, as `_hints` and `bodyTouched` rollouts showed.
- Tools that parse the audit log tolerate a new outcome value and new optional fields.
- The five causes found in the current code are all the conflict causes.

## Risks and Mitigations

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| An audit-log reader treats any value other than allowed/denied as an error | Low | Low | Document the new outcome value; fields are additive; note in release notes |
| A future conflict cause is added without a reason | Medium | Medium | Make a reason mandatory wherever a conflict is created, enforced by tests |
| Audit log grows faster (failures now recorded) | Low | Low | Failures are rare compared to successes; rotation already applies |
| Clients keep matching message text and break on rewording | Low | Medium | Document the reason as the stable contract; message wording stays as is in this change |

## Open Questions

- [x] Which causes get a reason? → all five (Decisions Log 2026-12-09)
- [x] How far does auditing go? → all post-gate failures of read, write, delete, rename (Decisions Log 2026-12-09)
- [x] How is a failure marked in the audit log? → a new "failed" outcome plus code and reason (Decisions Log 2026-12-09)

---

## Supporting Research

### Competitive Analysis
HTTP and REST practice separate "precondition failed" (stale version, 412) from "conflict with current state" (409) and commonly add a machine-readable sub-type (RFC 9457 problem details, `type` field) next to the human message. A stable sub-reason next to a stable code follows that practice without changing Kado's code set.

### User Research
Tomo spec 045 live walk (2026-11-13, PR MMoMM-org/miyo-tomo#257, defect 5): repeated refusals of guarded writes caused by an unsaved editor buffer; diagnosis required comparing the editor buffer with the cached file in the developer console. Tomo's current workaround (`review-instructions.py` 0.2.5, `_conflict_reason`) classifies by message substring into `open-unsaved` / `changed-since-read` / `unknown`.

### Market Data
Not applicable (internal MiYo integration).
