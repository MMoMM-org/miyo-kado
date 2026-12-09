---
title: "Tell CONFLICT causes apart: a structured reason, matching hints, and audited failures"
status: draft
version: "1.0"
---

# Implementation Plan

## Validation Checklist

### CRITICAL GATES (Must Pass)

- [x] All `[NEEDS CLARIFICATION: ...]` markers have been addressed
- [x] All specification file paths are correct and exist
- [x] Each phase follows TDD: Prime → Test → Implement → Validate
- [x] Every task has verifiable success criteria
- [x] A developer could follow this plan independently

### QUALITY CHECKS (Should Pass)

- [x] Context priming section is complete
- [x] All implementation phases are defined with linked phase files
- [x] Dependencies between phases are clear (no circular dependencies)
- [x] Parallel work is properly tagged with `[parallel: true]` — none: tasks share files and one working tree (memory: parallel implementers race on commits)
- [x] Activity hints provided for specialist selection `[activity: type]`
- [x] Every phase references relevant SDD sections
- [x] Every test references PRD acceptance criteria
- [x] Integration & E2E tests defined in final phase
- [x] Project commands match actual project setup

---

## Specification Compliance Guidelines

### How to Ensure Specification Adherence

1. **Before Each Phase**: Complete the Pre-Implementation Specification Gate
2. **During Implementation**: Reference specific SDD sections in each task
3. **After Each Task**: Run Specification Compliance checks
4. **Phase Completion**: Verify all specification requirements are met

### Deviation Protocol

When implementation requires changes from the specification:
1. Document the deviation with clear rationale
2. Obtain approval before proceeding
3. Update SDD when the deviation improves the design
4. Record all deviations in this plan for traceability

## Metadata Reference

- `[parallel: true]` - Tasks that can run concurrently
- `[component: component-name]` - For multi-component features
- `[ref: document/section; lines: 1, 2-3]` - Links to specifications, patterns, or interfaces and (if applicable) line(s)
- `[activity: type]` - Activity hint for specialist agent selection
- `[model: routine|hard|frontier]` - Overrides the spec's model tier for this task

### Success Criteria

**Validate** = Process verification ("did we follow TDD?")
**Success** = Outcome verification ("does it work correctly?")

PRD acceptance criteria are referenced as `PRD/F<feature>.<n>` — feature number and the criterion's position in that feature's list in requirements.md.

---

## Context Priming

*GATE: Read all files in this section before starting any implementation.*

**Specification**:

- `docs/XDD/specs/010-conflict-reason/requirements.md` - Product Requirements
- `docs/XDD/specs/010-conflict-reason/solution.md` - Solution Design
- `_inbox/from-tomo/2026-11-13_tomo-to-kado_distinguish-the-two-conflict-causes.md` - Originating request

**Key Design Decisions**:

- **ADR-1**: CoreError union — `code: 'CONFLICT'` requires `reason: ConflictReason`; other codes cannot carry one. The compiler finds every producer.
- **ADR-2**: `toCoreError` in `src/mcp/tool-support.ts` replaces four duplicated catch-block conversions; a CONFLICT without a valid reason fails closed to INTERNAL_ERROR.
- **ADR-3**: `logFailed` in `src/mcp/tool-logging.ts`; `AuditEntry.decision` gains `'failed'` with optional `code`/`reason`; no status-bar animation; rename TIMEOUT unchanged.
- **ADR-4**: top-level `reason` on the wire, only on CONFLICT; one hint per reason; `editor-unsaved` and `already-exists` hints are advisory.

**Implementation Context**:

```bash
# Testing
npm test                    # vitest (unit + integration under test/)
npm run typecheck:test      # typecheck test files (build does NOT cover tests)

# Quality
npm run lint               # ESLint incl. obsidianmd rules
npm run build              # tsc on src/ + esbuild

# Full validation
npm run build && npm run typecheck:test && npm test && npm run lint
```

---

## Implementation Phases

Each phase is defined in a separate file. Tasks follow red-green-refactor: **Prime** (understand context), **Test** (red), **Implement** (green), **Validate** (refactor + verify).

> **Tracking Principle**: Track logical units that produce verifiable outcomes. The TDD cycle is the method, not separate tracked items.

- [ ] [Phase 1: Conflict reasons at the source](phase-1.md)
- [ ] [Phase 2: Reason on the wire and matching hints](phase-2.md)
- [ ] [Phase 3: Audited failures](phase-3.md)
- [ ] [Phase 4: Docs, integration and live validation](phase-4.md)

---

## Plan Verification

Before this plan is ready for implementation, verify:

| Criterion | Status |
|-----------|--------|
| A developer can follow this plan without additional clarification | ✅ |
| Every task produces a verifiable deliverable | ✅ |
| All PRD acceptance criteria map to specific tasks | ✅ |
| All SDD components have implementation tasks | ✅ |
| Dependencies are explicit with no circular references | ✅ |
| Parallel opportunities are marked with `[parallel: true]` | ✅ (none, by design) |
| Each task has specification references `[ref: ...]` | ✅ |
| Project commands in Context Priming are accurate | ✅ |
| All phase files exist and are linked from this manifest as `[Phase N: Title](phase-N.md)` | ✅ |

**PRD criterion → task map:** F1.1–F1.2 → T1.2; F1.3–F1.5 → T1.3; F1.6 → T2.1; F1 (reason survives throw) → T1.4; F2.1–F2.5 → T2.2; F3.1–F3.6 → T3.1, T3.2; F4.1–F4.2 → T4.2; F4.3 → T4.4; Should-have (tool descriptions) → T2.3; end-to-end per reason → T4.1, T4.3.
