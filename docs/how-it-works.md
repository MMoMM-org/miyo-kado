# How It Works

## Architecture

Kado follows a four-layer architecture with clean boundaries. No layer imports from the one above it.

```
MCP Client -> [MCP API Handler] -> [Kado Core] -> [Obsidian Interface] -> Vault
```

| Layer | Responsibility | Imports |
|-------|---------------|---------|
| **MCP API Handler** | HTTP transport, auth, rate limiting, request/response mapping | MCP SDK, Express |
| **Kado Core** | Permission gates, routing, concurrency guard | Nothing external |
| **Obsidian Interface** | Vault adapters for notes, frontmatter, files, inline fields, search | Obsidian API |
| **Types** | Canonical request/result/error types shared across layers | Nothing |

The core layer has zero dependencies on Obsidian or the MCP SDK. This means the entire permission model can be tested without either runtime.

## Security Model

Every request passes through five gates in order. The first denial stops the chain.

| # | Gate | Purpose |
|---|------|---------|
| 0 | `authenticate` | Bearer token must match an enabled API key |
| 1 | `global-scope` | Path must be inside the global whitelist (or outside the blacklist) |
| 2 | `key-scope` | Path must be inside the key's own scope |
| 3 | `datatype-permission` | Key must have the required CRUD flag for the data type |
| 4 | `path-access` | Final path-traversal and validation check |

After the chain allows a note operation, **tag rules** (`tag-access`) filter by the note's tags: *Only notes tagged* and *Never notes tagged*, global and per key, deny wins. They can only remove access, never grant it, and they do not apply to attachments (`file`). See [Configuration -- Tag rules](configuration.md#tag-rules).

Global security and each API key independently configure **whitelist** or **blacklist** mode. Both scopes can also list **search tags**, which only limit which tags `kado-search` may filter by.

## Enforcement Logic

Kado's guiding principle: **Global defines the ceiling. Keys define the subset.** Every request is evaluated against *both* layers and both must agree. A key can never exceed what global permits -- it can only further restrict.

### The Two-Layer Check

For every incoming MCP request, Kado does this in order:

1. **Authenticate the caller.** The Bearer token must match an enabled API key. If not -> denied at gate `authenticate`.
2. **Resolve the global scope for the request path.** The global list mode decides how to interpret the paths list:
   - *Whitelist mode:* find a path entry that matches the request path. If no match -> denied at gate `global-scope`. If matched, the entry's permissions become the **global ceiling** for this request.
   - *Blacklist mode:* find a path entry that matches. If no match -> the request path is *not listed as forbidden*, so the global ceiling is **full access**. If matched, the entry's permissions are **inverted** and applied as blocks -- a `true` value means "this operation is blocked", a `false` value means "not blocked".
3. **Check the global ceiling for the requested data type and operation.** For example, a request to update frontmatter at `allowed/doc.md` checks `global.allowed[FM].update`. If the ceiling says `false` -> denied at gate `datatype-permission` (sub-reason: global).
4. **Resolve the key scope for the same path**, using the key's *own* list mode (independent of global). Same rules as step 2, but applied to the key's path list. If the path isn't in the key's scope -> denied at gate `key-scope`.
5. **Check the key's permission for the data type and operation.** Same as step 3, but against the key. If the key says `false` -> denied at gate `datatype-permission` (sub-reason: key).
6. **Final path-access validation** (traversal checks, canonicalization) at gate `path-access`.

Only if all gates pass is the request allowed. The result is effectively `global_permission AND key_permission` for every operation -- an intersection.

### The Four List-Mode Combinations

Because global and keys each have an independent whitelist/blacklist toggle, there are four possible combinations.

**Combo 1 -- Global=Whitelist, Key=Whitelist** (most common)

- *Global says:* "Only `allowed/**` with Note:CRUD is accessible."
- *Key says:* "Only `allowed/**` with Note:CR is accessible for this key."
- *Result:* The key can `Create` and `Read` notes in `allowed/**`. Straightforward intersection -- whatever is in both lists is allowed.

**Combo 2 -- Global=Whitelist, Key=Blacklist**

- *Global says:* "Only `allowed/**` with Note:CRUD is accessible."
- *Key says:* "Within what global allows, block Note:Update on `allowed/**`."
- *Enforcement:* Global whitelist resolves first -> only `allowed/**` Note:CRUD is in scope at all. Then the key's blacklist removes `Update` from that scope.
- *Result:* The key can `Create`, `Read`, `Delete` notes in `allowed/**`. `Update` is blocked by the key.

