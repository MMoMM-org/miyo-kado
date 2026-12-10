---
title: "Spec 011 live checklist (T4.2)"
status: pending
---

# Live checklist: declarative settings (spec 011, T4.2)

Run on the host with the test vault `test/MiYo-Kado` open in Obsidian ≥ 1.14.
Record each result as ✅ / ❌ (+ what the UI showed). Notes created in the vault
during the test are not committed.

## Setup

1. In the repo on the host: `npm run build` (copies `main.js`, `styles.css`, `manifest.json` into the test vault).
2. In Obsidian: Settings → Community plugins → switch **Kado** off and on again (a hot reload is not enough for the settings UI).
3. Note the Obsidian version (Settings → About): ______

## A. Shape and sidebar

| # | Check | Expected | Result |
|---|---|---|---|
| A1 | Sidebar entry in Settings | **門** icon next to "Kado" (light **and** dark theme) | |
| A2 | First row | Brand header: name, version, author, Documentation link, tagline, hanko on the right; name not shown twice; no heading above it | |
| A3 | Below the header | Status and Enable rows without a heading, then sections Server, API keys, Rename, Audit logging, Developer, Backup & restore | |
| A4 | After the sections | Sub-pages **Global security** and **Permission test** (open with ›) | |
| A5 | No old tab bar | No row of tabs, no scroll arrows anywhere | |

## B. Search (Obsidian settings search box)

| # | Query | Expected hit | Result |
|---|---|---|---|
| B1 | `Rate limit` | Server → rate-limit rows | |
| B2 | `Audit logging` | Audit logging section | |
| B3 | `token` | API key rows (key pages) | |
| B4 | `dry run` / `simulate` | Permission test page | |
| B5 | `Kado v` / the tagline | header row is **not** a hit | |
| B6 | the beginning of a key secret | **no** hit (secret not indexed) | |

## C. Controls and focus

| # | Check | Expected | Result |
|---|---|---|---|
| C1 | Type `8080` slowly into Port (server stopped) | focus stays, all digits land | |
| C2 | Type into both rate-limit fields | focus stays | |
| C3 | Enter `0` as Port | message shown, value not saved | |
| C4 | Enable on | server starts, Status row and status bar update | |
| C5 | Port / Connection type while running | disabled (cannot edit) | |
| C6 | Enable off | server stops, status bar updates | |
| C7 | Connection type Public (stopped) | Bind address row appears; back to Local → row hidden | |
| C8 | Audit logging off → on | "View audit log" row hidden → shown | |
| C9 | Obsidian "Automatically update internal links" off | Rename opt-in row shown; turning it on asks for confirmation; cancel leaves it off | |

## D. API keys

| # | Check | Expected | Result |
|---|---|---|---|
| D1 | Create API key | Notice "… open it below to set permissions"; new key in the list | |
| D2 | Open the key page | rows: Key management (Enabled, Key name, API key + Copy, Regenerate key), Permissions, Paths, Search tags, Danger zone | |
| D3 | Rename the key (type, then Enter / leave the field) | focus stays while typing; list shows the new name; page stays open | |
| D4 | Copy | secret in clipboard | |
| D5 | Regenerate key → confirm | new secret; still on the same page | |
| D6 | Enabled off | list shows "Disabled"; status bar key count drops; an MCP client with that key is refused | |
| D7 | Enabled on again | list without "Disabled"; count back | |
| D8 | Add path (key page) | picker limited to the global paths | |
| D9 | Delete API key → Delete key → confirm | back to the list, key gone, status bar count updated | |
| D10 | Delete / Regenerate buttons | red (destructive) style | |

## E. Global security and Permission test

| # | Check | Expected | Result |
|---|---|---|---|
| E1 | Global security: Access mode toggle | open-notes wording switches between allow/block | |
| E2 | Blacklist, no paths, no search tags | warning row on the page; warning mark on the "Global security" entry | |
| E3 | Permission test: choose key, operation, path | ALLOWED/DENIED verdict updates while typing; focus stays | |
| E4 | Leave Permission test, open it again | form keeps its values and result | |
| E5 | Rename operation | field label "Source path" + "Target path" row | |

## F. Backup & restore

| # | Check | Expected | Result |
|---|---|---|---|
| F1 | Export configuration | JSON file downloaded | |
| F2 | Import configuration (the exported file, change one value first) | confirmation dialog; after confirm the new values show at once, no reopen needed | |

## G. Automated live tests

`npm run test:live 2>&1 | tee live-test.log` — all green (paste the summary or leave the log in the repo root).

| Result | |
|---|---|
