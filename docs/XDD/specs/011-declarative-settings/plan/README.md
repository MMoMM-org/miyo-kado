---
title: "Declarative settings (ADR-032): searchable settings, MiYo layout, key-page fixes"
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

- `docs/XDD/specs/011-declarative-settings/requirements.md` - Product Requirements
- `docs/XDD/specs/011-declarative-settings/solution.md` - Solution Design
- `docs/XDD/specs/011-declarative-settings/research.md` - Inventory of every current setting, API contract summary, test/docs impact
- `_inbox/from-kokoro/2026-11-27_kokoro-to-kado_declarative-settings-adr-032.md` - Originating request (Kokoro ADR-032)
- Reference implementation: miyo-tomo-hashi branch `feat/declarative-settings`, spec 007 (read via `gh api repos/MMoMM-org/miyo-tomo-hashi/contents/<path>?ref=feat/declarative-settings`)

**Key Design Decisions**:

- **ADR-1**: `getControlValue`/`setControlValue` overridden; control keys are dot paths (`server.port`) or `key:<ref>.<field>`, resolved by `SettingsBindings` (validate → write → `saveSettings()` → effect from one table).
- **ADR-2**: new non-secret `ApiKeyConfig.ref` (backfilled on load, kept by export/import, regenerated on collision); key page `id = ref`.
- **ADR-3**: custom editors as named `render` rows reusing existing components; Permission test as an imperative `SettingPage` with `DryRunState` on the tab.
- **ADR-4**: 門 outline (U+9580) from Noto Sans JP Regular (OFL-1.1), Hashi's procedure; `addIcon('kado-gate', …)`; `THIRD_PARTY_NOTICES.md`.
- **ADR-5**: no `onRedisplay`/`onSwitchTab`; structural changes → `tab.update()`; visibility/disabled → `refreshDomState()`; `onExternalSettingsChange` → `update()`.
- **ADR-6**: tests on the definition tree and `SettingsBindings`; mock gains the declarative surface; live check on the host.

**Implementation Context**:

```bash
# Testing
npm test                    # vitest (jsdom, Obsidian mock)
npm run typecheck:test      # typecheck test files (build does NOT cover tests)

# Quality
npm run lint               # ESLint incl. obsidianmd rules + stylelint
npm run build              # tsc on src/ + esbuild

# Full validation
npm run build && npm run typecheck:test && npm test && npm run lint

# Live (host only, output to the gitignored live-test.log)
npm run test:live 2>&1 | tee live-test.log
```

---

## Implementation Phases

Each phase is defined in a separate file. Tasks follow red-green-refactor: **Prime** (understand context), **Test** (red), **Implement** (green), **Validate** (refactor + verify).

> **Tracking Principle**: Track logical units that produce verifiable outcomes. The TDD cycle is the method, not separate tracked items.

- [x] [Phase 1: Foundations](phase-1.md)
- [x] [Phase 2: Definition builders](phase-2.md)
- [x] [Phase 3: Declarative tab cut-over](phase-3.md)
- [x] [Phase 4: Docs, live validation and release](phase-4.md)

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
| Parallel opportunities are marked with `[parallel: true]` | ✅ (none, by design: one working tree) |
| Each task has specification references `[ref: ...]` | ✅ |
| Project commands in Context Priming are accurate | ✅ |
| All phase files exist and are linked from this manifest as `[Phase N: Title](phase-N.md)` | ✅ |

**PRD criterion → task map:** F1.1–F1.2 (search, aliases) → T2.1–T2.4, T4.2; F1.3 (header not searchable) → T2.1; F1.4 (min version) → T1.1; F1.5 (no tab bar) → T3.1, T3.2; F2.1–F2.2 (header, general, groups) → T2.1, T3.1; F2.3 (icon) → T1.4, T3.1; F2.4 (pages, key list) → T2.2–T2.4; F3.1–F3.2 (parity, invalid values) → T1.3, T2.1–T2.3; F3.3 (focus) → T1.3, T4.2; F3.4 (Permission test state) → T2.4; F3.5 (dialogs) → T2.1, T2.3; F3.6 (external change) → T3.1; F4.1–F4.6 (key fixes, create Notice, delete) → T1.2, T2.3; F5.1 (audit row) → T2.1; F5.2 (import consistent) → T2.1; F6.1–F6.2 (docs) → T4.1.
