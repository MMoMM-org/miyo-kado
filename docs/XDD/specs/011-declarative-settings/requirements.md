---
title: "Declarative settings (ADR-032)"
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
Kado's settings look and behave like a native Obsidian settings tab — findable through Obsidian's settings search, consistent with the other MiYo plugins — without losing anything the vault owner can configure today.

### Problem Statement
Obsidian 1.13 made the declarative settings API the standard and deprecated the old hand-drawn settings tabs. Only declarative plugins appear in Obsidian's built-in settings search. Kado draws its settings by hand:

- **Not searchable.** A vault owner who types "rate limit", "audit" or "API key" into Obsidian's settings search finds nothing from Kado; they have to open Kado and click through its own tab bar.
- **A second navigation system.** Kado's custom tab bar (General, Global Security, Permission Test, one tab per key) with its own scroll buttons differs from every other plugin and from the MiYo house style agreed in Kokoro ADR-032.
- **Known defects in the current tab** (found in research, `research.md`): regenerating a key leaves the user on a "Key not found." tab; the status bar key count is stale after creating or deleting a key; "View audit log" appears only after a later re-render; a key's on/off state cannot be changed in the UI at all; after importing a configuration, parts of the plugin keep using the old settings until reload.
- **Maintenance cost.** Every structural change re-draws the whole tab (about 25 places), which has already caused a focus-loss bug in text fields.

If nothing changes, Kado stays on a deprecated API, stays invisible to settings search, and keeps the defects above.

### Value Proposition
- Vault owners find any Kado setting from Obsidian's settings search.
- The layout matches Obsidian's own pages and the other MiYo plugins (brand header first, general settings without heading, sections, sub-pages for large areas).
- The five known defects are fixed in the same pass, so the new tab is strictly better than the old one.
- One render path instead of two, which lowers the cost of every future settings change.

## User Personas

### Primary Persona: Vault owner
- **Demographics:** Obsidian desktop user who runs Kado to give AI clients controlled access to the vault; comfortable with plugin settings, not necessarily a developer.
- **Goals:** Turn the server on, create and scope API keys, set global security rules, check whether a key may do something, keep an audit trail, back up the configuration.
- **Pain Points:** Cannot find Kado settings via search; Kado's tab bar works differently from everything else; small UI defects erode trust in a security-sensitive plugin.

### Secondary Personas
- **MiYo maintainer** (the plugin developer): wants the settings code on the supported API, consistent with the other MiYo plugins, and cheap to change — without regressions in a security-relevant UI.

## User Journey Maps

### Primary User Journey: Configure Kado for a new AI client
1. **Awareness:** The vault owner wants a new AI client (e.g. Claude Desktop) to access part of the vault.
2. **Consideration:** Opens Obsidian settings; either selects Kado in the sidebar (recognisable by its 門 icon) or searches "API key".
3. **Adoption:** Sees the brand header and the general settings directly; server status and enable switch are at the top.
4. **Usage:** Creates an API key in the API keys section; a Notice confirms it; opens the new key's page from the list; names it, copies the key, sets paths, tags and open-notes access; optionally opens the Permission test page to check a path; returns to the list.
5. **Retention:** Later finds individual settings again through search (e.g. "port", "audit") instead of navigating.

### Secondary User Journeys
- **Adjust global security:** opens the Global security page, changes access mode, paths, tag rules or search tags; changes take effect immediately as today.
- **Maintain a key:** opens a key's page, renames it, regenerates the secret (stays on that key's page), switches the key off temporarily, or deletes it (returns to the list).
- **Back up and restore:** exports the configuration; later imports it, choosing sections; the plugin uses the imported settings immediately without reload.
- **Maintainer upgrade path:** a vault owner on Obsidian older than 1.14 is not offered the new Kado version by Obsidian (the plugin declares the minimum app version) and keeps the last compatible one.

## Feature Requirements

### Must Have Features

#### Feature 1: Declarative, searchable settings
- **User Story:** As a vault owner, I want Kado's settings to be part of Obsidian's settings search so that I can find any of them by typing its name.
- **Acceptance Criteria:**
  - [ ] Given Kado is installed on Obsidian 1.14 or newer, When the vault owner types the name of a Kado setting (e.g. "Rate limit", "Audit logging", "Debug logging") into Obsidian's settings search, Then the matching Kado setting is listed and selecting it shows that setting
  - [ ] Given a setting is commonly called by another name (e.g. "token" or "MCP" for API keys, "log" for audit logging), When the vault owner searches for that term, Then the setting is found
  - [ ] Given the brand header, When the vault owner searches, Then the header is never a search result
  - [ ] Given an Obsidian version older than 1.14, When Obsidian checks for plugin updates, Then it does not offer this Kado version (the declared minimum app version is 1.14.0)
  - [ ] Given the Kado settings tab, When it is shown, Then there is no Kado-specific tab bar and no tab scroll buttons; navigation uses Obsidian's own sections and sub-pages