**Combo 3 -- Global=Blacklist, Key=Whitelist**

- *Global says:* "Everything is accessible except `secret/**`."
- *Key says:* "Only `allowed/**` with Note:CR is accessible for this key."
- *Enforcement:* Global blacklist resolves first -> every path except `secret/**` is eligible. The key's whitelist then narrows that to just `allowed/**` Note:CR.
- *Result:* The key can `Create` and `Read` notes in `allowed/**`. Everything else is denied either by the global blacklist (`secret/**`) or because the key's whitelist doesn't list it.

**Combo 4 -- Global=Blacklist, Key=Blacklist**

- *Global says:* "Everything is accessible except `secret/**`."
- *Key says:* "Within what global allows, block Note:Delete on `drafts/**`."
- *Enforcement:* Global blacklist removes `secret/**` entirely. The key's blacklist then additionally removes `Delete` from `drafts/**`.
- *Result:* The key can access everything except `secret/**` (global block) and cannot delete notes in `drafts/**` (key block). Everything else is allowed.

## Whitelist / Blacklist Mode Flip

Switching the **Access mode** dropdown between Whitelist and Blacklist **does not change any permission values**. It only changes how the same config is *interpreted*. This means you can switch the mode without losing your configuration.

Same config, two interpretations:

| Config value | Whitelist mode | Blacklist mode |
|--------------|----------------|----------------|
| `true` | Permission is **granted** | Permission is **not blocked** |
| `false` | Permission is **not granted** | Permission is **blocked** |

**Example** -- a path with `Note: C=true, R=true, U=false, D=disabled`:

- **In Whitelist mode**: user can `Create` and `Read` notes. Cannot `Update` (not selected). `Delete` unavailable.
- **In Blacklist mode** (same booleans): `Create` and `Read` are *not blocked* = allowed. `Update` is *explicitly blocked*. `Delete` still unavailable.

Effective permissions are identical -- the mental model differs. Whitelist is "list what's allowed"; blacklist is "list what's forbidden". Pick whichever reads more naturally for your setup.

## Scope Intersection

A request must pass **both** the global scope and the key scope. The effective permission is the intersection:

```
Global: Calendar (Read only)
Key:    Calendar (Read + Write)
Result: Calendar (Read only)  -- global wins
```

```
Global: Calendar, Atlas, 100 Inbox
Key:    Calendar only
Result: Calendar only  -- key restricts further
```

### Edge Case: Global Security Changed After Key Config

If you grant a key a permission (e.g. `Note: Update` on `allowed/**`), and later **remove** that permission from Global security:

1. **The key's stored config is not rewritten.** Each scope stores only its own values -- cross-referencing happens at render time.
2. **The UI shows a greyed-out checkbox** on the stale permission so you can see it was granted but is no longer available globally.
3. **At runtime, the enforcement engine denies the request.** Global wins -- `key.update=true AND global.update=false` -> denied.
4. **If you re-enable the permission globally**, the key's previous selection becomes active again automatically.

You can safely tighten Global security without touching individual keys -- restrictions propagate immediately at runtime.

## Key Properties to Remember

