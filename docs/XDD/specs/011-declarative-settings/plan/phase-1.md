---
title: "Phase 1: Foundations"
status: in_progress
version: "1.0"
phase: 1
---

# Phase 1: Foundations

## Phase Context

**GATE**: Read all referenced files before starting this phase.

**Specification References**:
- `[ref: SDD/Constraints]` — Obsidian ≥ 1.14.0, typings obsidian@1.16.0
- `[ref: SDD/Data Storage Changes]` — `ApiKeyConfig.ref`
- `[ref: SDD/Internal API Changes]` — `SettingsBindings` keys and conversions
- `[ref: SDD/Implementation Examples]` — binding with side effect (traced walkthrough)
- `[ref: SDD/Architecture Decisions; ADR-1, ADR-2, ADR-4, ADR-6]`
- `research.md` — inventory of every setting (keys, validation, effects)

**Key Decisions**:
- The old tab keeps working through this phase; nothing here is wired into the UI yet (cut-over is Phase 3).
- `SettingsBindings` reaches the plugin through a narrow host interface so it is testable without Obsidian.

**Dependencies**:
- None. T1.1 first (types); T1.2 before T1.3 (`key:<ref>` bindings need the ref).

---

## Tasks

Puts the typings, the test harness, the key identity, the single write path and the icon in place, all DOM-free.

- [x] **T1.1 Obsidian 1.16 typings and version floor** `[activity: build-tooling]`

  1. Prime: `package.json` (peerDependency only), `package-lock.json`, `manifest.json`, `versions.json`, `research.md` "Typings bump 1.12.3 → 1.16.0" `[ref: SDD/Constraints; CON-1]`
  2. Test: `npm run build` and `npm run typecheck:test` compile against the new typings; lint reports no new `no-deprecated` warning for `setWarning` (replaced)
  3. Implement: add `obsidian@1.16.0` as devDependency (keep/raise the peer range accordingly), update the lockfile (codemirror/moment peers as required); `manifest.json` `minAppVersion` 1.14.0; `ButtonComponent.setWarning` → `setDestructive()` at the 3 call sites; `versions.json` entry is added by the release (note in PR) — check how semantic-release updates it and do the same. Keep `obsidianmd/settings-tab/prefer-setting-definitions` off until T3.2
  4. Validate: full validation command green
  5. Success: PRD F1.4 (declared minimum app version) `[ref: PRD/F1.4]`

- [x] **T1.2 Declarative tab surface in the Obsidian mock** `[activity: test-infrastructure]`

  1. Prime: `test/__mocks__/obsidian.ts` (Setting ~L197, PluginSettingTab ~L314); 1.16 types for `SettingTab`, `PluginSettingTab`, `SettingPage`, `addIcon`; Hashi `test/__mocks__/obsidian.ts` on `feat/declarative-settings` `[ref: SDD/Architecture Decisions; ADR-6]`
  2. Test: a mock tab exposes `icon`, `update` and `refreshDomState` as spies; default `getControlValue`/`setControlValue` read/write `plugin.settings[key]`; `SettingPage` base class with `containerEl`/`display`/`hide`; `addIcon` exported as a spy; `Setting` exposes `nameEl`/`descEl`/`infoEl`/`controlEl` and `setName`/`setDesc` replace text; existing suites still pass (the old `display()` stays in the mock until T3.2)
  3. Implement: extend the mock; add a small test helper `test/settings/definition-tree.ts` (find item by name/id/heading, walk groups/pages/lists, run a `render` row into a sandbox and return its cleanup)
  4. Validate: `npm test`, `npm run typecheck:test` green
  5. Success: later tasks can build definitions and assert on them without Obsidian's real UI `[ref: SDD/Architecture Decisions; ADR-6]`

