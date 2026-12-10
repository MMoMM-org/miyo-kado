---
title: "Phase 3: Declarative tab cut-over"
status: in_progress
version: "1.0"
phase: 3
---

# Phase 3: Declarative tab cut-over

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Internal API Changes]` — `KadoSettingsTab` contract
- `[ref: SDD/Directory Map]` — files to modify/delete
- `[ref: SDD/Runtime View]` — primary flow and error handling
- `[ref: SDD/Architecture Decisions; ADR-1, ADR-5]`
- `[ref: SDD/Technical Debt]` — unused CSS

**Key Decisions**:
- One switch: the tab stops implementing `display()` and the hand-rolled tab bar in the same task; no fallback.
- `main.ts` implements `SettingsHost` for the bindings.

**Dependencies**:
- Phases 1 and 2.

---

## Tasks

Swaps the registered tab to the declarative shell and removes the old UI.

- [x] **T3.1 Declarative KadoSettingsTab** `[activity: frontend-ui]`

  1. Prime: `src/settings/SettingsTab.ts`, `src/main.ts` (tab registration L181-182, `onExternalSettingsChange` L271-274, `saveSettings`, `syncServerStatusBar`, `openKadoSettings`), Hashi `src/settings/SettingsTab.ts` `[ref: SDD/Internal API Changes; ADR-1, ADR-5]`
  2. Test (RED):
     - tab `icon === 'kado-gate'`; `registerKadoIcon` called in `onload` before `addSettingTab` `[ref: PRD/F2.3]`
     - `getSettingDefinitions()` returns header → general → groups → pages in SDD order; non-empty; no `display` override `[ref: PRD/F1.5, F2.1]`
     - `getControlValue`/`setControlValue` delegate to bindings; a rejected value surfaces its message and nothing is saved `[ref: PRD/F3.2]`
     - `onExternalSettingsChange` calls `tab.update()` (not `display()`) and the tab shows new values `[ref: PRD/F3.6]`
     - `DryRunState` lives on the tab and survives `update()` `[ref: PRD/F3.4]`
     - status bar click still opens Kado's settings
  3. Implement: rewrite `SettingsTab.ts` as the thin shell; `main.ts` implements `SettingsHost` (save, start/stop server, status bar sync, `isServerRunning`, `alwaysUpdateLinks`, settings reassignment on import); remove `onRedisplay`/`onSwitchTab`; `syncServerStatusBar` counts only enabled keys (`apiKeys.filter(k => k.enabled).length`, PRD F4.4 "switched off or on"; found in T1.4) with a test; `setControlValue` calls `update()` after keys in `KEYS_REQUIRING_UPDATE` (exported by definitions/general.ts, today `server.enabled`; union with `SECURITY_KEYS_REQUIRING_UPDATE` from definitions/security.ts, `security.listMode`, and `apiKeyRequiresUpdate(key)` from definitions/api-key.ts; the tab implements `DefinitionContext.createApiKey` via `ConfigManager.generateApiKey`, so the Status render row refreshes; T2.1) with a test; a rejected `set` shows its message as a Notice
  4. Validate: full validation command; `npm run build` then `rg -c 'Open Font License' build/main.js` ≥ 1 (the voluntary attribution survives once the icon is imported; T1.5 review — not a licence requirement, OFL-FAQ 1.1)
  5. Success: the declarative tab is the registered one `[ref: SDD/Acceptance Criteria; F1, F2, F3]`

- [x] **T3.2 Remove the old UI and re-enable lint** `[activity: frontend-ui]`

  1. Prime: `src/settings/tabs/GeneralTab.ts`, `GlobalSecurityTab.ts`, `ApiKeyTab.ts`; `styles.css` (tab bar, header, unused classes from `research.md`); `eslint.config.mts` L27-32; `test/settings.test.ts`, `test/settings/tabs/*.test.ts`, `test/settings/HeaderSection.test.ts` `[ref: SDD/Directory Map; SDD/Technical Debt]`
  2. Test: behaviour tests of the deleted tab files are already re-expressed in Phase 2 (check each old test has a counterpart; list the mapping in the task report); `test/settings.test.ts` rewritten against the definition tree; HeaderSection tests adapted to the row; a test asserts no `kado-tab` element/class is produced `[ref: PRD/F1.5]`
  3. Implement: delete the three old tab files and their tests; `DryRunTab.ts` keeps only what the page uses (split the result/verdict rendering into its own file, e.g. `DryRunResult.ts`; T2.4 review); remove `kado-tab-*`, `kado-hidden`, `kado-tab-content`, the container padding meant for the tab layout, and the already-unused classes; adapt header CSS to the row (hanko right, no double name); enable `obsidianmd/settings-tab/prefer-setting-definitions`; remove the old `display()` stub from the mock if unused; `deleteKey` in definitions/api-key.ts returns early for a key already removed (no needless save/sync; T2.3 review) with a test; `.kado-settings` container class is no longer set by the tab (T3.1) — drop or re-home its `padding` rule. T3.1 review notes (advisory): in `SettingsTab.ts` add a one-line comment on `SaveFailure` that `persist()` logs the wrapper (original in `.reason`); add `setControlValue` tests for an effect that throws after a successful save (e.g. `startServer` fails) and for `update()` after a failed save; drop the trailing `as SettingDefinitionItem[]` cast in `getSettingDefinitions` if the builder types allow it
  4. Validate: full validation command green with the rule on; stylelint clean
  5. Success: one render path left `[ref: SDD/Quality Requirements]`

- [ ] **T3.2b Move the Permission test form out of `tabs/`** `[activity: refactor]`

  1. Prime: `src/settings/tabs/DryRunTab.ts`, `src/settings/tabs/DryRunResult.ts`, their importers (`SettingsTab.ts`, `pages/PermissionTestPage.ts`, `test/settings/pages/PermissionTestPage.test.ts`) `[ref: SDD/Directory Map]`
  2. Test: existing suite unchanged in count and green (pure move; no behaviour change)
  3. Implement: `git mv` to `src/settings/pages/DryRunForm.ts` and `src/settings/pages/DryRunResult.ts` (owner decision at the Phase 3 boundary, 2026-12-10: no tabs remain); update imports and header comments; `src/settings/tabs/` removed
  4. Validate: full validation command
  5. Success: no `tabs/` directory left

- [ ] **T3.3 Phase Validation** `[activity: validate]`

  - Full validation command green; test count reported against the Phase 1 baseline with the old→new test mapping. Commit: `feat(settings): switch to declarative settings` (no `!`: raising minAppVersion is not a breaking change for MCP clients).