- **Global is the ceiling.** A key can never grant itself more than global allows.
- **The list mode is only a rendering/interpretation choice**, not a stored permission. Flipping the toggle never changes the underlying boolean values.
- **Both layers are always checked**, regardless of their individual modes.
- **Denials include the gate name in the audit log** (`gate` field; full list in the [Audit Log](#audit-log) field table).
- **Default-deny stays default-deny.** If any layer has no matching path in whitelist mode, the request is denied. There is no fallback.

## Audit Log

Kado writes one JSON object per line (NDJSON) to `<log-directory>/kado-audit.log`. Each tool call that reaches the permission checks gets one entry: `allowed`, `denied`, or -- for `kado-read`, `kado-write`, `kado-delete` and `kado-rename` -- `failed` when the call passed the checks and then failed (stale `expectedModified`, file not found, adapter error). **Content is never logged**: only metadata (who, what, where, decision).

Not recorded: calls without an API key, calls whose arguments are rejected before the permission checks (`VALIDATION_ERROR` from argument parsing), requests refused by the rate limiter, and failures of `kado-search`, `kado-graph`, `kado-graph-audit` and `kado-open-notes` after an allowed check.

Example lines:

```json
{"timestamp":"2026-03-31T14:29:06.365+02:00","apiKeyId":"kado_9e1d88c0","operation":"note","dataType":"note","path":"Projects/doc.md","decision":"allowed","durationMs":3}
{"timestamp":"2026-03-31T14:29:07.100+02:00","apiKeyId":"kado_9e1d88c0","operation":"frontmatter","dataType":"frontmatter","path":"Projects/doc.md","decision":"denied","gate":"datatype-permission"}
{"timestamp":"2026-03-31T14:29:08.250+02:00","apiKeyId":"kado_9e1d88c0","operation":"note","dataType":"note","path":"Projects/doc.md","decision":"failed","code":"CONFLICT","reason":"editor-unsaved"}
```

| Field | When present | Description |
|-------|--------------|-------------|
| `timestamp` | always | ISO 8601 with local timezone offset |
| `apiKeyId` | always | Truncated key ID of the caller |
| `operation` | always | The request's `operation` argument. For read, write, delete and rename this is the data type (`note`, `frontmatter`, `dataview-inline-field`, `file`, `tags`, `folder`); for search and graph calls the search/graph operation (`byName`, `listDir`, `backlinks`, ...); `openNotes` for `kado-open-notes` |
| `dataType` | all but open-notes | Data type the permission check used: `note` / `frontmatter` / `dataview-inline-field` / `file` (search, graph, `tags` reads and folder deletes count as `note`); for rename the rename data type (`note`, `file` or `folder`) |
| `path` | when the call has a path | Vault-relative path; for rename the source path |
| `query` | search, rename, open-notes | Search query; for rename the target path; for open-notes the scope |
| `decision` | always | `allowed`, `denied` or `failed` |
| `gate` | `denied` only | Which check rejected the request (`authenticate`, `global-scope`, `key-scope`, `datatype-permission`, `path-access`, `tag-access`, `folder-scope-neutrality`, `feature-gate` for open notes, or `timeout` for a rename whose link-update dialog was not answered) |
| `code` | `failed` only | Canonical error code, e.g. `CONFLICT`, `NOT_FOUND`, `VALIDATION_ERROR`, `INTERNAL_ERROR` |
| `reason` | `failed` with `code` `CONFLICT` | Why the write conflicted: `modified-mismatch`, `modified-required`, `editor-unsaved`, `heading-moved` or `already-exists` (see [Conflict reasons](api-reference.md#conflict-reasons)) |
| `durationMs` | `allowed` only | Time the call took, at least 1 |
| `permittedCount` | `allowed` open-notes only | Number of open notes returned after filtering |
| `bodyTouched` | `allowed` writes only | `true` on partial note writes, `false` on frontmatter writes (body byte-identical); absent otherwise |
| `mode` | `allowed` partial note writes | Partial write mode (`append`, `prepend`, `insertUnderHeading`, `replaceSection`, `replaceRange`) |

`failed`, `code` and `reason` are available from Kado 1.5.0.

When the log reaches **Max log size** (configured in the **Audit logging** section of Kado's settings), the file is rotated (`kado-audit.log.1`, `.2`, ...) and older rotations beyond **Max retained logs** are deleted.

## Status Bar Indicator

The audit log is the permanent record; the status bar is the live, glanceable companion. Kado renders the 門 gate glyph in Obsidian's status bar (desktop only) so external MCP access is never fully invisible.

The glyph's colour conveys state, and the tooltip carries the same text (colour is never the only signal, and it names only the acting **key**, never the note path -- that detail lives in the audit log):

| State | Colour | Meaning |
|-------|--------|---------|
| Listening | muted | Server up and idle. Tooltip: `Kado: listening :<port> · N keys` |
| Off | faint | Server disabled / not running |
| Bind error | red | Server could not bind its port |
| Read | accent, throbbing | A read / search / open-notes call is running (`Kado: read — key '<name>'`) |
| Write | amber, throbbing | A mutating call -- write / delete / rename -- is running (`Kado: write — key '<name>'`) |
| Denied | red, steady | The last call was rejected; lingers a few seconds with the gate name, then self-clears |

Read/write throbs are brief; a burst of calls keeps the glyph lit because each call extends the window. A denial lingers longer so you notice it, then clears on its own -- no click needed. Clicking the glyph opens Kado's settings (and nothing else). The indicator reflects permission decisions and successful access; a permitted read, write, delete or rename that then fails (e.g. `NOT_FOUND`, `CONFLICT`) is recorded in the audit log as `failed` but does not animate the bar.
