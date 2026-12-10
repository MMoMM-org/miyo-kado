---
title: "Declarative settings (ADR-032)"
status: approved
version: "1.0"
---

# Solution Design Document

## Validation Checklist

### CRITICAL GATES (Must Pass)

- [x] All required sections are complete
- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Architecture pattern is clearly stated with rationale
- [x] **All architecture decisions confirmed by user** (ADR-1..6, 2026-12-10)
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
- [x] Implementation examples use actual schema column names (not pseudocode), verified against migration files
- [x] Complex queries include traced walkthroughs with example data showing how the logic evaluates

---

## Constraints

CON-1 Obsidian ≥ 1.14.0 (`minAppVersion`), typings `obsidian@1.16.0` as devDependency; TypeScript strict; desktop only; esbuild bundle; vitest + jsdom with the hand-written Obsidian mock (`test/__mocks__/obsidian.ts`).
CON-2 Obsidian developer guidelines and eslint-plugin-obsidianmd: no `display()` (rule `prefer-setting-definitions` re-enabled at level `error`; the preset only warns and `npm run lint` does not fail on warnings), no `display()` re-calls (`prefer-update-over-display`), sentence case, no heading containing "settings", "General" or the plugin name; `render` callbacks return a cleanup function or `undefined` (enforced by the 1.16 types); `getSettingDefinitions()` stays cheap (also used for search indexing).
CON-3 Security-relevant configuration: no change may widen access; the API key secret never appears in page ids, list rows, search text or logs; the stored config format stays backward compatible (only additive fields).
CON-4 Clean architecture as in the repo: UI in `src/settings/`, config logic in `src/core/`; files carry a short purpose comment.

## Implementation Context

### Required Context Sources

#### Documentation Context
```yaml
- doc: docs/XDD/specs/011-declarative-settings/requirements.md
  relevance: HIGH
  why: "Approved PRD — features F1–F6 and acceptance criteria"
- doc: docs/XDD/specs/011-declarative-settings/research.md
  relevance: HIGH
  why: "Inventory of every current setting, API contract summary, test/docs impact"
- doc: docs/ai/memory/troubleshooting.md
  relevance: MEDIUM
  why: "Hot-reload stale settings entry (main.ts onExternalSettingsChange)"
- url: https://raw.githubusercontent.com/obsidianmd/obsidian-developer-docs/main/en/Plugins/User%20interface/Settings.md
  relevance: HIGH
  why: "Declarative settings guidelines"
- url: https://raw.githubusercontent.com/obsidianmd/obsidian-developer-docs/main/en/Plugins/Guides/Migrate%20to%20declarative%20settings.md
  relevance: HIGH
  why: "Migration path A (minAppVersion ≥ 1.13, definitions only)"
- url: https://cdn.jsdelivr.net/npm/obsidian@1.16.0/obsidian.d.ts
  relevance: HIGH
  why: "Authoritative types: SettingTab, SettingDefinition*, SettingPage, addIcon"
- url: https://github.com/platers/obsidian-linter/blob/master/src/ui/settings.ts
  relevance: MEDIUM
  why: "Declarative-only reference (MIT, patterns only): dot-path get/setControlValue, list page"
```

#### Code Context
```yaml
- file: src/settings/SettingsTab.ts
  relevance: HIGH
  why: "Current tab shell (tab bar, onRedisplay, onSwitchTab, dryRunState) — replaced"
- file: src/settings/tabs/GeneralTab.ts
  relevance: HIGH
  why: "Every general row, validation and side effect to port"
- file: src/settings/tabs/GlobalSecurityTab.ts
  relevance: HIGH
  why: "Global security page content"
- file: src/settings/tabs/ApiKeyTab.ts
  relevance: HIGH
  why: "Per-key page content, ConfirmModal, regenerate/delete"
- file: src/settings/tabs/DryRunTab.ts (moved in T3.2b to src/settings/pages/DryRunForm.ts + DryRunResult.ts)
  relevance: HIGH
  why: "Permission test form + DryRunState, reused by the imperative page"
- file: src/settings/HeaderSection.ts
  relevance: HIGH
  why: "Brand header rendered by the first render row"
- file: src/settings/components/*.ts
  relevance: MEDIUM
  why: "PermissionMatrix, PathEntry, TagEntry, TagRulesSection, OpenNotesSection, modals — reused unchanged where possible"
- file: src/main.ts
  relevance: HIGH
  why: "Tab registration, saveSettings, syncServerStatusBar, onExternalSettingsChange, settings field"
- file: src/core/config-manager.ts
  relevance: HIGH
  why: "getConfig/replaceConfig/generateApiKey; load normalisation"
- file: src/core/config-normalize.ts
  relevance: HIGH
  why: "Where the new key ref is backfilled"
- file: src/core/config-portability.ts
  relevance: HIGH
  why: "exportConfig/parseImport/applyImport — ref must survive and not collide"
- file: src/types/canonical.ts
  relevance: HIGH
  why: "KadoConfig, ApiKeyConfig, createDefaultApiKeyConfig"
- file: test/__mocks__/obsidian.ts
  relevance: HIGH
  why: "Mock must gain the declarative API surface"
- file: eslint.config.mts
  relevance: MEDIUM
  why: "Re-enable prefer-setting-definitions"
- file: manifest.json, versions.json, package.json
  relevance: MEDIUM
  why: "minAppVersion 1.14.0, versions map, obsidian devDependency"
```