- [x] **T1.3 Stable non-secret key ref** `[activity: domain-modeling]`

  1. Prime: `src/types/canonical.ts` (`ApiKeyConfig`, `createDefaultApiKeyConfig`), `src/core/config-normalize.ts`, `src/core/config-manager.ts` (`generateApiKey`), `src/core/config-portability.ts` (`exportConfig`, `parseImport`, `applyImport`) `[ref: SDD/Data Storage Changes; ADR-2]`
  2. Test (RED): new keys get a ref matching `^k_[0-9a-z]{12}$`; load backfills missing refs and replaces duplicate refs, leaving other fields untouched; regenerate (id change) keeps the ref; export includes the ref; import keeps a non-colliding ref and regenerates a colliding one; a ref never equals or contains the secret; auth/gates do not read it
  3. Implement: add `ref` to the type and default factory; backfill in normalisation; generate in `generateApiKey`; portability handling
  4. Validate: scoped tests, then full validation command
  5. Success: PRD F4.1–F4.2 foundation (stable identity across regenerate/rename) `[ref: PRD/F4.1, F4.2]`

- [x] **T1.4 SettingsBindings and effects** `[activity: domain-modeling]`

  1. Prime: `research.md` inventory (General, Global security, API key rows), `src/settings/tabs/GeneralTab.ts` validation and side effects, `src/main.ts` (`saveSettings`, `syncServerStatusBar`, server start/stop), Hashi `src/settings/settingValues.ts` `[ref: SDD/Internal API Changes; SDD/Implementation Examples; ADR-1]`
  2. Test (RED), on `src/settings/bindings.ts` with a fake host:
     - every `BindingKey` reads the right config field, including conversions (`renameTimeoutSeconds` ↔ ms, `audit.maxSizeMb` ↔ bytes, listMode boolean ↔ 'whitelist'/'blacklist') `[ref: PRD/F3.1]`
     - validation per inventory: port integer 1–65535, rate limit ≥ 0, window ≥ 1, rename timeout > 0, max size > 0, retained ≥ 1, log directory without `..` or leading `/`; rejected values throw/return a message and leave config unchanged, no save `[ref: PRD/F3.2]`
     - effects: `server.enabled` → save, start/stop, status bar sync; `server.connectionType = local` forces host 127.0.0.1; audit/debug changes go through `saveSettings` (live apply); `key:<ref>.enabled` → save + status bar sync `[ref: PRD/F3.1, F4.3, F4.4]`
     - text/number keys never trigger a structural refresh (focus) `[ref: PRD/F3.3]`
     - unknown key or unknown ref → no write
  3. Implement: `src/settings/bindings.ts` (purpose comment; `SettingsHost` interface implemented by the plugin in Phase 3)
  4. Validate: scoped tests, full validation command
  5. Success: one owner for read/validate/write/effect `[ref: SDD/Acceptance Criteria; F3]`

- [ ] **T1.5 門 sidebar icon** `[activity: frontend-ui]`

  1. Prime: Hashi `src/settings/hashiIcon.ts` and `THIRD_PARTY_NOTICES.md` (branch `feat/declarative-settings`); `addIcon` contract (inner SVG, 0–100 box, `currentColor`) `[ref: SDD/Architecture Decisions; ADR-4]`
  2. Test (RED): `KADO_GATE_SVG` is a `<path>`-only fragment with `fill="currentColor" stroke="none"`, no `<text>`, `<script>` or external reference, coordinates within 0–100; `registerKadoIcon(spy)` calls the spy once with `'kado-gate'` and the SVG `[ref: PRD/F2.3]`
  3. Implement: get Noto Sans JP Regular (OFL) into the session scratchpad (never the repo); extract U+9580 with fontTools (RecordingPen through TransformPen: uniform scale into 4–96, centred, y flipped, one decimal, absolute commands); render back to verify the shape; `src/settings/kado-icon.ts` with attribution header; `THIRD_PARTY_NOTICES.md` at the repo root (OFL text verbatim, as Hashi). If a download host is not on the egress allowlist, stop and ask the user — no workaround
  4. Validate: scoped tests, full validation command; a PNG render of the path attached to the task report
  5. Success: PRD F2.3 icon asset ready `[ref: PRD/F2.3]`

- [ ] **T1.6 Phase Validation** `[activity: validate]`

  - Full validation command green; old settings tab unchanged in behaviour. Commit: `feat(settings): add declarative settings foundations`.
