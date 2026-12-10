# Specification: 011-declarative-settings

## Status

| Field | Value |
|-------|-------|
| **Created** | 2026-12-10 |
| **Current Phase** | Implemented |
| **Decomposition tier** | Incremental |
| **Model tier** | hard |
| **Last Updated** | 2026-12-10 |

## Documents

| Document | Status | Notes |
|----------|--------|-------|
| requirements.md | completed | Approved 2026-12-10 |
| solution.md | completed | ADR-1..6 confirmed 2026-12-10 |
| plan/ | completed | 4 phases, 17 tasks (Incremental) |

**Status values**: `pending` | `in_progress` | `completed` | `skipped`

**Decomposition tier**: `Direct` (no plan) | `Incremental` (phase plan). Set by the classifier at the decomposition step and confirmed by the user; leave the placeholder until then. Read back by `spec.py --read`, which treats anything it does not recognise as absent.

**Model tier**: `routine` | `hard` | `frontier`. The classifier recommends it at the decomposition step and the user confirms it; leave the placeholder until then. `spec.py --read` treats anything it does not recognise as absent.

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-12-10 | Spec created | Kokoro handoff 2026-11-27 (ADR-032): migrate the settings tab to the declarative settings API (Obsidian ≥ 1.13) |
| 2026-12-10 | Start with PRD; Standard research mode | User choice |
| 2026-12-10 | minAppVersion 1.14.0, types from obsidian@1.16.0 | Stable page `id` per API key avoids the rename-strands-user-on-empty-page bug |
| 2026-12-10 | Pre-existing bugs in scope: regenerate → empty tab, stale status-bar key count, audit-log row lag, key `enabled` toggle, stale plugin.settings after import | User choice; all live in the settings flow being rewritten |
| 2026-12-10 | Drop the jump to a new key's page after Create | No navigation API in Obsidian; a Notice points the user to the key in the list |
| 2026-12-10 | trashFile boolean result handled separately | Issue #161; out of scope |
| 2026-12-10 | PRD approved | 6 must-have features (search, layout/brand, parity, key fixes, immediate state, docs) |
| 2026-12-10 | ADR-1..6 confirmed | Dot-path bindings + effect table; non-secret key ref as page id; render rows + imperative Permission test page; 門 outline from Noto Sans JP (OFL) as in Hashi; update()/refreshDomState refresh model; tests on the definition tree |
| 2026-12-10 | Audit log directory uses the built-in folder control | Replaces text + Browse (VaultFolderModal offered "** (Full vault)"); validation kept |
| 2026-12-10 | Hashi spec 007 adopted as reference | miyo-tomo-hashi branch feat/declarative-settings did the same migration (ADR-032) |
| 2026-12-10 | Decomposition tier: Incremental (recommended Incremental) | Classifier rule 1: component_count ≈ 10 ≥ 2 |
| 2026-12-10 | Model tier: hard (recommended hard) | Classifier rule 3: novel_pattern = true (SettingsBindings effect table), high_risks = 1, adr_count = 6 |
| 2026-12-10 | Plan written | 4 phases: foundations (typings, mock, key ref, bindings, icon) → definition builders → cut-over → docs/live/release; no parallel tasks (one working tree) |
| 2026-12-10 | T1.4 review: overlapping `set` rollback accepted | A failed save restores the whole-config snapshot taken at its start, which can also revert an overlapping write; only on a disk write failure, so accepted and documented rather than serialising `set` |
| 2026-12-10 | Phase 1 drift: update spec | SDD aligned with accepted hardening (save rollback, strict binding validation, ref rules, SettingsHost instead of SettingsEffects, key-ref.ts, licence notice in bundle/release) |
| 2026-12-10 | OFL text in bundle: URL is enough | main.js keeps a `/*!` line (copyright, OFL-1.1, URL); full text in THIRD_PARTY_NOTICES.md (repo + each GitHub release), as Hashi |
| 2026-12-10 | OFL attribution is voluntary | The 門 SVG is artwork made from the glyph outline, not a modified font: OFL-FAQ 1.1/1.1.1/1.1.2 (openfontlicense.org, 1.1-update8) — no OFL conditions, no acknowledgement required. The `/*!` line and the THIRD_PARTY_NOTICES.md release asset stay as courtesy; the earlier "OFL text in bundle" row was stricter than needed. No issue for Hashi. |
| 2026-12-10 | Phase 2 drift: fix render-row cleanups + update spec | SDD aligned with accepted Phase 2 choices (DefinitionContext, scope lists, rebuild-trigger sets, validate(), keyRef, aliases on rows) |
| 2026-12-10 | Path/tag list edits keep in-memory change on failed save (documented, as old tab) | Create/regenerate/delete/rename/import roll back; list edits report the failure only |
| 2026-12-10 | Blacklist warning rule kept (parity); correction in a separate issue | Rule: blacklist && no paths && no search tags, as the old tab |
| 2026-12-10 | Phase 3 drift: update spec | SDD aligned with the cut-over: DryRunForm/DryRunResult under pages/, main.ts as SettingsHost, setControlValue error path (Notice + update(), not rethrown; effect failure shown as Notice), status bar counts enabled keys, `prefer-setting-definitions` at `error`, mock without `display()`, Permission test as top-level page |
| 2026-12-10 | Move DryRun files out of `tabs/` | No tabs remain; `tabs/DryRunTab.ts` → `pages/DryRunForm.ts`, `DryRunResult.ts` → `pages/` (T3.2b) |
| 2026-12-10 | Live check (T4.2): order changed | Server → Rename → Global security › → API keys → Permission test › → Audit logging → Developer → Backup & restore (owner) |
| 2026-12-10 | Live check: reopen settings after key delete | Obsidian stays on the removed page and has no navigation API; deleteKey calls `openSettings()` (app.setting.open + openTabById), owner's choice |
| 2026-12-10 | Live check: Access mode as dropdown | The toggle's mode-dependent desc is not refreshed by Obsidian on the operated row; Whitelist/Blacklist dropdown with static desc (owner) |
| 2026-12-10 | Live check: Import as button | Action rows run without user activation, so the file chooser was refused; render row with an Import button |
| 2026-12-10 | Port range → issue #165 | Limit the server port to the user port range; separate change (owner) |
| 2026-12-10 | Implementation complete | Shipped in Kado 1.6.0 via PR #167 (merge 5a7d515); minAppVersion 1.14.0; follow-ups #164, #165, #166, #137; Kokoro handoff ADR-032 set to done |

## Context

Source: `_inbox/from-kokoro/2026-11-27_kokoro-to-kado_declarative-settings-adr-032.md` (Kokoro ADR-032, `global/decisions/ADR-032-obsidian-declarative-settings.md`). Kokoro pins the target shape (declarative only, brand header first headingless render row, sidebar icon via addIcon, groups/pages/list layout, render callbacks return cleanup or undefined); mechanism is Kado's.

---
*This file is managed by the xdd-meta skill.*