### Implementation Boundaries

- **Must Preserve:** every setting's config key, validation, side effect and visibility rule from the inventory (`research.md`); stored config format (additive only); custom editors' look and behaviour; modals; status-bar click opening Kado's settings; tool behaviour of the MCP server.
- **Can Modify:** everything under `src/settings/` (structure, file layout); `main.ts` wiring for the tab, settings refresh and status bar; `styles.css` (remove tab bar CSS, adapt header CSS); settings tests; mock; docs.
- **Must Not Touch:** permission gates and MCP tool handlers (except reading the new key `ref`, which they do not need); audit format; `trashFile` handling (#161).

### External Interfaces

#### System Context Diagram

```mermaid
graph TB
    Owner[Vault owner] -->|opens / searches| ObsSettings[Obsidian settings modal]
    ObsSettings -->|getSettingDefinitions, get/setControlValue, render, SettingPage| Tab[KadoSettingsTab]
    Tab --> Bindings[SettingsBindings]
    Bindings --> Config[ConfigManager / KadoConfig]
    Bindings --> Effects[Plugin effects: server, status bar, audit, debug]
    Tab --> Pages[Definition builders + Permission test page]
    Pages --> Components[Existing editors + modals]
    Config -->|saveData| Disk[(data.json)]
```

#### Interface Specifications

```yaml
inbound:
  - name: "Obsidian settings modal"
    type: Obsidian plugin API (≥ 1.14)
    data_flow: "Calls getSettingDefinitions() on addSettingTab/update(); reads/writes control values via getControlValue/setControlValue; invokes render/action callbacks; opens SettingPage via page factory; search indexes name/desc/aliases"
  - name: "Plugin lifecycle"
    type: internal
    data_flow: "onload registers icon + tab; onExternalSettingsChange → tab.update()"

outbound:
  - name: "ConfigManager"
    type: internal
    data_flow: "getConfig() for reads; mutations in place; plugin.saveSettings() persists"
  - name: "KadoMcpServer / StatusBar / AuditLogger / debug logger"
    type: internal
    data_flow: "Side effects after specific keys change (see Effect table)"

data:
  - name: "data.json (KadoConfig)"
    type: Obsidian plugin data
    connection: "plugin.loadData/saveData via ConfigManager"
    data_flow: "Additive field ApiKeyConfig.ref"
```

### Project Commands

```bash
Install: npm ci
Dev:     npm run dev
Build:   npm run build            # tsc (src) + esbuild
Test:    npm test                 # vitest (jsdom), live tests excluded
Typecheck tests: npm run typecheck:test
Lint:    npm run lint             # eslint + stylelint
Full:    npm run build && npm run typecheck:test && npm test && npm run lint
Live:    npm run test:live        # host only, real Obsidian
```

## Solution Strategy

- **Architecture pattern:** declarative definition tree built by small pure-ish builder functions, plus a single binding layer between Obsidian's control keys and Kado's nested config. Custom editors are hosted in `render` rows; the Permission test is an imperative `SettingPage`.
- **Integration approach:** `KadoSettingsTab` becomes a thin shell: `icon`, `getSettingDefinitions()` delegating to builders, `getControlValue`/`setControlValue` delegating to `SettingsBindings`. Structural changes call `this.update()`; visibility changes rely on `refreshDomState()` (automatic after control changes, explicit after render-row changes).
- **Justification:** native controls give search, validation gating, visibility and focus-safe refresh for free (the ~25 full re-renders and the focus bug disappear); the binding layer keeps side effects in one table instead of scattered closures; reusing the existing components limits the risk in the security editors.
- **Key decisions:** ADR-1..6 below.

## Building Block View

### Components

```mermaid
graph LR
    Tab[KadoSettingsTab] --> Defs[definitions/*: general, security, keys, header, backup, scope-lists]
    Tab --> Bind[SettingsBindings]
    Tab --> PTP[PermissionTestPage]
    Defs --> Ctx[DefinitionContext]
    Defs --> Bind
    Defs --> Comp[components/* editors + modals]
    PTP --> Dry[pages/DryRunForm + DryRunResult + DryRunState]
    Bind --> CM[ConfigManager]
    Bind --> Host[SettingsHost → plugin]
    Main[main.ts] --> Tab
    Main --> Icon[kado-icon]
```

| Component | Responsibility (single owner) |
|---|---|
| `KadoSettingsTab` | Obsidian contract only: `icon`, `getSettingDefinitions()`, get/setControlValue delegation, holds `DryRunState`; no row logic |
| `SettingsBindings` | Map a control key (dot path) to read/validate/write/effect on `KadoConfig`; persist via `saveSettings` |
| `SettingsHost` | Narrow plugin interface used by the bindings' per-key `effect` entries (server start/stop, status bar sync, live audit/debug via saveSettings); effects are part of the `SettingsBindings` table (ADR-1), not a separate component |
| `definitions/context.ts` | `DefinitionContext` (what every builder gets) + shared helpers `persist` (save, report, optional `update()`), `hosted` (component inside a render row, with cleanup), `reportSaveFailure` (debug log + Notice) |
| `definitions/header.ts` | Brand header render row (`searchable:false`) |
| `definitions/general.ts` | General rows + groups Server, API keys (list), Rename, Audit logging, Developer; Backup & restore via `backup.ts` |
| `definitions/backup.ts` | Backup & restore group: export action, import render row with an Import button (the click opens the file picker directly: Obsidian runs `action` rows without user activation, which the file chooser requires; T4.2) (parse → `ImportConfigModal` → apply → `replaceConfig` → save → effects → `update()`) |
| `definitions/json-file.ts` | Default `JsonFileIo` (browser download / file picker), injectable for tests |
| `definitions/scope-lists.ts` | Paths list, tag rules row, search tags list for one `ListScope` (global or per key; `pickOnly` = picker-only, read-only paths, no duplicates) |
| `definitions/security.ts` | Global security page items |
| `definitions/api-key.ts` | API keys list + one page per key (id = key ref) |
| `PermissionTestPage` | Imperative `SettingPage` hosting the DryRun form via `mountDryRunForm(containerEl, DryRunEnv, DryRunState)` |
| `pages/DryRunForm.ts` | Permission test form: `DryRunState`, `DryRunEnv`, `createDryRunState`, `mountDryRunForm` (inputs; result rebuilt in place) |
| `pages/DryRunResult.ts` | Permission test verdict readout: `renderDryRunResult` (verdict, deciding gate, note tags, tag scope, hints) |
| `components/*` | Reused editors; additions: `PathEntry` options `readOnlyPath`/`restrictToPrefixes`/`listMode`; `TagRulesSection` reads a live `TagRuleLists` view (survives import replacing arrays); `openNotesWording(listMode, scope)` exported from `OpenNotesSection`; `ConfirmModal` moved here |
| `kado-icon.ts` | 門 SVG glyph + `addIcon` registration |
| `ConfigManager`/`config-normalize`/`config-portability` | Key `ref` generation, backfill, export/import (data, not UI); `generateKeySecret()` shared by create and regenerate |

### Directory Map

```
src/settings/
├── SettingsTab.ts                 # MODIFY: thin declarative shell (display() and tab bar removed)
├── HeaderSection.ts               # MODIFY: render into a setting row (CSS adapted), content unchanged
├── kado-icon.ts                   # NEW: 門 SVG (ADR-4) + registerKadoIcon()
├── bindings.ts                    # NEW: SettingsBindings (get/set by dot path, validation, effects table)
├── definitions/
│   ├── context.ts                 # NEW: DefinitionContext, persist, hosted, reportSaveFailure
│   ├── header.ts                  # NEW
│   ├── general.ts                 # NEW (replaces tabs/GeneralTab.ts)
│   ├── backup.ts                  # NEW: Backup & restore group (export/import)
│   ├── json-file.ts               # NEW: default JsonFileIo (download / file picker)
│   ├── scope-lists.ts             # NEW: paths / tag rules / search tags per ListScope (incl. pickOnly)
│   ├── security.ts                # NEW (replaces tabs/GlobalSecurityTab.ts)
│   └── api-key.ts                 # NEW (replaces tabs/ApiKeyTab.ts; ConfirmModal moves to components/)
├── pages/
│   ├── PermissionTestPage.ts      # NEW: SettingPage wrapping mountDryRunForm
│   ├── DryRunForm.ts              # MOVED from tabs/DryRunTab.ts (+ mountDryRunForm, DryRunEnv; DryRunState; old tab options removed)
│   └── DryRunResult.ts            # NEW: verdict readout split out of the form (T3.2)
├── tabs/                          # DELETE (GeneralTab, GlobalSecurityTab, ApiKeyTab; DryRunTab moved to pages/)
└── components/                    # KEEP; ConfirmModal.ts NEW (moved); setWarning → setDestructive;
                                   #   PathEntry readOnlyPath/restrictToPrefixes/listMode; TagRulesSection live view;
                                   #   OpenNotesSection exports openNotesWording
THIRD_PARTY_NOTICES.md             # NEW: Noto Sans JP 門 outline, OFL-1.1 (ADR-4)
src/core/key-ref.ts                # NEW: key ref generation/validation (ADR-2)
src/core/config-normalize.ts       # MODIFY: backfill ApiKeyConfig.ref
src/core/config-manager.ts         # MODIFY: generateApiKey sets ref; export generateKeySecret()
src/core/config-portability.ts     # MODIFY: keep ref; regenerate on collision
src/types/canonical.ts             # MODIFY: ApiKeyConfig.ref, createDefaultApiKeyConfig
esbuild.config.mjs, .releaserc.json  # MODIFY: legalComments inline; THIRD_PARTY_NOTICES.md release asset (ADR-4, voluntary attribution)
src/main.ts                        # MODIFY: register icon before addSettingTab, update() on external change, status bar sync counting enabled keys only;
                                   #   KadoPlugin implements SettingsHost (getConfig, saveSettings, startServer, stopServer, isServerRunning,
                                   #   syncServerStatusBar) plus alwaysUpdateLinks() and replaceConfig() (also reassigns `settings`, defect 5)
styles.css                         # MODIFY: delete kado-tab-*, kado-hidden, unused classes; header row CSS
test/__mocks__/obsidian.ts         # MODIFY: SettingTab/PluginSettingTab declarative surface, SettingPage, addIcon
test/settings/**                   # REWRITE tab-level tests against the definition tree
manifest.json, versions.json, package.json, eslint.config.mts
```

### Interface Specifications

#### Interface Documentation References

```yaml
interfaces:
  - name: "Obsidian declarative settings"
    doc: research.md#obsidian-declarative-settings-api
    relevance: HIGH
```

#### Data Storage Changes

```yaml
Entity: ApiKeyConfig (data.json → apiKeys[])
  ADD FIELD: ref (string, required after load)
    format: "k_" + 12 lowercase base36 chars (random, crypto)
    purpose: stable, non-secret identity for the key's settings page (survives rename and regenerate)
  GENERATION: src/core/key-ref.ts (crypto, rejection-sampled base36)
  BACKFILL: config-normalize assigns a ref to every key whose ref is missing, malformed or a duplicate (first occurrence keeps it)
  EXPORT/IMPORT: exported with the key; on import the incoming ref is kept unless it collides with another key already in the config
    (then regenerated); a key that replaces an existing key with the same id takes the imported ref
  NOT used by: auth, gates, audit, MCP tools
```

#### Internal API Changes

```yaml
KadoSettingsTab (extends PluginSettingTab):
  icon: 'kado-gate'
  getSettingDefinitions(): SettingDefinitionItem[]          # header + general + pages
  getControlValue(key: string): unknown                      # → bindings.get(key)
  setControlValue(key: string, value: unknown): Promise<void> # → bindings.set(key, value)
  dryRunState: DryRunState                                   # survives page switches and update()
  # builds one DefinitionContext: createApiKey → configManager.generateApiKey; replaceConfig/alwaysUpdateLinks → plugin;
  # its host wraps saveSettings so a save error is tagged (SaveFailure) and told apart from a rejected value
  # setControlValue: after a successful set, update() for KEYS_REQUIRING_UPDATE ∪ SECURITY_KEYS_REQUIRING_UPDATE ∪ apiKeyRequiresUpdate;
  # on any error: Notice (save failure → "Could not save Kado settings" via reportSaveFailure; otherwise the error's message),
  # then update() so the controls show the stored values again; the error is not rethrown to Obsidian

SettingsBindings:
  get(key: BindingKey): unknown
  set(key: BindingKey, value: unknown): Promise<void>        # validate → write → host.saveSettings() → effect;
                                                             # on save failure the write is rolled back and the error rethrown
  validate(key: BindingKey, value: unknown): string | undefined
                                                             # the message set() would reject with; checks a copy, no write/save/effect;
                                                             # ignores the running-server lock (Obsidian validates on mount; lock is `disabled` + set())
  BindingKey: 'server.enabled' | 'server.connectionType' | 'server.host' | 'server.port'
            | 'server.rateLimitMaxRequests' | 'server.rateLimitWindowSeconds'
            | 'renameWhenLinkUpdateOff' | 'renameTimeoutSeconds'
            | 'audit.enabled' | 'audit.logDirectory' | 'audit.logFileName' | 'audit.maxSizeMb' | 'audit.maxRetainedLogs'
            | 'debugLogging' | 'security.listMode' | 'security.allowActiveNote' | 'security.allowOtherNotes'
            | `key:${ref}.label` | `key:${ref}.enabled` | `key:${ref}.listMode`
            | `key:${ref}.allowActiveNote` | `key:${ref}.allowOtherNotes`
  # unit conversions live in the binding: renameTimeoutSeconds ↔ renameTimeoutMs, maxSizeMb ↔ maxSizeBytes,
  # listMode: dropdown value 'whitelist' | 'blacklist' (strict; T4.2 replaced the toggle, whose desc Obsidian does not refresh)

SettingsHost { getConfig(); saveSettings(); startServer(server); stopServer(); isServerRunning(); syncServerStatusBar() }

DefinitionContext (definitions/context.ts, passed to every builder; getters/actions, never snapshots):
  app; manifest; host: SettingsHost; bindings: SettingsBindings
  replaceConfig(config): void       # import: ConfigManager.replaceConfig + plugin.settings reassignment (defect 5); no save
  createApiKey(label): ApiKeyConfig # ConfigManager.generateApiKey (new secret, unique ref); no save
  alwaysUpdateLinks(): boolean      # read on every evaluation
  update(); refreshDomState(); notice(message); files: JsonFileIo

Rebuild-trigger exports (the tab calls update() after these controls change; refreshDomState does not redraw render rows or descs):
  KEYS_REQUIRING_UPDATE             # definitions/general.ts: {'server.enabled'} (Status render row)
  SECURITY_KEYS_REQUIRING_UPDATE    # definitions/security.ts: {'security.listMode'} (mode-dependent descs)
  apiKeyRequiresUpdate(key): boolean # definitions/api-key.ts: key:<ref>.label | .enabled | .listMode

registerKadoIcon(add = addIcon): void                        # add(KADO_ICON_ID = 'kado-gate', KADO_GATE_SVG)
```

#### Application Data Models

```pseudocode
ENTITY: ApiKeyConfig (MODIFIED)
  FIELDS: id (secret), ref (NEW, stable non-secret), label, enabled, createdAt, listMode, paths, tags, tagAllow, tagDeny, allowActiveNote, allowOtherNotes
  BEHAVIORS: regenerate changes id only; rename changes label only; ref never changes

ENTITY: DryRunState (now owned by KadoSettingsTab for PermissionTestPage)
  MODIFIED: keyId → keyRef (non-secret; the key dropdown's option value is key.ref)
```

#### Integration Points

```yaml
- from: KadoSettingsTab
  to: Obsidian settings modal
  protocol: getSettingDefinitions / update / refreshDomState
- from: SettingsBindings
  to: plugin (saveSettings, mcpServer, syncServerStatusBar)
  protocol: method calls through a narrow SettingsHost interface (testable)
- from: definitions/api-key
  to: ConfigManager
  protocol: find key by ref; mutate; saveSettings; tab.update() on structural change
```

### Implementation Examples

#### Example: binding with side effect (server.enabled)

```typescript
// bindings.ts (sketch — names are the real config fields)
set('server.enabled', value: boolean):
  config.server.enabled = value
  await host.saveSettings()
  if (value) await host.startServer(config.server) else await host.stopServer()
  host.syncServerStatusBar()
// Obsidian calls refreshDomState() after the control change, so rows with
// visible: () => !host.isServerRunning() (port, connection type) update in place.
```

Traced walkthrough — port while running: server running → row "Port" control `{type:'number', key:'server.port', min:1, max:65535, step:1, disabled: () => host.isServerRunning()}`; static desc "1–65535. Locked while the server is running." (`desc` cannot be a function in 1.16); the Status row is a render row redrawn by `update()` after `server.enabled` (`KEYS_REQUIRING_UPDATE`). User stops the server via Enable → `set('server.enabled', false)` → stop → Obsidian runs `refreshDomState()` → `disabled` re-evaluates to false → port editable, no re-render, focus untouched.

#### Example: per-key page identity (ADR-2)

```typescript
// definitions/api-key.ts
{ type: 'page', id: key.ref, name: key.label || 'Unnamed key',
  ...(key.enabled ? {} : {displayValue: 'Disabled'}),
  items: [ /* Key management, Permissions, Paths, tag rules, Search tags, Danger zone */ ] }
// apiKeyRequiresUpdate(key) → update() after key:<ref>.label, .enabled or .listMode changes
```

Traced walkthrough — regenerate: page id `k_ab12…` open → Regenerate confirmed → `key.id = kado_<uuid>` → save → `tab.update()` → definitions rebuilt; page with id `k_ab12…` still exists → Obsidian keeps the user on it, the secret row shows the new value. Old behaviour (activeTab `key-<oldId>`) landed on "Key not found.".

#### Test Examples as Interface Documentation

```typescript
it('server.port rejects 70000 and keeps the stored value', async () => {
  const {tab, config} = makeTab({server: {port: 23026}});
  await expect(tab.setControlValue('server.port', 70000)).rejects.toThrow();  // or validate() returns message
  expect(config.server.port).toBe(23026);
});

it('regenerate keeps the key page (same ref)', async () => {
  const {tab, key} = makeTabWithKey();
  const before = findPage(tab.getSettingDefinitions(), key.ref);
  await regenerate(tab, key);
  expect(findPage(tab.getSettingDefinitions(), key.ref)).toBeDefined();
  expect(key.ref).toBe(before.id);
});

it('header row is first, headingless and not searchable', () => {
  const [first] = makeTab().tab.getSettingDefinitions();
  expect(first).toMatchObject({searchable: false});
  expect('render' in first).toBe(true);
});
```

## Runtime View

### Primary Flow

#### Primary Flow: create a key and configure it
1. Owner clicks the API keys list's add (`addItem.action`) / "Create API key" action.
2. `generateApiKey('New key')` (ref assigned) → `saveSettings` → `syncServerStatusBar()` → Notice "API key created — open it below to set permissions" → `tab.update()`.
3. List shows the key; owner opens its page (id = ref); edits the label (render row "Key name"; commits on blur or Enter via `bindings.set('key:<ref>.label')`, then `update()` so the list name refreshes — never per keystroke, see Gotchas), sets paths via render rows.
4. Delete → ConfirmModal → remove → save → status bar sync → `update()` → `ctx.openSettings()` (plugin `openSettings()`: `app.setting.open()` + `openTabById(manifest.id)`, as the status bar click), because Obsidian stays on the removed page and has no public navigation API (found live, T4.2).

```mermaid
sequenceDiagram
    actor Owner
    participant OS as Obsidian settings
    participant Tab as KadoSettingsTab
    participant B as SettingsBindings
    participant CM as ConfigManager
    Owner->>OS: change control (e.g. audit.enabled)
    OS->>Tab: setControlValue('audit.enabled', true)
    Tab->>B: set(...)
    B->>CM: write config.audit.enabled
    B->>Tab: host.saveSettings() (auditLogger.updateConfig)
    OS->>OS: refreshDomState() → "View audit log" visible
```

### Error Handling

- Invalid control value: `validate` returns the message (UI shows it, value not written); `SettingsBindings.set` re-checks and throws on invalid input so nothing invalid is persisted (defence in depth). `set` is strict: booleans and strings must have their real type; numeric text must be a plain decimal (no blank, sign, hex or exponent; integers where required); `server.port`, `server.connectionType` and `server.host` are refused while the server runs; `server.host` accepts only `0.0.0.0` or `127.0.0.1`, and `0.0.0.0` only when the connection type is public.
- Save failure: `SettingsBindings.set` restores the binding's target (config or API key) in place to its pre-write snapshot, runs no effect and rethrows; the tab's `setControlValue` shows the Notice "Could not save Kado settings", logs via debug log and calls `update()` so the controls show the stored value. A rejected value shows its own message as a Notice, then `update()`. An overlapping write may also be reverted (accepted, README Decisions Log 2026-12-10). Render-row actions: create, regenerate, delete, rename and import roll back their in-memory change on a failed save; path and tag list edits (`persist`) report the failure and keep the in-memory change, as the old tab did (accepted 2026-12-10).
- Effect failure (server start fails, e.g. port in use): the server still reports via its own error path and the status bar sync runs; if the effect throws, the value stays saved, the tab shows the error's message as a Notice and calls `update()`, so the toggle reflects `isRunning()`.
- Key not found by ref after external change: `update()` drops the page; Obsidian falls back to the parent.
- Import parse/validation errors: unchanged Notices.

### Complex Logic

Visibility rules expressed as predicates (all re-evaluated by `refreshDomState()`):
- Bind address: `connectionType === 'public' && !running`.
- Connection type/port: `disabled: running`.
- Rename opt-in row: `!alwaysUpdateLinks`; info row: `alwaysUpdateLinks`; timeout: `!alwaysUpdateLinks && renameWhenLinkUpdateOff`. `alwaysUpdateLinks` is read on each evaluation (Obsidian config), so toggling it in Obsidian shows up on next refresh. The opt-in is a render row (toggle) gated by `RenameRiskModal`: turning it on snaps back until confirm, and `set('renameWhenLinkUpdateOff', true)` is written only after confirm; turning it off writes directly.
- View audit log: `audit.enabled` (fixes defect 4).
- Blacklist warning: Global security page `status: () => isOpenBlacklist ? 'warning' : null` plus the inline warning row, where `isOpenBlacklist = listMode==='blacklist' && paths.length===0 && tags.length===0` (no paths and no search tags; the old tab's rule kept for parity, correction tracked in a separate GitHub issue).

## Deployment View

### Single Application Deployment
- Plugin release via semantic-release; `minAppVersion` 1.14.0 and a `versions.json` entry (`<new version>: 1.14.0`) so older Obsidian keeps the last compatible version.
- Release type: `feat:` (minor). No config migration step beyond the additive `ref` backfill on load.

### Multi-Component Coordination
Not applicable.

## Cross-Cutting Concepts

### Pattern Documentation

```yaml
- pattern: Linter-style dot-path get/setControlValue (MIT, patterns only)
  relevance: HIGH
  why: "Nested config with native controls"
- pattern: Hashi spec 007 (miyo-tomo-hashi, branch feat/declarative-settings) — same MiYo migration: pure definition builder + thin tab, one write path with after-write hook, render rows owning cleanup, tests on definitions
  relevance: HIGH
  why: "Sibling plugin, same ADR-032 shape; reuse decisions and gotchas"
- pattern: New — SettingsBindings effect table
  relevance: HIGH
  why: "Single owner of key → side effect"
```

### User Interface & UX

- Order (owner decision at the live check, T4.2): header (render, no heading) → Status, Enable (no heading) → group Server → group Rename → page Global security → group API keys (list) → page Permission test → group Audit logging → group Developer → group Backup & restore. `buildGeneralDefinitions` places the two pages and the key list from slots.
- Access mode (Global security and each key page): dropdown "Whitelist: only listed paths and tags" / "Blacklist: everything except listed paths and tags" with a static desc (T4.2: Obsidian does not refresh the desc of the row being operated, so a toggle's mode-dependent desc stayed stale).
- API keys: `list` with `addItem` "Create API key", `emptyState` "No API keys yet", one `page` per key, name = label or "Unnamed key", `displayValue` "Disabled" when off.
- Aliases (Should) sit on rows: groups, lists and pages have no `aliases` field in the 1.16 typings, so every row of an area carries the area's set:
  - Server rows (Status, Enable, Server group) → `MCP server`, `HTTP` (+ `running`, `stopped` on Status; `start`, `stop` on Enable)
  - Audit logging rows → `log`, `history`; Debug logging → `verbose`, `console`; Export → `backup`; Import → `restore`
  - API key page rows → `token`, `key`, `credential`, `bearer`, `MCP`, `secret`
  - Global security rows → `whitelist`, `blacklist`, `paths`
  - Scope list rows add `tags` (tag rules also `allow`, `deny`) to their scope's set
  - Rename rows carry none
  - Permission test: a factory page has no rows, so its words are in the page description "Dry run: simulate a request to check access for a key".
- Headings sentence case: "Server", "API keys", "Rename", "Audit logging", "Developer", "Backup & restore", "Global security", "Permission test".
- Sub-page group headings: key page → "Key management", "Permissions", "Paths", "Search tags", "Danger zone"; Global security → "Open notes", "Paths", "Search tags" (Access mode, warning and tag rules are headingless rows).

#### UI Visualization Guide

```
[門 icon] Kado
┌──────────────────────────────────────────────┐
│ Kado v1.6.0 · Marcus Breiden · Documentation │ [hanko]
│ Where AI meets your vault — on your terms    │
├──────────────────────────────────────────────┤
│ Status: Running on 127.0.0.1:23026           │
│ Enable                                  [on] │
│ Server ── Connection type / Bind / Port / Rate limits
│ Rename ── …
│ Global security  >
│ API keys ── [+]  Claude Desktop  >   Tomo (Disabled) >
│ Permission test  >
│ Audit logging ── …   Developer ── …
│ Backup & restore ── Export / [Import]
└──────────────────────────────────────────────┘
```

### System-Wide Patterns
- Security: secret only rendered on its own key page (render row), never in `name`/`desc`/`aliases` (not indexed by search).
- Logging: errors through the existing debug logger (`console.debug` guideline).
- Performance: `getSettingDefinitions()` does no I/O; `alwaysUpdateLinks` read lazily in predicates.

## Architecture Decisions

- [x] **ADR-1 Value binding:** override `getControlValue`/`setControlValue`; control keys are dot paths (plus `key:<ref>.<field>`) resolved by `SettingsBindings` against `ConfigManager.getConfig()`; set = validate → write → `saveSettings()` → effect from one table.
  - Rationale: native controls (search, visibility, focus-safe refresh); one owner for side effects.
  - Trade-offs: we own persistence (no auto-save); a key table to maintain.
  - User confirmed: 2026-12-10
- [x] **ADR-2 Key page identity:** new non-secret `ApiKeyConfig.ref`, generated on create, backfilled on load, kept by export/import (regenerated on collision); page `id = ref`.
  - Rationale: survives rename and regenerate; keeps the secret out of ids/DOM.
  - Trade-offs: additive config field.
  - User confirmed: 2026-12-10
- [x] **ADR-3 Custom content:** permission matrix, path/tag editors, tag rules, secret display, regenerate/copy/delete as named `render` rows reusing existing components (cleanup returned where timers/listeners exist); Permission test as an imperative `SettingPage` reusing the DryRun renderer with `DryRunState` on the tab.
  - Rationale: no redesign of security editors; form keeps state and focus.
  - Trade-offs: those rows are found by name only; render rows call `refreshDomState()`/`update()` themselves.
  - User confirmed: 2026-12-10
- [x] **ADR-4 Sidebar icon:** the 門 outline (U+9580) from Noto Sans JP Regular 2.004 (OFL-1.1, notofonts/noto-cjk `Sans/SubsetOTF/JP/NotoSansJP-Regular.otf`), produced exactly like Hashi's 橋 icon (miyo-tomo-hashi `src/settings/hashiIcon.ts`, spec 007 ADR-7): fontTools RecordingPen through a TransformPen scaling the glyph box uniformly into 4–96 of a 0–100 box, centred, y flipped, one decimal, absolute commands; embedded as `<path fill="currentColor" stroke="none" d="…"/>` in `src/settings/kado-icon.ts`, registered via `addIcon('kado-gate', …)` (injectable `add` for tests); attribution in the file header and a new `THIRD_PARTY_NOTICES.md` (OFL text verbatim). The path is generated once (script not part of the build). The icon is a graphic made from the font's outline, not a modified version of the font, so the OFL's conditions do not apply and no acknowledgement is required (OFL-FAQ 1.1, 1.1.1, 1.1.2). The attribution is voluntary courtesy: the bundle keeps a `/*!` line (copyright, licence name, URL; esbuild `legalComments: 'inline'`), and `THIRD_PARTY_NOTICES.md` is attached to each GitHub release.
  - Rationale: exact glyph, theme colour, no system-font dependency; identical procedure across MiYo plugins.
  - Trade-offs: attribution file; path data in source.
  - User confirmed: 2026-12-10
- [x] **ADR-5 Refresh model:** remove `onRedisplay`/`onSwitchTab`; structural changes (list add/delete, rename, regenerate, import, mode changes that change row sets) call `tab.update()`; visibility/disabled changes rely on `refreshDomState()` (automatic after control changes, explicit after render-row changes); `main.ts` `onExternalSettingsChange` calls `update()`.
  - Rationale: matches the API; removes full re-renders and the focus bug class.
  - Trade-offs: render rows must pick the right call.
  - User confirmed: 2026-12-10
- [x] **ADR-6 Test strategy:** extend the Obsidian mock with the declarative surface (`SettingTab.update/refreshDomState/get/setControlValue/icon`, `SettingPage`, `addIcon`); the mock's `SettingTab` has no `display()` (only `SettingPage` keeps it), so an accidental call fails tests; test behaviour on the definition tree (find item by name/id, call `setControlValue`, `action`, `render` into a sandbox) and `SettingsBindings` directly; keep component tests; add tests for the five defects and the previously untested flows (rename opt-in, export/import, regenerate/delete, Permission test page). Live check on the host for search, icon, focus and page navigation.
  - Rationale: behaviour over DOM structure; the mock cannot render Obsidian's real settings UI.
  - Trade-offs: definition-tree helper to maintain; real rendering verified only live.
  - User confirmed: 2026-12-10

## Quality Requirements

- Parity: every row in the `research.md` inventory has a test asserting its key, validation and effect (100%).
- Defects: one regression test per defect (5).
- Focus: no `update()` call from text/number control changes (asserted in bindings tests); live check confirms typing keeps focus.
- Security: a test asserts no definition `name`/`desc`/`aliases`/`id` contains any key secret.
- Suite: `npm run build && npm run typecheck:test && npm test && npm run lint` green, with `prefer-setting-definitions` enabled.

## Acceptance Criteria

- [ ] F1: WHEN the tab registers, THE SYSTEM SHALL return a non-empty definition tree and implement no `display()`; every plain row has a `name` (searchable); aliases per UX list; header `searchable:false`; `minAppVersion` = 1.14.0.
- [ ] F2: THE SYSTEM SHALL place the header render row first, general rows next without heading, then the six groups with the listed sentence-case headings; Global security, Permission test and one page per key; `icon = 'kado-gate'` registered via `addIcon`.
- [ ] F3: WHEN any inventory control is set, THE SYSTEM SHALL write the same config field with the same validation and effect; invalid values SHALL NOT be persisted; text/number changes SHALL NOT trigger `update()`; DryRunState SHALL survive page close/reopen; existing modals SHALL open for their actions; `onExternalSettingsChange` SHALL call `update()`.
- [ ] F4: WHEN a key is regenerated or renamed, THE SYSTEM SHALL keep its page id; WHEN `enabled` is toggled, THE SYSTEM SHALL persist it and the list SHALL show "Disabled"; WHEN keys are created/deleted/toggled, THE SYSTEM SHALL call `syncServerStatusBar()`, which counts enabled keys only; create SHALL show the Notice; delete SHALL remove the page and reopen Kado's settings.
- [ ] F5: WHEN `audit.enabled` changes, "View audit log" visibility SHALL follow without re-render; WHEN an import is applied, `plugin.settings` SHALL reference the new config and server/audit/debug/status bar/tab SHALL be refreshed.
- [ ] F6: Docs listed in `research.md` SHALL describe sections and pages, searchability and Obsidian ≥ 1.14.

## Risks and Technical Debt

### Known Technical Issues
- `plugin.settings` and `ConfigManager.config` diverge after `replaceConfig` (defect 5) — fix by reassigning `plugin.settings` in the import path (or reading only through ConfigManager).
- Obsidian docs are stale vs types (`action(el, index)`, `search` object, `secret` missing) — follow the 1.16 types.

### Technical Debt
- Already-unused CSS (`.kado-listmode*` except warning, `.kado-area-*`, `.kado-effective-*`, `.kado-inherited-label`, `.kado-folder-picker`) — removed in this change.
- `ButtonComponent.setWarning` deprecated → `setDestructive()` (3 call sites).

### Implementation Gotchas
- Header render row needs a `name` (required by the type); hide the row's info and control areas (`setting.infoEl`, `setting.controlEl`; also hidden by `.kado-settings-header` CSS — keep whichever the live check in T4.2 shows is needed) so the name is not shown twice and the hanko sits at the right edge (Hashi spec 007).
- The `number` control passes `defaultValue` or 0 for unparseable input — a non-number port reaches validation as 0 and gets the range message.
- Audit "Log directory" becomes the built-in `folder` control (vault-relative, suggestions built in) instead of text + Browse with `VaultFolderModal` (which offered `** (Full vault)`, meaningless for a log folder); the `..`/leading-`/` validation stays as `validate`. Hidden folders are typed, not suggested.
- `render` must return a cleanup function or `undefined` — never the `Setting` (concise arrows!) and never a promise.
- Classes added in `render` persist when Obsidian reuses a row — remove stale classes.
- Renaming a key: commit the label on blur/Enter, then `update()` — updating on every keystroke would rebuild the page and drop focus.
- `onDelete` (if the list's native delete is used) must call `update()`; prefer the explicit Danger zone delete with confirmation.
- Use the index passed to `action(el, index)`, not a captured one.
- `getSettingDefinitions()` is not re-called on every open — always `update()` after structural changes.
- The mock is not covered by the build; run `npm run typecheck:test`.

## Glossary

### Domain Terms

| Term | Definition | Context |
|------|------------|---------|
| Vault owner | The Obsidian user configuring Kado | PRD persona |
| API key | Credential for one MCP client with its own scope | Per-key page |
| Key ref | Stable non-secret identifier of an API key | ADR-2 |

### Technical Terms

| Term | Definition | Context |
|------|------------|---------|
| Definition tree | Array returned by `getSettingDefinitions()` | Obsidian ≥ 1.13 |
| Render row | Definition item drawn imperatively via `render(setting)` | ADR-3 |
| SettingPage | Imperative sub-page class with `display()`/`hide()` | Permission test |

### API/Interface Terms

| Term | Definition | Context |
|------|------------|---------|
| `update()` | Re-runs `getSettingDefinitions()` and re-renders | ADR-5 |
| `refreshDomState()` | Re-evaluates `visible`/`disabled` in place | ADR-5 |
| `addIcon` | Registers an SVG icon id | ADR-4 |