#### Feature 2: MiYo layout and brand
- **User Story:** As a vault owner, I want a familiar layout with Kado's identity at the top so that I recognise the plugin and find settings where I expect them.
- **Acceptance Criteria:**
  - [ ] Given the Kado settings tab is opened, Then the first row is the brand header without a heading (name, version, author, documentation link, tagline, hanko), followed directly by the general settings without a heading
  - [ ] Given the general settings, Then they are organised in sections with sentence-case headings: Server, API keys, Rename, Audit logging, Developer, Backup & restore (no heading says "settings", "General" or "Kado")
  - [ ] Given the Obsidian settings sidebar, When the vault owner looks for Kado, Then Kado is shown with its own 門 gate icon (not a generic icon, not the hanko image)
  - [ ] Given the larger areas, Then Global security and Permission test are sub-pages, and every API key is its own sub-page reachable from a list in the API keys section

#### Feature 3: Behaviour parity
- **User Story:** As a vault owner, I want every setting and action I have today to keep working the same way so that the migration costs me nothing.
- **Acceptance Criteria:**
  - [ ] Given any setting listed in the inventory (`research.md`, "Current settings UI"), When the vault owner changes it, Then the same configuration value changes with the same validation, the same side effects (e.g. server start/stop, live rate-limit and audit changes) and the same visibility rules (e.g. port locked while the server runs, rename timeout only when rename is opted in)
  - [ ] Given an invalid value (e.g. port 70000, rate-limit window 0, a log directory containing ".."), When it is entered, Then it is rejected as today and the stored value stays unchanged
  - [ ] Given the vault owner is typing in a text field (port, rate limit, log file name), When a character is entered, Then the field keeps focus
  - [ ] Given the Permission test page, When the vault owner fills the form and leaves the page or the settings and comes back within the same Obsidian session, Then the form still holds the entered values and shows the result
  - [ ] Given the existing confirmations and pickers (rename risk, regenerate, delete, import selection, folder and tag pickers), When the related action is started, Then the same dialog appears with the same choices
  - [ ] Given the configuration is changed outside the settings tab (e.g. a synced data.json), When Kado reloads its settings, Then an open settings tab shows the new values

#### Feature 4: API key management fixes
- **User Story:** As a vault owner, I want key management to behave predictably so that I can trust what the UI shows about my keys.
- **Acceptance Criteria:**
  - [ ] Given a key's page is open, When the vault owner regenerates the key, Then the same key's page stays open and shows the new secret
  - [ ] Given a key's page is open, When the vault owner renames the key, Then the page stays open and the list shows the new name
  - [ ] Given a key, When the vault owner switches it off on its page, Then requests with that key are refused, the key is shown as disabled in the list and the Permission test, and switching it on again restores access
  - [ ] Given the server is running, When a key is created, deleted, switched off or on, Then the status bar key count updates immediately
  - [ ] Given "Create API key" is clicked, Then the new key appears in the list and a Notice tells the vault owner to open it to set permissions
  - [ ] Given a key is deleted after confirmation, Then the vault owner is back at the list and the key is gone

#### Feature 5: Immediate, consistent state
- **User Story:** As a vault owner, I want what I see to match what Kado uses, right away.
- **Acceptance Criteria:**
  - [ ] Given audit logging is switched on or off, Then the "View audit log" action appears or disappears immediately
  - [ ] Given a configuration import is confirmed, Then all parts of Kado (server, audit log, debug logging, settings tab, status bar) use the imported values immediately, without restarting Obsidian

#### Feature 6: Documentation
- **User Story:** As a vault owner reading the docs, I want them to describe the settings as they look now.
- **Acceptance Criteria:**
  - [ ] Given the user docs (README, configuration guide and the other pages listed in `research.md`), Then they describe sections and sub-pages instead of tabs, and mention that settings are searchable
  - [ ] Given the minimum Obsidian version changed, Then the README and installation notes state Obsidian 1.14 or newer

