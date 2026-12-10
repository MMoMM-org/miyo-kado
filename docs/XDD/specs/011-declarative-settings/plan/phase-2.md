---
title: "Phase 2: Definition builders"
status: completed
version: "1.0"
phase: 2
---

# Phase 2: Definition builders

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Building Block View]` — components and directory map
- `[ref: SDD/Complex Logic]` — visibility/disabled predicates
- `[ref: SDD/User Interface & UX]` — order, headings, aliases, key list
- `[ref: SDD/Implementation Gotchas]`
- `[ref: SDD/Architecture Decisions; ADR-2, ADR-3, ADR-5]`
- `research.md` — every row to port, per tab

**Key Decisions**:
- Builders are functions returning `SettingDefinitionItem[]`; they take a context object (config getter, bindings, host actions, `update`, `refreshDomState`) so they are testable without the tab.
- Custom editors are reused unchanged inside `render` rows; every render returns a cleanup or `undefined`.
- The old tab is still the one registered; builders are tested in isolation.

**Dependencies**:
- Phase 1 (types, mock helper, key ref, bindings).

---

## Tasks

Builds every part of the new definition tree, one area per task, each fully tested against the inventory.

- [x] **T2.1 Header and general definitions** `[activity: frontend-ui]`

  1. Prime: `src/settings/HeaderSection.ts`, `src/settings/tabs/GeneralTab.ts`, `RenameRiskModal`, `ImportConfigModal`, `config-portability`; Hashi `src/settings/rows.ts`/`definitions.ts` `[ref: SDD/User Interface & UX; SDD/Complex Logic]`
  2. Test (RED), on `definitions/header.ts` and `definitions/general.ts`:
     - header is a render row with a `name`, `searchable:false`, hides the row info area, renders `HeaderSection` content `[ref: PRD/F1.3, F2.1]`
     - headingless general rows (Status, Enable) come first, then groups with exactly the headings Server, API keys, Rename, Audit logging, Developer, Backup & restore (no heading contains "settings", "General" or "Kado") `[ref: PRD/F2.1, F2.2]`
     - each row of the inventory exists with its name, control type, binding key and predicates: bind address `visible` public & stopped; connection type/port `disabled` while running; rename info/opt-in/timeout predicates on `alwaysUpdateLinks` and the opt-in; View audit log `visible: audit.enabled` `[ref: PRD/F3.1, F5.1]`
     - audit log directory is a `folder` control with validation `[ref: PRD/F3.2]`
     - rename opt-in turning on opens `RenameRiskModal`; confirm sets both flags; cancel leaves it off; `set('renameWhenLinkUpdateOff', true)` is called only after confirm (the binding also sets `renameWarningAcknowledged`) `[ref: PRD/F3.5]`
     - number controls for audit max size (MB) and rename timeout (s) use `min: 1, step: 1` so a fractional value cannot read back as 0 (Phase 1 drift check)
     - export action downloads; import action runs parse → `ImportConfigModal` → apply → `plugin.settings` reassigned to the new config → save → server restart if general changed → status bar sync → `update()` → Notice `[ref: PRD/F3.5, F5.2]`
     - aliases per SDD UX list on the groups/rows `[ref: PRD/F1.2]`
  3. Implement: `src/settings/definitions/header.ts`, `src/settings/definitions/general.ts` (API keys group delegates to T2.3's builder)
  4. Validate: scoped tests, full validation command
  5. Success: General content parity + defects 4 and 5 fixed `[ref: SDD/Acceptance Criteria; F2, F3, F5]`

- [x] **T2.2 Global security page** `[activity: frontend-ui]`

  1. Prime: `src/settings/tabs/GlobalSecurityTab.ts`, `components/OpenNotesSection.ts`, `PathEntry.ts`, `TagEntry.ts`, `TagRulesSection.ts`, `PermissionMatrix.ts`; their existing tests `[ref: SDD/Architecture Decisions; ADR-3]`
  2. Test (RED), on `definitions/security.ts`:
     - page "Global security" with aliases; items in today's order: Access mode, blacklist warning, Open notes, Paths, Tag rules, Search tags `[ref: PRD/F2.4]`
     - access mode is a toggle bound to `security.listMode`; open-notes toggles bound and worded by list mode × scope `[ref: PRD/F3.1]`
     - paths/tag rules/search tags render rows reuse the components; add/remove saves and calls `update()`; edits save without `update()` `[ref: PRD/F3.1, F3.3]`
     - page `status` is `'warning'` in blacklist mode with no rules, inline warning row visible under the same condition (Should)
     - render rows return cleanup/undefined, never the Setting
     - note (T2.1): pages/lists have no `aliases` field in the 1.16 typings — put the SDD aliases on rows inside the page/list; reuse `DefinitionContext` and `test/settings/definitions/context-fixture.ts`
  3. Implement: `src/settings/definitions/security.ts`
  4. Validate: scoped tests, full validation command
  5. Success: Global security parity `[ref: SDD/Acceptance Criteria; F3]`

- [x] **T2.3 API key list and per-key pages** `[activity: frontend-ui]`

  1. Prime: `src/settings/tabs/ApiKeyTab.ts` (incl. `ConfirmModal`), `ConfigManager.generateApiKey`, `findMostSpecificEntry`, `VaultFolderModal`; SDD per-key example with traced walkthrough `[ref: SDD/Implementation Examples; ADR-2, ADR-5]`
  2. Test (RED), on `definitions/api-key.ts`:
     - API keys `list` with `addItem` "Create API key" and `emptyState`; create → key with ref, save, status bar sync, Notice "… open it below to set permissions", `update()` `[ref: PRD/F4.5]`
     - one page per key, `id = ref`, name = label or "Unnamed key", `displayValue` "Disabled" when off; two keys with the same label stay distinct `[ref: PRD/F2.4, F4.3]`
     - key page rows: name (commit on blur/Enter, then `update()`, page id unchanged), secret display + Copy (render, timer cleaned up), Regenerate (ConfirmModal → id changes, ref and page id unchanged), Enabled toggle `key:<ref>.enabled`, access mode, open notes, paths (picker restricted to global prefixes, matrix capped by the global path), tag rules, search tags (limited to global tags), Delete (ConfirmModal → removed, save, status bar sync, `update()`) `[ref: PRD/F4.1–F4.6, F3.5]`
     - no definition `name`/`desc`/`aliases`/`id` contains any key secret `[ref: SDD/Quality Requirements]`
     - a disabled key shows "(disabled)" in the Permission test key dropdown (unchanged)
     - per-key paths/tags via `scope-lists.ts` with a per-key `ListScope` (ceiling via `findMostSpecificEntry` with trailing slash, `folderPrefixes`, `availableTags`, `idPrefix`, aliases); keep old key-tab parity: key path shown read-only (no free text outside global prefixes), "Add path"/"Add search tag" open the restricted picker first, duplicates blocked, Notice when no global paths/tags exist — add the needed `ListScope` hooks (e.g. `readOnlyPath`, `addItem` override) with tests (T2.2 refactor notes)
  3. Implement: `src/settings/definitions/api-key.ts`; move `ConfirmModal` to `src/settings/components/ConfirmModal.ts` and build its Confirm button with `ButtonComponent.setDestructive()` instead of a plain `<button cls: 'mod-warning'>` (T1.1 review)
  4. Validate: scoped tests, full validation command
  5. Success: defects 1, 2, 3 fixed; key management parity `[ref: SDD/Acceptance Criteria; F4]`

- [x] **T2.4 Permission test page** `[activity: frontend-ui]`

  1. Prime: `src/settings/tabs/DryRunTab.ts` (`DryRunState`, `rerender`, `recompute`), `SettingPage` type `[ref: SDD/Architecture Decisions; ADR-3]`
  2. Test (RED), on `pages/PermissionTestPage.ts`:
     - page definition "Permission test" (aliases) whose factory returns a `SettingPage`; `display()` renders the form into `containerEl`; `hide()` cleans up suggesters `[ref: PRD/F2.4]`
     - state entered, page hidden and displayed again (new instance from the factory, same `DryRunState`) → same values and result `[ref: PRD/F3.4]`
     - no keys → "Create an API key first…" `[ref: PRD/Detailed spec edge cases]`
     - first UI tests for the form: operation change rebuilds fields, other inputs keep focus (result rebuilt in place)
     - the key dropdown uses `key.ref` as option value instead of the secret `key.id` (found in T2.3; ADR-2 keeps secrets out of the DOM); `DryRunState` stores the ref
  3. Implement: `src/settings/pages/PermissionTestPage.ts` reusing the DryRun renderer
  4. Validate: scoped tests, full validation command
  5. Success: Permission test parity with persistent state `[ref: SDD/Acceptance Criteria; F3]`

- [x] **T2.5 Phase Validation** `[activity: validate]`

  - Full validation command green; old tab still registered, behaviour unchanged (ConfirmModal moved; Permission test dropdown uses refs). Commit: `feat(settings): build the declarative settings definitions`.