### Should Have Features
- Search aliases for the most common alternative terms (covered by Feature 1's alias criterion; the full alias list is decided in the SDD).
- Status hints on sub-pages where Obsidian supports them (e.g. a warning mark on Global security when blacklist mode has no rules, which today is an inline warning).

### Could Have Features
- Refreshed screenshots for README and configuration guide (existing TODOs, #137).
- Reordering API keys in the list.

### Won't Have (This Phase)
- Support for Obsidian older than 1.14 (no fallback to the old tab).
- Jumping straight to a new key's page after "Create API key" (Obsidian offers no way to open a sub-page programmatically).
- A redesign of the permission matrix, path and tag editors — they keep their current look inside the new layout.
- Handling `trashFile` failures in kado-delete (issue #161).
- Mobile support (Kado is desktop-only).

## Detailed Feature Specifications

### Feature: API key list and per-key pages
**Description:** The API keys section lists every key. Each key opens its own sub-page holding everything that belongs to the key: name, secret, on/off, access mode, open-notes access, paths, tag rules, search tags, and deletion.

**User Flow:**
1. Vault owner clicks "Create API key" in the API keys section.
2. System creates the key, saves, shows a Notice, and the key appears in the list.
3. Vault owner opens the key's page from the list and configures it.
4. Vault owner renames or regenerates the key — the page stays open.
5. Vault owner deletes the key after confirmation — the system returns to the list without the key.

**Business Rules:**
- Rule 1: Each key page is identified by something that does not change when the key is renamed or regenerated.
- Rule 2: The list shows each key's name and whether it is disabled.
- Rule 3: A disabled key is refused at authentication exactly like an unknown key (existing server behaviour); its configuration is kept and applies again when it is switched back on.
- Rule 4: Key paths can only be chosen inside global paths, and a key's permissions can never exceed the matching global path (unchanged).
- Rule 5: The secret is shown only on the key's own page, never in the list or in search.

**Edge Cases:**
- No keys yet → the list shows an empty-state hint pointing to "Create API key"; the Permission test page says to create a key first.
- Empty key name → the list shows a placeholder name so the entry stays clickable.
- Two keys with the same name → both remain separately reachable.
- Key deleted while its page is open in another way (e.g. external config change) → the vault owner lands on the list, not on an empty page.
- Regenerate while a client is connected with the old secret → the old secret stops working immediately (unchanged).

## Success Metrics

### Key Performance Indicators
- **Adoption:** 100% of Kado settings that are plain rows are found by Obsidian's settings search under their name.
- **Engagement:** Not measured (local plugin, no telemetry).
- **Quality:** 0 regressions against the inventory in `research.md` (every control keeps its effect); the 5 listed defects do not reproduce; full test suite green.
- **Business Impact:** Kado complies with Kokoro ADR-032 and the Obsidian 1.13+ settings guidelines; the obsidianmd lint rule for declarative settings is enabled and passes.

### Tracking Requirements

Kado has no telemetry; success is verified by tests and a live check, not by events.

| Event | Properties | Purpose |
|-------|------------|---------|
| Settings search check (live) | search term, found setting | Verify searchability per setting |
| Inventory parity check (tests) | setting, value written, side effect | Verify behaviour parity |
| Defect re-test (tests + live) | defect id, result | Verify the five fixes |

---

## Constraints and Assumptions

### Constraints
- Obsidian 1.14.0 is the minimum app version; development uses the newest published Obsidian typings.
- Kado is desktop-only.
- The settings UI controls a security-relevant configuration: no change may widen access silently.
- Content Obsidian cannot express natively (permission matrix, path/tag editors, Permission test result) keeps its custom look and is not searchable.

### Assumptions
- Vault owners update Obsidian regularly; the MiYo user base is small enough to drop Obsidian < 1.14 (Kokoro ADR-032).
- Obsidian keeps showing the last compatible plugin version to users on older app versions.
- The existing configuration format is unchanged; no migration of stored settings is needed.

## Risks and Mitigations

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| A setting or side effect is lost in the migration | High | Medium | Inventory-based parity criteria; tests per setting; live check |
| Text fields lose focus on refresh | Medium | Medium | Explicit focus criterion; live check |
| Obsidian's declarative API changes again | Medium | Low | Follow the newest typings; lint rules for settings enabled |
| Vault owners on Obsidian < 1.14 are left behind | Low | Low | Minimum version declared; README states it |
| Custom editors behave differently inside sub-pages | Medium | Medium | Parity criteria cover add/remove/edit; live check of each page |

## Open Questions

- [x] Minimum Obsidian version — decided: 1.14.0
- [x] Scope of pre-existing defects — decided: all five in scope
- [x] Jump to new key page — decided: dropped, Notice instead
- [x] trashFile handling — decided: separate issue #161

---

## Supporting Research

### Competitive Analysis
platers/obsidian-linter is a declarative-only plugin (general rows first, sections, sub-page per rule, list page with a dialog for adding). Kokoro ADR-032 surveyed further plugins; the MiYo plugins converge on the same layout (brand header as the first headingless row).

### User Research
No formal research. Evidence: Kokoro ADR-032 (MiYo house decision), Obsidian developer guidelines for settings, and the defects found in the code inventory (`research.md`).

### Market Data
Obsidian 1.13.0 (2026-05-28) introduced the API; only declarative plugins are indexed by settings search.
