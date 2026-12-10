# Kado API Reference

Kado exposes an MCP (Model Context Protocol) server over Streamable HTTP transport. Clients send JSON-RPC requests to a single endpoint and authenticate with Bearer tokens. Eight tools are available: `kado-read`, `kado-write`, `kado-delete`, `kado-rename`, `kado-search`, `kado-open-notes`, `kado-graph`, and `kado-graph-audit`.

> **Optional `_hints`.** Any tool response (success or error) may include an additive `_hints` array — next-step suggestions for the calling agent, e.g. `{ "do": "kado-read", "with": { "operation": "note", "path": "…" }, "why": "…" }`. Hints are derived purely from the current request and result (no server-side state), are advisory, and can be safely ignored. They never change the rest of the response shape.

---

## Transport

| Property | Value |
|---|---|
| Protocol | MCP over Streamable HTTP |
| Endpoint | `POST /mcp` (tool calls), `GET /mcp` (server-sent events) |
| Content-Type | `application/json` |
| Body limit | 1 MB |
| Session mode | Stateless (no session IDs) |
| CORS | Disabled (`origin: false`) |
| DELETE /mcp | Returns `405` — session termination not supported |

---

## Authentication

Every request must include a Bearer token in the `Authorization` header. Tokens are UUIDs prefixed with `kado_`.

```
Authorization: Bearer kado_a1b2c3d4-e5f6-7890-abcd-ef1234567890
```

The token must match an enabled API key in the plugin configuration. Validation uses constant-time comparison to prevent timing attacks.

**Failure response** (HTTP 401):

```json
{"error": "Missing or invalid authorization"}
```

---

## Rate Limiting

Per-IP, fixed-window rate limiting. Every response includes rate-limit headers (unless throttling is disabled — see below).

| Header | Description |
|---|---|
| `RateLimit-Limit` | Max requests per window (the configured value) |
| `RateLimit-Remaining` | Requests remaining in current window |
| `RateLimit-Reset` | Seconds until the window resets |
| `Retry-After` | Seconds to wait (only on 429) |

**The MCP handshake has its own budget.** An `initialize` request is counted in a separate per-IP bucket with a floor of **30 requests per window** (a higher configured cap wins). The runtime opens its MCP connections once at session start and does not retry them, so a throttled handshake costs that session every Kado tool for its whole lifetime — where a throttled tool call costs it a few seconds. The separate bucket means a burst of `kado-read`s cannot lock out the next session's connect. Handshakes are still bounded, so the pre-auth endpoint is not unlimited.

**Limits:** configurable in the **Server** section of Kado's settings — **default 20 requests per 5-second window per IP**. Both the request cap and the window length can be tuned, and changes apply live (no server restart). Set the request cap to **`0` to disable throttling entirely**; when disabled the server skips counting and omits all `RateLimit-*` headers. The `RateLimit-Reset` / `Retry-After` values scale with the configured window.

**Exceeded response** (HTTP 429):

```json
{"error": "Too many requests"}
```

Pushbacks are not written to the audit log — that log records gate decisions, and the throttle rejects a request before it reaches the permission chain. With **Debug logging** enabled (**Developer** section of Kado's settings) each 429 emits a console line instead:

```
[Kado] Rate limit exceeded {"ip":"127.0.0.1","bucket":"default","method":"POST","path":"/mcp","count":21,"max":20,"windowMs":5000,"retryAfterSeconds":3}
```

`bucket` is `handshake` for a rejected `initialize` and `default` for everything else.

Set the DevTools console filter to **Verbose** to see it. A burst of these right after a client starts up usually means several MCP clients sharing one source IP sent their traffic at the same moment — note that the limiter keys on IP alone, so separate API keys pointing at the same server share a bucket.

---

## Concurrency

Maximum 10 concurrent requests are processed at any time. When the limit is reached, the server responds immediately.

**Exceeded response** (HTTP 503):

```json
{"error": "Server busy"}
```

---

## Tool: kado-read

Read content from the Obsidian vault. Returns content along with file metadata. Use the `modified` timestamp from the response as `expectedModified` when writing updates.

### Operations

| Operation | Returns |
|---|---|
| `note` | Full markdown content as string |
| `frontmatter` | YAML metadata parsed as JSON object |
| `file` | Binary file content as base64 string |
| `dataview-inline-field` | Dataview inline fields as JSON object |

### Parameters

| Parameter | Type | Required | Description |
|---|---|---|---|
| `operation` | `"note" \| "frontmatter" \| "file" \| "dataview-inline-field"` | Yes | What to read |
| `path` | `string` | Yes | Vault-relative path, e.g. `"Calendar/2026-03-31.md"` |
| `mode` | `"firstXChars" \| "firstXWords" \| "section" \| "range"` | No | Partial-read mode. Only valid for `operation="note"`. Omit for a full read (unchanged behaviour). See [Partial reads](#partial-reads). |
| `limit` | `integer` | Conditional | Cap for the partial read. Required (positive integer) for `mode="firstXChars"` (Unicode code points) and `mode="firstXWords"` (words); ignored otherwise. |
| `heading` | `string` | Conditional | Heading text to target (first match). Used with `mode="section"`. Mutually exclusive with `headingPath`. |
| `headingPath` | `string[]` | Conditional | Hierarchical heading path (`["H1", "H2"]`) for disambiguating duplicate headings. Used with `mode="section"`. Mutually exclusive with `heading`. |
| `rangeBasis` | `"line" \| "char"` | Conditional | Unit for `start`/`end`. Required for `mode="range"`. `line`: 1-based, inclusive end. `char`: 0-based code points, exclusive end. |
| `start` | `integer` | Conditional | Start of the range. Required for `mode="range"`. `line`: 1-based; `char`: 0-based. |
| `end` | `integer` | Conditional | End of the range. Required for `mode="range"`. `line`: inclusive; `char`: exclusive. |

### Response Format

All read responses return a JSON object with:

| Field | Type | Description |
|---|---|---|
| `path` | `string` | Vault-relative path of the file |
| `content` | `string \| object` | File content (format depends on operation) |
| `created` | `number` | File creation timestamp (Unix ms) |
| `modified` | `number` | File modification timestamp (Unix ms) |
| `size` | `number` | File size in bytes |
| `truncated` | `boolean` | **Only present on partial reads** (`mode` set). `true` when more content remains after the returned slice, `false` when the slice reaches the end of what was asked for (see [`truncated` semantics](#partial-reads)). Absent entirely on full reads. |

### Examples

**Read a note:**

```json
// Request
{
  "method": "tools/call",
  "params": {
    "name": "kado-read",
    "arguments": {
      "operation": "note",
      "path": "Calendar/2026-03-31.md"
    }
  }
}

// Response content
{
  "path": "Calendar/2026-03-31.md",
  "content": "# March 31, 2026\n\nToday's notes...",
  "created": 1743379200000,
  "modified": 1743379500000,
  "size": 142
}
```

**Read frontmatter:**

```json
// Request arguments
{
  "operation": "frontmatter",
  "path": "Projects/kado.md"
}

// Response content
{
  "path": "Projects/kado.md",
  "content": {
    "title": "Kado Plugin",
    "tags": ["project", "obsidian"],
    "status": "active"
  },
  "created": 1743379200000,
  "modified": 1743379500000,
  "size": 2048
}
```

**Read a binary file:**

```json
// Request arguments
{
  "operation": "file",
  "path": "Attachments/diagram.png"
}

// Response content
{
  "path": "Attachments/diagram.png",
  "content": "iVBORw0KGgoAAAANSUhEUg...",
  "created": 1743379200000,
  "modified": 1743379500000,
  "size": 34521
}
```

**Read inline fields:**

```json
// Request arguments
{
  "operation": "dataview-inline-field",
  "path": "Tasks/review.md"
}

// Response content
{
  "path": "Tasks/review.md",
  "content": {
    "due": "2026-04-01",
    "priority": "high",
    "assignee": "alice"
  },
  "created": 1743379200000,
  "modified": 1743379500000,
  "size": 512
}
```

### Partial reads

Partial reads let a client fetch only part of a note's body instead of the whole thing. They apply **only to `operation="note"`** — supplying `mode` with any other operation returns `VALIDATION_ERROR`. When `mode` is omitted the read is byte-for-byte identical to a full read; the response omits `truncated`.

| Mode | Required params | Returns |
|---|---|---|
| `firstXChars` | `limit` (positive integer) | The first `limit` Unicode code points of the body. If `limit ≥ body length`, the full body is returned with `truncated: false`. |
| `firstXWords` | `limit` (positive integer) | The first `limit` words of the body, cut at the end of the last word (trailing whitespace/punctuation dropped). "Word" follows ICU word segmentation (`Intl.Segmenter`), so it is Unicode-aware and splits space-less scripts such as CJK. If `limit ≥` the body's word count, the full body is returned with `truncated: false`. The slice is a prefix, so a truncated read can be continued with a `char` `range` read at the offset from the response hint. |
| `section` | `heading` **or** `headingPath` (exactly one) | The content from the matched heading down to the next equal-or-higher heading (or EOF). `heading` matches the first heading with that text; `headingPath` disambiguates by H1 > H2 > … path. |
| `range` | `rangeBasis`, `start`, `end` | A slice addressed by line or character offsets (see basis rules below). |

**Range basis (ADR-4):**

- `rangeBasis: "line"` — `start` is a **1-based** line number, `end` is **inclusive**.
- `rangeBasis: "char"` — `start` is a **0-based** code-point offset, `end` is **exclusive**. Multibyte code points are never split.
- Out-of-range bounds **clamp** to the body (not an error). Inverted (`start > end`) or below-minimum bounds (`start < 1` for line basis, `start < 0` for char basis) are rejected with `VALIDATION_ERROR` at the mapper boundary.
- **Bounds caps:** `limit`, `start`, and `end` must each be ≤ 1,000,000,000, and `headingPath` must be ≤ 50 levels deep. Larger values are rejected with `VALIDATION_ERROR` (sanity bounds — no real note approaches them).

**`truncated` semantics:** every partial-read response carries `truncated: boolean`.

`truncated` means more content remains **after** the returned slice, so there is something to continue to. Text before the slice does not count.

- `firstXChars` — `true` when the body is longer than `limit`, else `false`.
- `firstXWords` — `true` when the body continues past the last returned word, else `false`.
- `section` — always `false`. A section is returned whole, however much of the note lies outside it.
- `range` — `true` when the body continues past the end of the slice; `false` when the slice reaches the end of the body, including when `end` was clamped.

When `truncated` is `true`, `_hints` carries a complete `mode: "range"` call for the next window of the same size. Following it repeatedly reaches the end of the body, where `truncated` becomes `false` and the hint stops.

A `section` mode that matches no heading returns `NOT_FOUND` naming the section — never a silent empty result.

**Backward compatibility:** omitting `mode` behaves exactly as before this feature shipped — a full body read with no `truncated` field.

**First N characters:**

```json
// Request arguments
{
  "operation": "note",
  "path": "Projects/kado.md",
  "mode": "firstXChars",
  "limit": 200
}

// Response content (body was longer than 200 code points)
{
  "path": "Projects/kado.md",
  "content": "# Kado Plugin\n\nAn MCP server for Obsidian...",
  "created": 1743379200000,
  "modified": 1743379500000,
  "size": 4096,
  "truncated": true
}
```

**Read one section by heading:**

```json
// Request arguments
{
  "operation": "note",
  "path": "Projects/kado.md",
  "mode": "section",
  "heading": "Roadmap"
}

// Response content (content from "## Roadmap" to the next equal-or-higher heading)
{
  "path": "Projects/kado.md",
  "content": "## Roadmap\n\n- [ ] Ship partial RW\n- [ ] Docs\n",
  "created": 1743379200000,
  "modified": 1743379500000,
  "size": 4096,
  "truncated": false
}
```

**Read a line range:**

```json
// Request arguments — lines 10 through 20 inclusive (1-based)
{
  "operation": "note",
  "path": "Projects/kado.md",
  "mode": "range",
  "rangeBasis": "line",
  "start": 10,
  "end": 20
}

// Response content
{
  "path": "Projects/kado.md",
  "content": "...lines 10-20 of the body...",
  "created": 1743379200000,
  "modified": 1743379500000,
  "size": 4096,
  "truncated": true
}
```

---

## Tool: kado-write

Write content to the Obsidian vault. Supports creating new files and updating existing files with optimistic concurrency control.

### Operations

| Operation | Content type | Description |
|---|---|---|
| `note` | `string` | Full markdown body |
| `frontmatter` | `object` | JSON object merged into YAML front matter |
| `file` | `string` | Base64-encoded binary data |
| `dataview-inline-field` | `object` | JSON object of key-value pairs |

### Parameters

| Parameter | Type | Required | Description |
|---|---|---|---|
| `operation` | `"note" \| "frontmatter" \| "file" \| "dataview-inline-field"` | Yes | What to write |
| `path` | `string` | Yes | Vault-relative path, e.g. `"100 Inbox/new-note.md"` |
| `content` | `string \| object` | Yes | Content to write (see content format below). For partial note writes, the text to add or use as the replacement. |
| `expectedModified` | `number` | Conditional | Required for updates. Omit only for creates. For partial note writes: **required** for `insertUnderHeading`/`replaceSection`/`replaceRange`; **optional** for `append`/`prepend` (lock-free). |
| `mode` | `"merge" \| "replace" \| "append" \| "prepend" \| "insertUnderHeading" \| "replaceSection" \| "replaceRange"` | No | Overloaded by operation. For `operation="frontmatter"`: `"merge"` (default) or `"replace"` — see [Frontmatter Write Modes](#frontmatter-write-modes). For `operation="note"`: one of the five partial-write modes — see [Partial writes](#partial-writes). Omit for a full-body note write (unchanged). Supplying a partial mode with any other operation returns `VALIDATION_ERROR`. |
| `heading` | `string` | Conditional | Heading text to target (first match). Used with `mode="insertUnderHeading"` or `"replaceSection"`. Mutually exclusive with `headingPath`. |
| `headingPath` | `string[]` | Conditional | Hierarchical heading path for disambiguation. Used with `mode="insertUnderHeading"` or `"replaceSection"`. Mutually exclusive with `heading`. |
| `rangeBasis` | `"line" \| "char"` | Conditional | Unit for `start`/`end`. Required for `mode="replaceRange"`. `line`: 1-based, inclusive end. `char`: 0-based code points, exclusive end. |
| `start` | `integer` | Conditional | Start of the range to replace. Required for `mode="replaceRange"`. |
| `end` | `integer` | Conditional | End of the range to replace. Required for `mode="replaceRange"`. |

### Content Format and Coercion

- **`note`** and **`file`**: content must be a string.
- **`frontmatter`** and **`dataview-inline-field`**: content should be a JSON object. If a JSON string is passed instead, Kado automatically parses it into an object (coercion). Prototype-pollution keys (`__proto__`, `constructor`) are stripped.

### Frontmatter Write Modes

The `mode` parameter controls how `operation="frontmatter"` reconciles the supplied object with what is already on the file. In both modes the markdown **body is byte-identical** before and after the write — only the YAML block changes.

| Mode | Behaviour |
|---|---|
| `"merge"` (default) | Deep-merge supplied keys with existing frontmatter. Plain objects recurse, arrays **replace** (no concat), scalars replace. Keys not present in the supplied object are preserved. |
| `"replace"` | Clear the existing frontmatter block entirely, then write the supplied object as-is. Keys absent from the supplied object are gone. |

**Why `merge` is the default:** lifecycle-style updates (e.g. flipping a single `state` field) are the dominant use case. `merge` lets callers express *"set these fields, leave the rest alone"* without round-tripping the full frontmatter. Use `replace` only when you genuinely want to overwrite the block — e.g. resetting a doc to a clean schema.

**Array semantics:** arrays always replace, never concatenate. `["#a", "#b"]` written over `["#x", "#y"]` results in `["#a", "#b"]`, not `["#x", "#y", "#a", "#b"]`. This matches the dominant use case where tag lists and similar arrays are intended as the new full value, not as additions. Perform set arithmetic client-side if you need additive behaviour.

**Concurrency:** the `expectedModified` requirement is unchanged — frontmatter updates still need a fresh read first.

**Audit log:** frontmatter writes are marked `bodyTouched: false` in audit entries so auditors can distinguish metadata-only writes from content writes.

### Partial writes

For `operation="note"`, the `mode` parameter selects a **partial write** that targets only part of the body instead of replacing the whole note. Partial writes apply **only to `operation="note"`** — supplying any of these modes with another operation returns `VALIDATION_ERROR`. When `mode` is omitted the write is a full-body write, byte-for-byte identical to before this feature shipped (the legacy `expectedModified`-based create-vs-update rule still applies).

| Mode | Required params | Behaviour |
|---|---|---|
| `append` | — | Add `content` after the last line of the body. |
| `prepend` | — | Insert `content` before the body (after the YAML frontmatter block, if any). |
| `insertUnderHeading` | `heading` **or** `headingPath` | Insert `content` at the **end** of the matched heading's section (just before the next equal-or-higher heading, or EOF). The heading line and surrounding sections are left unchanged. |
| `replaceSection` | `heading` **or** `headingPath` | Replace the **body** of the matched heading's section with `content`. The heading line itself is preserved; only the lines under it (up to the next equal-or-higher heading or EOF) are replaced. |
| `replaceRange` | `rangeBasis`, `start`, `end` | Replace the addressed line or character span with `content`. Same basis rules as partial reads (ADR-4): `line` is 1-based inclusive, `char` is 0-based exclusive code points. Unlike partial reads, a `start` past the end of the file is **rejected** (`VALIDATION_ERROR`), not clamped — writes never silently relocate or over-delete. |

**`expectedModified` rule (ADR-5):**

- `append` and `prepend` are **lock-free** — `expectedModified` is **optional**. They are additive and conflict-tolerant (fire-and-forget capture); omitting it skips the optimistic-lock check.
- `insertUnderHeading`, `replaceSection`, and `replaceRange` **require** `expectedModified`. Omitting it returns `VALIDATION_ERROR`. These modes mutate existing spans, so lost-update protection is mandatory.

**Empty content deletes:** for `replaceSection` and `replaceRange`, an empty `content` string **deletes** the addressed span — this is valid, not an error. (`insertUnderHeading` with empty content is a no-op.)

**Dirty-editor guard (applies to all modes):** if the target file is open in Obsidian with **unsaved** changes, every write mode — including lock-free `append`/`prepend` — returns `CONFLICT` with `reason: "editor-unsaved"` (plus a user-facing Notice) and makes **no** change. Re-reading alone does not resolve it: the note must be saved (Obsidian auto-saves about 2 s after the last keystroke) or closed first. Live editor keystrokes are never silently overwritten.

**Concurrency classification:** a partial write is **always** treated as a note **update** (never a create), regardless of whether `expectedModified` is present (ADR-2). It checks `note.write` (update) permission and never reports "note already exists".

**Errors:**

| Code | When |
|---|---|
| `VALIDATION_ERROR` | Malformed mode/param combo: unknown mode, missing/invalid range bounds, inverted range, a bound above the caps, a `replaceRange` `start` past EOF, both or neither of `heading`/`headingPath`, non-string `content` for a partial write, or a required `expectedModified` omitted for insert/replace. Caught at the mapper boundary (or, for past-EOF ranges, in the adapter). |
| `NOT_FOUND` | The target heading/section does not exist (for `insertUnderHeading`/`replaceSection`). Never a silent append. |
| `CONFLICT` | Stale `expectedModified` (insert/replace; `reason: "modified-mismatch"`), the file is open and dirty (any mode; `reason: "editor-unsaved"`), **or** the heading index moved since it was read (stale-cache guard; `reason: "heading-moved"`). No mutation occurs. See [Conflict reasons](#conflict-reasons). |
| `FORBIDDEN` | The key lacks `note.write` (writes) — partial writes use the same permission as full note writes. |

**Audit log:** partial writes are recorded with `bodyTouched: true` and the `mode` value, so auditors can see which span-level operation ran.

**Backward compatibility:** omitting `mode` on a note write behaves exactly as before — a full-body write using the legacy create-vs-update discrimination on `expectedModified`.

#### Migration notes (partial read/write rollout)

Partial read/write is **purely additive** — clients that never send `mode` are unaffected. Three things changed at the edges and are worth noting if you parse responses or error text:

- **`truncated` is conditional.** It appears on `kado-read` responses **only** when a partial `mode` was requested, and is **absent** on full reads. Check for presence (e.g. `"truncated" in response`) rather than assuming the field exists.
- **New `mode` values.** `kado-write`'s `mode` enum gained `append`/`prepend`/`insertUnderHeading`/`replaceSection`/`replaceRange` alongside the existing frontmatter `merge`/`replace`. The field is interpreted per `operation`.
- **Validation tightened.** Supplying `mode` on an operation that doesn't support it now returns `VALIDATION_ERROR` (previously some combinations were silently ignored). Error **codes** are stable; error **message text** is not a contract — match on `code`, not on the message string.

**Append to a note (lock-free):**

```json
// Request arguments — expectedModified optional for append
{
  "operation": "note",
  "path": "Calendar/2026-03-31.md",
  "mode": "append",
  "content": "\n- Captured at 14:05: follow up with Alice"
}

// Response content
{
  "path": "Calendar/2026-03-31.md",
  "created": 1743379200000,
  "modified": 1743380400000
}
```

**Insert under a heading (expectedModified required):**

```json
// Request arguments
{
  "operation": "note",
  "path": "Projects/kado.md",
  "mode": "insertUnderHeading",
  "heading": "Roadmap",
  "content": "- [ ] Document partial RW contract",
  "expectedModified": 1743379500000
}

// Response content
{
  "path": "Projects/kado.md",
  "created": 1743379200000,
  "modified": 1743380500000
}
```

**Replace a line range (empty content deletes it):**

```json
// Request arguments — delete lines 5 through 8 inclusive
{
  "operation": "note",
  "path": "Projects/kado.md",
  "mode": "replaceRange",
  "rangeBasis": "line",
  "start": 5,
  "end": 8,
  "content": "",
  "expectedModified": 1743380500000
}

// Response content
{
  "path": "Projects/kado.md",
  "created": 1743379200000,
  "modified": 1743380600000
}
```

### Path and Filename Restrictions

The `path` parameter is validated in two layers. Non-LLM callers (scripts, Python clients, etc.) must handle both — the second layer returns a generic `INTERNAL_ERROR` without explaining which character caused the failure.

**Layer 1 — Kado path validator (returns `VALIDATION_ERROR` with an explicit message):**

| Rule | Example of rejected input |
|---|---|
| Path must not be empty | `""` |
| Path must not contain null bytes | `"note\0.md"` (literal NUL), `"note%00.md"` (URL-encoded) |
| Path must not contain traversal segments | `"../secrets.md"`, `"a/../b.md"`, `"%2e%2e/b.md"` |

Leading `/` and duplicate `/` are normalized away silently (they are not errors).

**Layer 2 — Obsidian / OS filesystem (surfaces as `INTERNAL_ERROR` with message `"An unexpected error occurred"`):**

Obsidian rejects the following characters anywhere in a filename, on every platform, for vault portability:

```
\  :  *  ?  "  <  >  |
```

Additional platform and markdown-link caveats:

- `/` is always the path separator, never a literal character in a name segment.
- `#`, `^`, `[`, `]` are technically accepted on disk but break internal `[[wikilinks]]` and tag lookups — avoid them.
- Trailing spaces and trailing dots in a name segment are rejected or silently stripped by Windows filesystems.
- Reserved Windows device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`) are rejected even on macOS/Linux vaults that sync to Windows.

**Practical guidance for callers without an LLM in the loop:**

- Replace `:` in timestamps with `-` before calling `kado-write` (e.g. `"2026-04-20 11:48:29"` → `"2026-04-20 11-48-29"`).
- Strip or substitute any of `\ : * ? " < > |` from user-supplied filenames before sending the request.
- Treat an `INTERNAL_ERROR` on a create request as "probably an illegal filename character" and retry with a sanitized name.

### Create vs Update Flow

Kado uses the `expectedModified` parameter to distinguish creates from updates and to prevent lost-update conflicts.

| Scenario | `expectedModified` | File exists | Result |
|---|---|---|---|
| Create new file | Omitted | No | File created |
| Create new file | Omitted | Yes | **CONFLICT**, `reason: "modified-required"` — read first to update it, or choose another path to create |
| Create new file | Omitted | No, but appears before the write lands | **CONFLICT**, `reason: "already-exists"` |
| Update existing | Set to `modified` from prior read | Yes, mtime matches | File updated |
| Update existing | Set to `modified` from prior read | Yes, mtime differs | **CONFLICT**, `reason: "modified-mismatch"` — re-read required |
| Update existing | Set to `modified` from prior read | No (deleted since the read) | **CONFLICT**, `reason: "modified-mismatch"` |

Kado cannot tell a create from an update that forgot `expectedModified`, so a create on a path that is already taken answers `modified-required`, not `already-exists`. Its hint names both ways out.

**Recommended workflow:**

1. Call `kado-read` to get the current file content and `modified` timestamp.
2. Call `kado-write` with `expectedModified` set to the `modified` value from step 1.
3. If you receive a `CONFLICT` error, act on its `reason` (see [Conflict reasons](#conflict-reasons)): re-read and retry for `modified-mismatch` / `modified-required` / `heading-moved`; ask the user to save or close the note for `editor-unsaved`; pick another path for `already-exists`.

**Implicit parent-folder creation (`mkdir -p`).** Creating a note or file at a path whose parent folders don't exist yet **creates them automatically** — writing `Projects/2026/Q1/plan.md` when `Projects/2026/Q1/` is absent just works. There is no separate "create folder" operation and no need to pre-create the directory. Folders only come into existence as parents of a written file; Kado does not create empty folders on their own. The folder creation happens within the path you are already permitted to write, so it grants no access the write itself did not already have.

### Response Format

| Field | Type | Description |
|---|---|---|
| `path` | `string` | Vault-relative path of the written file |
| `created` | `number` | File creation timestamp (Unix ms) |
| `modified` | `number` | New modification timestamp (Unix ms) |

### Examples

**Create a new note:**

```json
// Request arguments
{
  "operation": "note",
  "path": "100 Inbox/new-idea.md",
  "content": "# New Idea\n\nCapture this thought..."
}

// Response content
{
  "path": "100 Inbox/new-idea.md",
  "created": 1743380000000,
  "modified": 1743380000000
}
```

**Update frontmatter (with concurrency guard, default merge mode):**

```json
// Existing frontmatter on disk:
//   status: pending
//   owner: marcus
//   tags: [#project/kado]
//
// Request arguments
{
  "operation": "frontmatter",
  "path": "Projects/kado.md",
  "content": {"status": "complete", "completedAt": "2026-04-01"},
  "expectedModified": 1743379500000
}
//
// Resulting frontmatter on disk (mode defaults to "merge"):
//   status: complete                ← updated
//   owner: marcus                   ← preserved (not in request)
//   tags: [#project/kado]           ← preserved (not in request)
//   completedAt: 2026-04-01         ← added

// Response content
{
  "path": "Projects/kado.md",
  "created": 1743379200000,
  "modified": 1743380100000
}
```

**Reset frontmatter to a clean schema (mode="replace"):**

```json
// Request arguments
{
  "operation": "frontmatter",
  "path": "Projects/kado.md",
  "content": {"status": "archived", "archivedAt": "2026-04-01"},
  "expectedModified": 1743380100000,
  "mode": "replace"
}
//
// Resulting frontmatter on disk:
//   status: archived
//   archivedAt: 2026-04-01
//   (all previously-present keys are gone)
```

**CONFLICT error (mtime mismatch):**

```json
{
  "code": "CONFLICT",
  "reason": "modified-mismatch",
  "message": "File was updated in the background. Re-read before retrying.",
  "_hints": [
    {
      "do": "kado-read",
      "with": { "operation": "note", "path": "Projects/doc.md" },
      "why": "The file changed since your last read. Re-read it, then retry with the new \"modified\" value as expectedModified."
    }
  ]
}
```

**CONFLICT error (update without expectedModified, or a create on a path that is already taken):**

```json
{
  "code": "CONFLICT",
  "reason": "modified-required",
  "message": "expectedModified is required when updating an existing file. Read the file first to get the current modified timestamp."
}
```

---

## Tool: kado-delete

Remove content from the Obsidian vault. Notes and files are moved to the user's configured trash (respects the Obsidian "Deleted files" setting — system trash, `.trash/` folder, or permanent). Frontmatter delete removes specific keys from YAML metadata using the JavaScript `delete` operator (removes the property, not set-to-null). `expectedModified` is always required for optimistic concurrency — deletes are irreversible, so a stale state guard is non-optional.

### Operations

| Operation | Behavior |
|---|---|
| `note` | Trash the markdown file via `fileManager.trashFile` |
| `file` | Trash the binary file via `fileManager.trashFile` |
| `frontmatter` | Remove specified keys from YAML frontmatter (requires `keys` array) |
| `folder` | Trash an **empty** folder via `fileManager.trashFile`. A non-empty folder returns `VALIDATION_ERROR` (`"Folder not empty"`) — there is **no recursive delete**; remove the contents first. `expectedModified` is not required (a folder has no timestamp). |
| `dataview-inline-field` | **Not supported** — returns `VALIDATION_ERROR`. Regex-based line removal is too risky for a destructive operation; use `kado-write` with the field removed instead. |

### Parameters

| Parameter | Type | Required | Description |
|---|---|---|---|
| `operation` | `"note" \| "file" \| "frontmatter" \| "folder" \| "dataview-inline-field"` | Yes | What to delete. `dataview-inline-field` is rejected with `VALIDATION_ERROR`. |
| `path` | `string` | Yes | Vault-relative path (the folder path for `operation: "folder"`) |
| `expectedModified` | `number` | Conditional | Required for `note`/`file`/`frontmatter` — the `modified` timestamp from a prior read (CONFLICT if the file changed since). **Not required for `folder`** (empty-only is the safety). |
| `keys` | `string[]` | Conditional | Required and non-empty when `operation: "frontmatter"`. Array of frontmatter keys to remove. Ignored for `note`/`file`/`folder`. |

### Response Format

| Field | Type | When set | Description |
|---|---|---|---|
| `path` | `string` | Always | Vault-relative path of the deleted target |
| `modified` | `number` | Only for `frontmatter` | New `modified` timestamp of the file after key removal. Omitted for `note`/`file` deletes (file no longer exists). |

### Delete Flow

1. Call `kado-read` to get the current `modified` timestamp.
2. Call `kado-delete` with `expectedModified` set to that value.
3. On `CONFLICT` (`reason: "modified-mismatch"`), re-read and retry (the file was modified between your read and delete).
4. On `NOT_FOUND`, the target doesn't exist — nothing to delete.

### Examples

**Delete a note:**

```json
// Request arguments
{
  "operation": "note",
  "path": "100 Inbox/stale-draft.md",
  "expectedModified": 1743379500000
}

// Response content
{
  "path": "100 Inbox/stale-draft.md"
}
```

**Delete a binary file:**

```json
// Request arguments
{
  "operation": "file",
  "path": "Attachments/old-screenshot.png",
  "expectedModified": 1743379500000
}

// Response content
{
  "path": "Attachments/old-screenshot.png"
}
```

**Delete frontmatter keys (other keys preserved):**

```json
// Request arguments
{
  "operation": "frontmatter",
  "path": "Projects/kado.md",
  "expectedModified": 1743379500000,
  "keys": ["draft", "obsolete-field"]
}

// Response content
{
  "path": "Projects/kado.md",
  "modified": 1743380200000
}
```

**Delete an empty folder (no `expectedModified` needed):**

```json
// Request arguments
{
  "operation": "folder",
  "path": "100 Inbox/archived-project"
}

// Response content
{
  "path": "100 Inbox/archived-project"
}
```

**VALIDATION_ERROR — folder not empty (no recursive delete):**

```json
// Request arguments
{
  "operation": "folder",
  "path": "100 Inbox/active-project"
}

// Response content
{
  "code": "VALIDATION_ERROR",
  "message": "Folder not empty: 100 Inbox/active-project (3 item(s) — delete its contents first)"
}
```

**VALIDATION_ERROR — dataview-inline-field not supported:**

```json
// Request arguments
{
  "operation": "dataview-inline-field",
  "path": "Tasks/review.md",
  "expectedModified": 1743379500000
}

// Response content
{
  "code": "VALIDATION_ERROR",
  "message": "mapDeleteRequest: operation must be one of note|frontmatter|file (got 'dataview-inline-field')"
}
```

**VALIDATION_ERROR — frontmatter delete without keys:**

```json
// Request arguments
{
  "operation": "frontmatter",
  "path": "Projects/kado.md",
  "expectedModified": 1743379500000
}

// Response content
{
  "code": "VALIDATION_ERROR",
  "message": "mapDeleteRequest: frontmatter delete requires a non-empty \"keys\" array"
}
```

**CONFLICT — stale expectedModified:**

```json
{
  "code": "CONFLICT",
  "reason": "modified-mismatch",
  "message": "File was updated in the background. Re-read before deleting."
}
```

**NOT_FOUND — target does not exist:**

```json
{
  "code": "NOT_FOUND",
  "message": "File not found: 100 Inbox/already-deleted.md"
}
```

### Trash Behavior

Delete uses `app.fileManager.trashFile()`, which respects the user's Obsidian setting **Settings → Files and Links → Deleted files**:

- **Move to system trash** (default on desktop) — file goes to OS trash (`~/.Trash` on macOS, Recycle Bin on Windows)
- **Move to Obsidian trash** — file goes to `.trash/` at the vault root
- **Permanently delete** — file is unrecoverable

This gives the user — not the AI — final control over deletion recoverability.

---

## Tool: kado-rename

Rename or move a file in the vault. Uses `app.fileManager.renameFile`, the only API that **updates backlinks automatically** — inbound `[[wikilinks]]` and markdown links pointing at the file are rewritten across the whole vault. Rename and move are the same operation; the mode is inferred from the paths.

### Availability (conditional registration)

`kado-rename` is **only registered** when renaming can complete without user interaction. Obsidian shows a blocking "update links?" confirmation dialog during a rename when its **Settings → Files and links → Automatically update internal links** option is off — an AI caller cannot answer that dialog, so the rename would hang. Kado therefore registers the tool only when:

- Obsidian's **"Automatically update internal links" is ON** (recommended — renames are silent and reliable), **or**
- the Kado setting **"Enable rename when auto-update-links is off"** is ON (**Rename** section of Kado's settings; off by default, requires an explicit confirmation). Kado never changes the Obsidian setting itself.

When neither holds, `kado-rename` does not appear in `tools/list`. The check is re-evaluated on every request, so toggling either setting takes effect on the next tool call (no server restart needed).

When the opt-in is used (auto-update-links off), Obsidian still **moves the file immediately**, but pops a per-rename "update links?" dialog and only finishes once the user answers it. Kado bounds that wait with a configurable timeout (**Rename timeout**, default 60 s):

- If the user answers within the timeout → normal success (links updated, or left stale if they chose "Don't update").
- If the timeout elapses while the dialog is still open → the response is a **success with `"linkUpdatePending": true`** (the file was already moved; inbound links await the user's answer). Do **not** retry — the rename happened.
- Only if the file did not move at all → a bare `TIMEOUT` error.

For multiple renames this means one dialog per file — strongly prefer turning **"Automatically update internal links" on** so renames are silent.

### Operations

| Operation | Behavior |
|---|---|
| `note` | Rename/move a markdown file. Both `source` and `target` must end in `.md`. |
| `file` | Rename/move a non-markdown file. Neither `source` nor `target` may end in `.md`. |
| `folder` | Rename a folder **in place** (same parent). A cross-parent move returns `VALIDATION_ERROR` — folder moves are not supported. `expectedModified` is not required. Inbound links to every descendant are updated automatically (same `fileManager.renameFile` path). Subject to the RBAC neutrality guard below. |

### Rename vs Move (inferred, no flag)

| Condition | Mode | Permissions required |
|---|---|---|
| `source` and `target` share the same parent folder | **rename** | `update` on the path (note/file), checked on both source and target |
| `source` and `target` have different parent folders | **move** | `delete` on the source path **and** `create` on the target path |

The split mirrors the trust boundary: renaming within a folder is a form of editing (so `update` suffices), while moving crosses folders, so it requires the right to remove the file from the source scope *and* create it in the target scope. An edit-only key cannot move notes into a folder it may not write to.

For `operation: "folder"` the mode is always **rename** (in-place; a cross-parent target is rejected). Permission is `update` on the folder path (checked on both source and target). Because a folder has no permission dimension of its own, this is evaluated as `note.update` at the folder path.

### Folder rename — RBAC permission-neutral guard

Renaming a folder rewrites the path of **every** descendant (`A/old/note.md → A/new/note.md`), which could move content under a different permission rule. Kado enforces a **fail-closed, block-not-migrate** invariant: for the folder and every descendant it compares the effective resolved scope at the old path vs the new path — under both the global security scope and the acting key's scope. If any descendant's effective access would change, the rename is **blocked** with `VALIDATION_ERROR` naming the offending path and boundary — but only when the key may read that path. If the offending descendant is one the key cannot read, the message is a fixed text without any path, so the error never discloses a hidden file (#136); the detail is written to the debug log for the vault owner. Kado **never rewrites your permission config** to accommodate a rename — the config is the single source of truth. The common case (the whole subtree governed by one rule) is neutral and renames with zero friction; only a rename that genuinely crosses a permission boundary is refused, at which point you adjust the config yourself and retry.

### Parameters

| Parameter | Type | Required | Description |
|---|---|---|---|
| `operation` | `"note" \| "file" \| "folder"` | Yes | What to rename. Frontmatter/inline fields are not supported (they have no path). |
| `source` | `string` | Yes | Current vault-relative path of the file or folder to rename. |
| `target` | `string` | Yes | Desired vault-relative path. Must not already exist (CONFLICT otherwise). Must share `source`'s extension class (note/file); for `folder`, must share `source`'s parent. |
| `expectedModified` | `number` | Conditional | Required for `note`/`file` — the `modified` timestamp from a prior read of the **source** (CONFLICT if it changed since). **Not required for `folder`.** |

### Response Format

| Field | Type | Description |
|---|---|---|
| `source` | `string` | The original path. |
| `target` | `string` | The new path. |
| `modified` | `number` | The source file's `modified` timestamp (unchanged by a move). |

### Rename Flow

1. Call `kado-read` on the source to get its current `modified` timestamp.
2. Call `kado-rename` with `expectedModified` set to that value.
3. On `CONFLICT`, check `reason`: `modified-mismatch` means the source changed since your read (re-read and retry); `already-exists` means the target is taken (pick another target).
4. On `NOT_FOUND`, the source doesn't exist.

### Examples

**Rename a note in place (same folder → needs `update`):**

```json
// Request arguments
{
  "operation": "note",
  "source": "100 Inbox/draft.md",
  "target": "100 Inbox/2026-budget.md",
  "expectedModified": 1743379500000
}

// Response content
{
  "source": "100 Inbox/draft.md",
  "target": "100 Inbox/2026-budget.md",
  "modified": 1743379500000
}
```

**Move a note across folders (→ needs `delete` on source + `create` on target):**

```json
// Request arguments
{
  "operation": "note",
  "source": "100 Inbox/2026-budget.md",
  "target": "200 Notes/2026-budget.md",
  "expectedModified": 1743379500000
}

// Response content
{
  "source": "100 Inbox/2026-budget.md",
  "target": "200 Notes/2026-budget.md",
  "modified": 1743379500000
}
```

**Rename a folder in place (no `expectedModified`; descendants' backlinks follow):**

```json
// Request arguments
{
  "operation": "folder",
  "source": "100 Inbox/Q1 drafts",
  "target": "100 Inbox/Q1 archive"
}

// Response content
{
  "source": "100 Inbox/Q1 drafts",
  "target": "100 Inbox/Q1 archive",
  "modified": 0
}
```

**VALIDATION_ERROR — folder move (different parent) is not supported:**

```json
// operation="folder" with a target in a different parent folder
{
  "code": "VALIDATION_ERROR",
  "message": "Cannot move folders — rename in place only (same parent required): 100 Inbox/Q1 drafts → 200 Notes/Q1 drafts"
}
```

**VALIDATION_ERROR — folder rename blocked by the RBAC neutrality guard:**

```json
{
  "code": "VALIDATION_ERROR",
  "message": "Rename blocked: \"100 Inbox/Q1 drafts/plan.md\" would become \"100 Inbox/Q1 final/plan.md\", changing its effective access under the global security permission scope. Adjust the permission config to make the rename access-neutral, then retry — Kado does not change permissions automatically."
}
```

When the offending descendant is not readable by the key, the path is withheld:

```json
{
  "code": "VALIDATION_ERROR",
  "message": "Rename blocked: the folder contains items under a different permission scope. Adjust the permission config to make the rename access-neutral, then retry — Kado does not change permissions automatically."
}
```

**VALIDATION_ERROR — no-op rename (source === target):**

```json
{
  "code": "VALIDATION_ERROR",
  "message": "mapRenameRequest: source and target must differ"
}
```

**VALIDATION_ERROR — extension class mismatch:**

```json
// operation="note" with a non-.md target
{
  "code": "VALIDATION_ERROR",
  "message": "mapRenameRequest: operation=\"note\" requires a .md path (got \"200 Notes/budget.txt\"). Use operation=\"file\" with base64 content for non-markdown files."
}
```

**CONFLICT — target already exists:**

```json
{
  "code": "CONFLICT",
  "reason": "already-exists",
  "message": "Target already exists: 200 Notes/2026-budget.md"
}
```

**CONFLICT — stale expectedModified:**

```json
{
  "code": "CONFLICT",
  "reason": "modified-mismatch",
  "message": "File was updated in the background. Re-read before renaming."
}
```

**NOT_FOUND — source does not exist:**

```json
{
  "code": "NOT_FOUND",
  "message": "File not found: 100 Inbox/already-moved.md"
}
```

**linkUpdatePending — moved, but link-update dialog still open (timeout, file already moved):**

Returned as a normal (non-error) result when the opt-in is used and the user hasn't answered the dialog within the timeout. The file is already renamed; inbound links update once the user answers (or stay stale if they choose "Don't update"). Do not retry.

```json
{
  "source": "100 Inbox/draft.md",
  "target": "200 Notes/draft.md",
  "modified": 1743380200000,
  "linkUpdatePending": true,
  "note": "The file WAS renamed/moved, but Obsidian is waiting for the user to confirm updating its inbound links … Do NOT retry this rename — it already happened. For multiple renames, ask the user to enable \"Automatically update internal links\" …"
}
```

**TIMEOUT — file did not move at all:**

Only when the opt-in is used and the rename genuinely failed to move the file within the timeout. Turn on "Automatically update internal links" in Obsidian for reliable renames.

```json
{
  "code": "TIMEOUT",
  "message": "Rename did not complete within 60000 ms and the file was not moved. Obsidian's \"Automatically update internal links\" setting is likely off, leaving a confirmation dialog blocking the rename. Enable it in Obsidian (Settings → Files and links) for reliable renames."
}
```

```json
{
  "code": "TIMEOUT",
  "message": "Rename did not complete within 60000 ms. Obsidian's \"Automatically update internal links\" setting is likely off, leaving a confirmation dialog blocking the rename. Enable it in Obsidian (Settings → Files and links) for reliable renames."
}
```

### Backlink Updates Across Scope

`fileManager.renameFile` rewrites links in **every** note that references the moved file, including notes outside the calling key's scope. This is unavoidable (Obsidian updates links vault-wide) and intentional — it changes link *references*, never note *content*. A key can therefore cause edits to link text in notes it cannot otherwise read or write.

---

## Tool: kado-search

Search the Obsidian vault. Results are scoped to the calling key's permissions and paginated.

### Operations

| Operation | Description | Requires `query` | Requires `path` |
|---|---|---|---|
| `byName` | Find files by name substring or glob pattern | Yes | No |
| `byTag` | Find files with a specific tag (exact or glob) | Yes | No |
| `byContent` | Full-text body search. Matches notes containing **any** query term (no longer whole-query substring), ranked by term coverage + proximity. Each result carries a `score` and `snippets` (`{text, line}`), sorted best-first. | Yes | No |
| `byFrontmatter` | Find files by frontmatter key=value or key-only. Supports dot-notation for nested keys (`tomo.state=pending-approval`). | Yes | No |
| `listDir` | List contents of a folder | No | Yes |
| `listTags` | List all permitted tags with counts | No | No |
| `listNotes` | List markdown notes under a folder (notes only, no folders), with an optional `fields` projection of body-derived metadata (outlinks, headings, tags) sourced from the metadata cache without reading note bodies | No | No |

### Parameters

| Parameter | Type | Required | Description |
|---|---|---|---|
| `operation` | `"byName" \| "byTag" \| "byContent" \| "byFrontmatter" \| "listDir" \| "listTags" \| "listNotes"` | Yes | Search operation type |
| `query` | `string` | Conditional | Search query (required except for `listDir`, `listTags`, and `listNotes`) |
| `path` | `string` | Conditional | Folder walk root for `listDir` and `listNotes`. `"/"` is the vault root. |
| `cursor` | `string` | No | Pagination cursor from a previous response |
| `limit` | `integer` | No | Items per page. Default: 50, min: 1, max: 500 |
| `depth` | `integer` | No | Walk depth for `listDir` and `listNotes`. Omit for unlimited. `depth=1` returns direct children only. |
| `fields` | `string[]` | No | `listNotes` projection -- any of `"links"`, `"headings"`, `"tags"`. Omit for none (path + timestamps only). Ignored by other operations. |
| `filter` | `object` | No | Universal cross-operation filter (see below) |

### Filter Object

The optional `filter` parameter narrows results for any operation. All filter fields are AND-combined.

| Field | Type | Description |
|---|---|---|
| `filter.path` | `string` | Folder prefix -- only items whose path starts with this value. Normalized to end with `/`. Max 512 chars. |
| `filter.tags` | `string[]` | Tag filter -- item must carry at least one matching tag. Supports `*` and `?` glob wildcards. Ignored by `listDir`. Max 128 chars per entry. |
| `filter.frontmatter` | `string` | Frontmatter filter -- `key=value` (match value) or `key` (key exists). Dot-notation traverses nested keys (`tomo.state=pending-approval`). Same syntax as `byFrontmatter` query. Ignored by `listDir`. |
| `filter.modifiedAfter` | `number` | Inclusive lower bound on file mtime (Unix milliseconds). Drops folder items. |
| `filter.modifiedBefore` | `number` | Inclusive upper bound on file mtime (Unix milliseconds). Drops folder items. |
| `filter.createdAfter` | `number` | Inclusive lower bound on file ctime (Unix milliseconds). Drops folder items. |
| `filter.createdBefore` | `number` | Inclusive upper bound on file ctime (Unix milliseconds). Drops folder items. |

**Security:** `filter.tags` patterns are validated against the key's allowed tags. Patterns not permitted by the key's tag scope are silently dropped. `filter.path` is validated against path traversal attacks (`..`, null bytes, encoded traversal).

**Performance:** For `byContent`, `filter.path` is applied as a pre-filter before reading file contents, avoiding unnecessary disk reads. Time-range filters use the result item's `created`/`modified` (already populated from `TFile.stat`), so they cost no extra I/O — narrow large vaults to recent files without reading content.

**Time-range semantics:**
- Bounds are inclusive on both ends. A file with `modified == filter.modifiedAfter` is included.
- Folder items (returned by `listDir`) carry placeholder `created=0`/`modified=0` and are always excluded when any time bound is set.
- `listTags` ignores time bounds (it returns aggregated tag counts, not per-file items).
- Reversed ranges (`After > Before`) are rejected with `VALIDATION_ERROR` at the mapper boundary. Non-numeric, non-finite, or negative values are rejected the same way.

**Examples:**

```json
// byName narrowed to a folder, only files tagged #project
{
  "operation": "byName",
  "query": "*.md",
  "filter": { "path": "notes/", "tags": ["project"] }
}

// byContent narrowed by frontmatter status
{
  "operation": "byContent",
  "query": "implementation plan",
  "filter": { "frontmatter": "status=active" }
}

// Files in 100 Inbox/ modified in the last 7 days
// (Date.now() - 7 * 86400000 evaluated client-side)
{
  "operation": "listDir",
  "path": "100 Inbox/",
  "filter": { "modifiedAfter": 1747161000000 }
}

// Notes in a specific lifecycle state, touched in the last 24h —
// the optimal pre-step for a metadata-only frontmatter write.
{
  "operation": "byFrontmatter",
  "query": "tomo.state=pending-approval",
  "filter": {
    "path": "100 Inbox/",
    "modifiedAfter": 1747679400000
  }
}

// listTags only from files in a specific folder
{
  "operation": "listTags",
  "filter": { "path": "Projects/" }
}
```

### Query Formats

| Operation | Query format | Examples |
|---|---|---|
| `byName` | Substring or glob with `*` and `?` wildcards | `"meeting"`, `"2026-03-*"`, `"*.canvas"` |
| `byTag` | Exact tag or glob pattern (include `#`) | `"#project"`, `"#project/*"` |
| `byContent` | Substring search in note body | `"TODO"`, `"implementation plan"` |
| `byFrontmatter` | `key=value` pair or key-only. Dot-notation traverses nested keys. | `"status=active"`, `"tags"`, `"tomo.state=pending-approval"` |
| `listDir` | Not used | N/A |
| `listTags` | Not used | N/A |

### Pagination

Results are cursor-based. When more results exist, the response includes a `cursor` value. Pass it back in the next request to get the next page.

### Response Format

| Field | Type | Description |
|---|---|---|
| `items` | `array` | Array of search result items |
| `cursor` | `string \| undefined` | Pagination cursor for next page, absent if no more results |
| `total` | `number \| undefined` | Total number of matching items |

Each item in `items`:

| Field | Type | Description |
|---|---|---|
| `path` | `string` | Vault-relative file path |
| `name` | `string` | File name |
| `created` | `number` | Creation timestamp (Unix ms) |
| `modified` | `number` | Modification timestamp (Unix ms) |
| `size` | `number` | File size in bytes |
| `tags` | `string[] \| undefined` | Tags on the file (when relevant) |
| `frontmatter` | `object \| undefined` | Frontmatter metadata (when relevant) |
| `score` | `number \| undefined` | (`byContent` only) relevance score — higher is better. Items are returned sorted by `score` descending. |
| `snippets` | `{text, line}[] \| undefined` | (`byContent` only) matching passages with 1-based line numbers, best cluster first |

### Scope Filtering

Search results only include files the calling key may **read**. Permissions are resolved like a direct read: the global security scope and the key-specific scope are intersected, and within each the most specific matching path entry decides. Markdown files need `note.read`, other files `file.read`. A path that matches a broad pattern (e.g. `**`) but whose more specific entry disables read (e.g. `Private/**`) is excluded. Notes that fail the key's [tag rules](configuration.md#tag-rules) are excluded the same way (using Obsidian's metadata index; a note not indexed yet is excluded until it is, and a just-changed tag takes effect once Obsidian has re-indexed the note). `byContent` never reads such files, and `listTags` never counts their tags.

- **Whitelist mode**: unlisted paths are excluded.
- **Blacklist mode**: unlisted paths are allowed; a listed entry applies its own CRUD flags (an entry that only blocks `delete` stays searchable).

For `listDir`, folders appear if they could contain in-scope items. Files and folder `childCount` follow the read rule above. Use `**` as the scope pattern for full vault access.

For `listTags` and `byTag`, results also respect the key's allowed tags (the intersection of global and key-level tag lists).

### Index Freshness

`kado-search` reflects **Obsidian's in-memory index**, not a fresh scan of the
disk. Every operation enumerates files through Obsidian's vault registry
(`byName`/`listDir` over the file list, `byTag`/`byFrontmatter`/`byContent`/
`listTags`/`listNotes` over the metadata cache). Kado deliberately reuses this
index so tag, frontmatter, link and heading queries cost no extra disk reads.

The trade-off is that results are only as current as Obsidian's index, which is
populated asynchronously by Obsidian's file watcher and startup re-scan. Two
windows can make results disagree with the actual disk state:

- **Right after launching/reloading Obsidian** — the vault is still being
  re-indexed, so a search may return *fewer* results than exist on disk until
  indexing settles.
- **After bulk file changes made outside Obsidian's API** (e.g. `git pull`,
  `rsync`, another tool, or edits while Obsidian was closed) — the watcher needs
  a moment to catch up. During that window a search can return a path that was
  already deleted on disk (a stale "phantom" hit), or miss a file that was just
  created. If the OS file watcher drops events during a large batch, the index
  can stay stale until the next manual reload / re-index of the vault.

This is intended Obsidian behaviour, not a Kado defect, and it does **not** risk
data corruption: note reads/writes go through `vault.read`/`vault.process`
(direct, uncached disk I/O), and heading-targeted writes fail safe with
`CONFLICT` (`reason: "heading-moved"`) if the cached heading position no longer matches the file. Only
*enumeration* (search/list) reflects the lag.

**If results look wrong after a restart or external bulk change:** give Obsidian
a moment to finish indexing, or trigger a reload/re-index of the vault, then
retry. A stale phantom hit also surfaces as a `NOT_FOUND` on the follow-up
`kado-read`/`kado-write` for that path — re-running the search after re-index
clears it.

### Examples

**Search by name (glob):**

```json
// Request arguments
{
  "operation": "byName",
  "query": "2026-03-*"
}

// Response content
{
  "items": [
    {
      "path": "Calendar/2026-03-30.md",
      "name": "2026-03-30.md",
      "created": 1743292800000,
      "modified": 1743379500000,
      "size": 1024
    },
    {
      "path": "Calendar/2026-03-31.md",
      "name": "2026-03-31.md",
      "created": 1743379200000,
      "modified": 1743379500000,
      "size": 512
    }
  ],
  "total": 2
}
```

**Search by tag:**

```json
// Request arguments
{
  "operation": "byTag",
  "query": "#project"
}

// Response content
{
  "items": [
    {
      "path": "Projects/kado.md",
      "name": "kado.md",
      "created": 1743379200000,
      "modified": 1743379500000,
      "size": 2048,
      "tags": ["#project", "#obsidian"]
    }
  ],
  "total": 1
}
```

**Search by content:**

```json
// Request arguments
{
  "operation": "byContent",
  "query": "TODO",
  "path": "Projects",
  "limit": 10
}

// Response content
{
  "items": [
    {
      "path": "Projects/kado.md",
      "name": "kado.md",
      "created": 1743379200000,
      "modified": 1743379500000,
      "size": 2048
    }
  ],
  "total": 1
}
```

**Search by frontmatter:**

```json
// Request arguments
{
  "operation": "byFrontmatter",
  "query": "status=active"
}

// Response content
{
  "items": [
    {
      "path": "Projects/kado.md",
      "name": "kado.md",
      "created": 1743379200000,
      "modified": 1743379500000,
      "size": 2048,
      "frontmatter": {"status": "active", "title": "Kado Plugin"}
    }
  ],
  "total": 1
}
```

**List directory (shallow scan — depth: 1):**

Returns only direct children of the target folder. Folder items appear before file items (folders-first sort, alphabetical within each group using locale-independent comparison).

```json
// Request arguments
{
  "operation": "listDir",
  "path": "Atlas/202 Notes/",
  "depth": 1
}

// Response content
{
  "items": [
    {
      "path": "Atlas/202 Notes/Concepts",
      "name": "Concepts",
      "type": "folder",
      "childCount": 14,
      "created": 0,
      "modified": 0,
      "size": 0
    },
    {
      "path": "Atlas/202 Notes/Figures",
      "name": "Figures",
      "type": "folder",
      "childCount": 22,
      "created": 0,
      "modified": 0,
      "size": 0
    },
    {
      "path": "Atlas/202 Notes/Methods",
      "name": "Methods",
      "type": "folder",
      "childCount": 9,
      "created": 0,
      "modified": 0,
      "size": 0
    },
    {
      "path": "Atlas/202 Notes/Projects",
      "name": "Projects",
      "type": "folder",
      "childCount": 31,
      "created": 0,
      "modified": 0,
      "size": 0
    },
    {
      "path": "Atlas/202 Notes/Sources",
      "name": "Sources",
      "type": "folder",
      "childCount": 47,
      "created": 0,
      "modified": 0,
      "size": 0
    },
    {
      "path": "Atlas/202 Notes/Topics",
      "name": "Topics",
      "type": "folder",
      "childCount": 0,
      "created": 0,
      "modified": 0,
      "size": 0
    },
    {
      "path": "Atlas/202 Notes/MOC.md",
      "name": "MOC.md",
      "type": "file",
      "created": 1743292800000,
      "modified": 1743379500000,
      "size": 3841
    },
    {
      "path": "Atlas/202 Notes/README.md",
      "name": "README.md",
      "type": "file",
      "created": 1743100000000,
      "modified": 1743200000000,
      "size": 512
    }
  ],
  "total": 8
}
```

**List directory (unlimited recursive walk):**

Omit `depth` to recurse into all descendants. The result is sorted folders-first at every level, then files, alphabetically within each group.

```json
// Request arguments
{
  "operation": "listDir",
  "path": "Atlas/"
}

// Response content (excerpt — full response continues)
{
  "items": [
    {
      "path": "Atlas/202 Notes",
      "name": "202 Notes",
      "type": "folder",
      "childCount": 8,
      "created": 0,
      "modified": 0,
      "size": 0
    },
    {
      "path": "Atlas/202 Notes/Concepts",
      "name": "Concepts",
      "type": "folder",
      "childCount": 14,
      "created": 0,
      "modified": 0,
      "size": 0
    },
    {
      "path": "Atlas/202 Notes/Concepts/abstraction.md",
      "name": "abstraction.md",
      "type": "file",
      "created": 1743292800000,
      "modified": 1743379500000,
      "size": 924
    },
    {
      "path": "Atlas/202 Notes/MOC.md",
      "name": "MOC.md",
      "type": "file",
      "created": 1743292800000,
      "modified": 1743379500000,
      "size": 3841
    }
  ],
  "cursor": "eyJvZmZzZXQiOjUwfQ==",
  "total": 281
}
```

#### listDir Parameters

In addition to the common search parameters (`cursor`, `limit`), `listDir` accepts:

| Parameter | Type | Required | Description |
|---|---|---|---|
| `path` | `string` | Yes | Folder to list. `"/"` is the canonical vault-root marker. Trailing slashes are accepted (`"Atlas/202 Notes/"` is equivalent to `"Atlas/202 Notes"`). Empty string `""` is rejected with `VALIDATION_ERROR`. Non-existent paths return `NOT_FOUND`. Paths that resolve to a file return `VALIDATION_ERROR`. |
| `depth` | `integer` | No | Walk depth. Positive integer: walk at most N levels below the target (`depth: 1` returns only direct children). Omit for unlimited recursion. Zero, negative, non-integer, or non-number values return `VALIDATION_ERROR`. |

#### listDir Response Items

Every item in a `listDir` response carries a `type` discriminator. The `type` field is not present on items from other operations (`byName`, `byTag`, `byContent`, `byFrontmatter`, `listTags`).

| Field | Type | Files | Folders | Description |
|---|---|---|---|---|
| `path` | `string` | Always | Always | Vault-relative path |
| `name` | `string` | Always | Always | Entry name |
| `type` | `'file' \| 'folder'` | `'file'` | `'folder'` | Entry type discriminator |
| `childCount` | `number` | — | Always | Filtered count of visible direct children (hidden and out-of-scope children excluded) |
| `created` | `number` | Real stat (Unix ms) | `0` (placeholder) | Creation timestamp |
| `modified` | `number` | Real stat (Unix ms) | `0` (placeholder) | Modification timestamp |
| `size` | `number` | Real size in bytes | `0` (placeholder) | File size |

#### listDir Error Codes

| Code | When |
|---|---|
| `NOT_FOUND` | Path does not exist in the vault, OR any segment of the path starts with `.` (hidden target — existence is not confirmed) |
| `VALIDATION_ERROR` | Path resolves to a file instead of a folder, OR `depth` is invalid (zero, negative, non-integer), OR `path` is an empty string |

#### listDir Hidden Entries

Files and folders whose name starts with `.` (e.g., `.obsidian/`, `.trash/`) are never included in `listDir` responses. They are also excluded from the `childCount` of any parent folder item. A direct request for a hidden path returns `NOT_FOUND` (not `VALIDATION_ERROR`) to avoid confirming the entry's existence.

#### Migration from 0.1.x

- **Folder entries now appear in responses.** Callers that previously iterated items assuming all entries were files must add a `type` guard (`if (item.type === 'file') { ... }`). Folder items have `size: 0`, `created: 0`, `modified: 0`.
- **`childCount` is a filtered count.** It reflects only visible (non-hidden, in-scope) direct children. It does not equal the raw child count of the folder.
- **Non-existent and file-targeted paths now return explicit errors.** Previously, `listDir` on a missing or file path could return an empty `items` array. Now it returns `NOT_FOUND` or `VALIDATION_ERROR` respectively. Callers that treated an empty list as "path not found" must handle the error code instead.
- **`"/"` is the canonical vault-root marker.** Passing `path: "/"` lists the vault root. Omitting `path` continues to work and is equivalent. Empty string `""` is now rejected. Note: `"/"` is a *listDir path parameter*, not a scope pattern. To grant full vault access in the security config, use `**`.
- **File-level scope filtering.** Both files and folders are now filtered by the key's scope patterns. Previously only folders were scope-checked during directory walks; files at the walk root could appear regardless of scope.
- **Sort order changed.** Folders appear before files in the response. Within each group items are sorted alphabetically using locale-independent comparison.

#### listNotes

`listNotes` is a notes-only sibling of `listDir`, built for bulk metadata indexing: it returns every markdown note under a folder (no folders, no non-`.md` files) and can attach an opt-in projection of body-derived metadata sourced from Obsidian's metadata cache — **without reading note bodies**. This lets a client index outlinks, headings, and tags across many notes in one paginated call instead of reading each note's body.

**Parameters** (in addition to the common `cursor`, `limit`):

| Parameter | Type | Required | Description |
|---|---|---|---|
| `path` | `string` | No | Walk root. `"/"` (or omitted) is the vault root. Trailing slashes accepted. Non-existent paths return `NOT_FOUND`; paths resolving to a file return `VALIDATION_ERROR`. |
| `depth` | `integer` | No | Walk depth. `depth: 1` returns only direct-child notes; omit for unlimited recursion. Same validation as `listDir`. |
| `fields` | `string[]` | No | Which body-derived enrichments to include per note: any of `"links"`, `"headings"`, `"tags"`. Omit for none (base item only). |
| `filter` | `object` | No | The universal filter applies fully (`filter.tags`, `filter.frontmatter`, time bounds, `filter.path`) — e.g. all notes under `Atlas/` carrying tag `Y`. |

**Response items** carry the base fields (`path`, `name`, `created`, `modified`, `size`) plus, when requested via `fields`:

| Field | Type | Description |
|---|---|---|
| `links` | `{ target: string, kind: 'link' \| 'embed' }[]` | Outlinks. Folds `[[wikilinks]]` (`kind: 'link'`) and `![[embeds]]` (`kind: 'embed'`) into one list. `target` is the raw written string. |
| `headings` | `{ heading: string, level: number }[]` | Heading outline (H1 = level 1, etc.). |
| `tags` | `string[]` | Inline + frontmatter tags, `#`-prefixed and deduplicated. |

A note with no metadata-cache entry yet (unindexed) yields empty arrays for the requested fields, not an error.

**Disclosure model.** Link targets and a note's own tags are returned **raw, including targets that point outside the key's scope**. The disclosure boundary is the *source* note: a link target is literal text in the body of an in-scope note the key may already read via `kado-read operation="note"`, so returning it as structured data grants no new access. The server reads the metadata cache only for in-scope source notes and never resolves a target to its file (no target mtime/existence, no `resolvedLinks`). `filter.tags` selection is still validated against the key's allowed tags.

**Permission.** Like all search operations, `listNotes` requires `note.read`; results are clipped to the key's scope patterns.

```json
// Request arguments — index every note under Atlas/ with its outlinks, headings, and tags
{
  "operation": "listNotes",
  "path": "Atlas",
  "fields": ["links", "headings", "tags"]
}

// Response content (one item shown)
{
  "items": [
    {
      "path": "Atlas/202 Notes/topic-modelling.md",
      "name": "topic-modelling.md",
      "created": 1717488000000,
      "modified": 1717500000000,
      "size": 1843,
      "links": [
        { "target": "Atlas/202 Notes/latent-dirichlet", "kind": "link" },
        { "target": "diagram.excalidraw", "kind": "embed" }
      ],
      "headings": [
        { "heading": "Topic modelling", "level": 1 },
        { "heading": "Approaches", "level": 2 }
      ],
      "tags": ["#nlp", "#method/unsupervised"]
    }
  ],
  "total": 1
}
```

**List tags:**

```json
// Request arguments
{
  "operation": "listTags"
}

// Response content
{
  "items": [
    {
      "path": "#project",
      "name": "#project",
      "created": 0,
      "modified": 0,
      "size": 5
    },
    {
      "path": "#obsidian",
      "name": "#obsidian",
      "created": 0,
      "modified": 0,
      "size": 3
    }
  ],
  "total": 2
}
```

**Paginated request:**

```json
// Request arguments
{
  "operation": "byName",
  "query": "*.md",
  "limit": 50,
  "cursor": "eyJvZmZzZXQiOjUwfQ=="
}
```

---

## Tool: kado-open-notes

Enumerate the notes currently open in the Obsidian workspace. Read-only — does not modify workspace state. Gated by **per-capability feature flags** (`allowActiveNote`, `allowOtherNotes`) layered on top of the standard per-path ACL. Both flags default to `false` at every layer, so this tool returns `FORBIDDEN` until the user explicitly opts in at both the global security level and the per-key level.

### Parameters

| Parameter | Type | Required | Description |
|---|---|---|---|
| `scope` | `"active" \| "other" \| "all"` | No | Which category of open notes to return. Defaults to `"all"` when omitted. |

### Scopes

| Scope | Returns | Denial behaviour |
|---|---|---|
| `active` | The currently focused leaf only | `FORBIDDEN` (gate=`feature-gate`) if either global or key `allowActiveNote` is off |
| `other` | Open notes other than the focused leaf | `FORBIDDEN` (gate=`feature-gate`) if either global or key `allowOtherNotes` is off |
| `all` (default) | Both categories | Silently filters the off category when only one flag pair is on (partial result, no error). Denies only when **both** pairs are off. |

### Response Format

| Field | Type | Description |
|---|---|---|
| `notes` | `OpenNote[]` | Permitted open notes (may be empty). One entry per unique vault path — linked panes showing the same file collapse into a single entry. |

**`OpenNote` shape:**

| Field | Type | Description |
|---|---|---|
| `name` | `string` | Obsidian `TFile.basename` — filename without the extension |
| `path` | `string` | Vault-relative path, e.g. `"Calendar/2026-03-31.md"` |
| `active` | `boolean` | `true` when this entry is (or includes) the currently focused leaf |
| `type` | `string` | Workspace view type. Known values: `"markdown"`, `"canvas"`, `"pdf"`, `"image"`. Unknown view types pass through as-is. |

### Feature Gate Model

The feature flags live on **both** the global `SecurityConfig` and every `ApiKeyConfig`:

```typescript
SecurityConfig.allowActiveNote   // global opt-in for focused-note enumeration
SecurityConfig.allowOtherNotes   // global opt-in for other-open-notes enumeration
ApiKeyConfig.allowActiveNote     // per-key opt-in for focused-note enumeration
ApiKeyConfig.allowOtherNotes     // per-key opt-in for other-open-notes enumeration
```

Both layers are **AND-combined with no inheritance**. A category is accessible only when both the global flag and the key flag are `true`. Every flag defaults to `false`, including for keys migrated from pre-0.7.0 configs — the tool is default-deny end-to-end.

The feature gate runs as a standalone evaluation **before** the per-path ACL. Clients should treat a `FORBIDDEN` with `gate: 'feature-gate'` as permanent-for-this-key: the flags do not depend on the requested path, so retrying with a different path cannot succeed.

### Path ACL — Silent Filtering

After the feature gate allows a scope, each resulting descriptor is checked against the standard global AND key per-path ACL. **Descriptors whose path is not in the permitted scope are silently filtered out** of the response with no per-note error.

This is a deliberate privacy invariant (ADR-4 in spec 006): per-note denial messages would leak the existence of private notes through a side channel. An empty `notes: []` is always a valid success response — it indicates either no permitted files are open, or every open file was silently filtered by the ACL.

### Enumerated View Types

Only leaves of these Obsidian view types are inspected:

- `markdown`
- `canvas`
- `pdf`
- `image`

Leaves of other view types (custom plugin views, graph view, etc.) are ignored. Leaves whose view object does not expose a real `TFile` (e.g. plugin-injected views that fake a `.path` property) are also dropped — only genuine vault files may produce descriptors.

### Examples

**List every permitted open note (default scope):**

```json
// Request arguments
{}

// Response content
{
  "notes": [
    {
      "name": "2026-03-31",
      "path": "Calendar/2026-03-31.md",
      "active": true,
      "type": "markdown"
    },
    {
      "name": "Project Roadmap",
      "path": "Projects/roadmap.md",
      "active": false,
      "type": "markdown"
    }
  ]
}
```

**Ask for the focused leaf only:**

```json
// Request arguments
{ "scope": "active" }

// Response content
{
  "notes": [
    {
      "name": "2026-03-31",
      "path": "Calendar/2026-03-31.md",
      "active": true,
      "type": "markdown"
    }
  ]
}
```

**Ask for everything except the focused leaf:**

```json
// Request arguments
{ "scope": "other" }

// Response content
{
  "notes": [
    {
      "name": "Project Roadmap",
      "path": "Projects/roadmap.md",
      "active": false,
      "type": "markdown"
    }
  ]
}
```

**Feature gate denies — requested scope is off:**

```json
// Request arguments
{ "scope": "active" }

// Response content
{
  "code": "FORBIDDEN",
  "message": "global allowActiveNote is off; key allowActiveNote is off"
}
```

The `message` names the off layer(s) so the user can fix the right setting. `gate` is always `"feature-gate"` for this denial class.

**Partial result on `scope: "all"` — only the other-notes flag is on:**

```json
// Request arguments
{ "scope": "all" }

// Response content (active category silently filtered — no error)
{
  "notes": [
    {
      "name": "Project Roadmap",
      "path": "Projects/roadmap.md",
      "active": false,
      "type": "markdown"
    }
  ]
}
```

**Empty result — all open notes were silently filtered by the path ACL:**

```json
// Response content (success, no error)
{
  "notes": []
}
```

### Audit

Audit log entries for `kado-open-notes` carry the scope and a `permittedCount` integer only. **Individual note paths never appear in the audit trail** for this tool — emitting them would defeat the privacy invariant that silent ACL filtering exists to preserve.

---

## Tool: kado-graph

Navigate the vault's link graph from a source note (`.md`). Read-only. Built from Obsidian's in-memory resolved/unresolved link maps, so results can briefly lag the disk after external bulk changes (same characteristic as `kado-search`).

### Operations

| Operation | Description |
|---|---|
| `backlinks` | Notes that link **to** the source |
| `outgoing` | Resolved targets the source links to |
| `neighbors` | 1-hop union of `backlinks` + `outgoing` |
| `related` | 2-hop notes reached via a 1-hop neighbour; each carries `via` (the neighbour[s] it was reached through) |
| `dangling` | The source's unresolved (broken) link targets, with a reference `count` |

### Parameters

| Parameter | Type | Required | Description |
|---|---|---|---|
| `operation` | `"backlinks" \| "outgoing" \| "neighbors" \| "related" \| "dangling"` | Yes | Graph navigation type |
| `path` | `string` | Yes | Source note path. Must be `.md`. |
| `limit` | `integer` | No | Max nodes to return (positive integer). Omit for all. |

### Response Format

| Field | Type | Description |
|---|---|---|
| `source` | `string` | The requested source path |
| `operation` | `string` | The requested operation |
| `nodes` | `GraphNode[]` | Result nodes (may be empty) |

**`GraphNode` shape:**

| Field | Type | Description |
|---|---|---|
| `path` | `string` | Resolved vault path, or — for `dangling` — the raw unresolved link target |
| `relation` | `"backlink" \| "outgoing" \| "neighbor" \| "related" \| "dangling"` | How the node relates to the source |
| `via` | `string[]` | (`related` only) the 1-hop neighbour(s) the node was reached through |
| `count` | `number` | (`dangling` only) number of unresolved references in the source |

### Permissions & Disclosure Guard

`kado-graph` requires **note read** permission on the source path (enforced by synthesizing a `note` read through the standard gate chain). Because the traversal resolves links to concrete vault paths, **resolved result nodes outside the calling key's scope are silently omitted** — a traversal can never disclose a path the key cannot read. `dangling` targets are the source note's own content (raw unresolved strings, not paths) and are therefore not path-filtered. Audited as a note read on the source.

### Examples

```json
// Backlinks to a note
{ "operation": "backlinks", "path": "Projects/roadmap.md" }

// Response content
{
  "source": "Projects/roadmap.md",
  "operation": "backlinks",
  "nodes": [
    { "path": "Projects/q3-plan.md", "relation": "backlink" }
  ]
}
```

```json
// 2-hop related notes
{ "operation": "related", "path": "Projects/roadmap.md", "limit": 20 }

// Response content
{
  "source": "Projects/roadmap.md",
  "operation": "related",
  "nodes": [
    { "path": "Notes/strategy.md", "relation": "related", "via": ["Projects/q3-plan.md"] }
  ]
}
```

---

## Tool: kado-graph-audit

Vault-wide link-graph audit in a **single call** — the whole-vault counterpart to `kado-graph`. Read-only. Returns every orphan and every dead wikilink across the vault at once, answered from Obsidian's in-memory link maps (no per-note disk reads). Same index-lag characteristic as `kado-graph` / `kado-search`.

Use this instead of fanning out per-note `kado-graph dangling` calls when auditing the whole vault (e.g. a knowledge-garden health check).

### What it returns

| Axis | Definition |
|---|---|
| `orphans` | Notes with **no resolved links in or out** — fully disconnected from the resolved graph. A note whose only links are unresolved (dangling) still counts as an orphan. |
| `deadLinks` | Every **unresolved (broken) wikilink** across the vault: `{ source, target, count }`, where `target` is the raw unresolved link text (not a path) and `count` mirrors the per-note `kado-graph dangling` count. |

> Terminology: an **orphan** has no links at all. A note that has links but no `up::` parent (sometimes called *unparented*) is **not** an orphan and is out of scope for this tool.

### Parameters

| Parameter | Type | Required | Description |
|---|---|---|---|
| `include` | `("orphans" \| "deadLinks")[]` | No | Which axes to compute. Non-empty. Omit for both. |
| `limit` | `integer` | No | Max **combined** items per page (orphans + deadLinks). Omit to return everything in one page. |
| `cursor` | `string` | No | Opaque pagination cursor from a previous response. Pass it back to fetch the next page. |

### Response Format

| Field | Type | Description |
|---|---|---|
| `operation` | `"audit-graph"` | Fixed discriminator |
| `orphans` | `{ path: string }[]` | Orphaned notes (may be empty) |
| `deadLinks` | `{ source: string, target: string, count: number }[]` | Dead wikilinks (may be empty) |
| `total` | `{ orphans: number, deadLinks: number }` | Full **post-ACL** counts across the whole vault, before pagination |
| `cursor` | `string \| null` | Continuation for the next page, or `null` when complete |
| `truncated` | `boolean` | `true` iff a page boundary was hit (equivalent to `cursor !== null`) |

### Pagination

Results form a single deterministic stream — **all orphans first, then all dead links**, each sorted (orphans by path; dead links by source then target). `limit` caps combined items per page; a page fills `orphans` before `deadLinks`. Pass the returned `cursor` back to continue; concatenate pages until `cursor` is `null`. Omit `limit` to get everything in one page (the common case on normal vaults).

### Permissions & Disclosure Guard

Pathless, so there is no single source note to gate on: `kado-graph-audit` requires only a **valid, enabled key** (authenticate gate). Disclosure is enforced by per-node ACL filtering — **orphans** are filtered by their own path, **dead links** by their `source` path (the `target` is unresolved text, so it rides on source visibility, consistent with `kado-graph dangling`). `total` reflects post-ACL counts: the audit reports only what the key can see, and out-of-scope nodes are silently omitted. Audited as a note read.

### Examples

```json
// Whole-vault audit in one call
{}

// Response content
{
  "operation": "audit-graph",
  "orphans": [
    { "path": "Inbox/loose-note.md" }
  ],
  "deadLinks": [
    { "source": "Projects/roadmap.md", "target": "Missing Spec", "count": 2 }
  ],
  "total": { "orphans": 1, "deadLinks": 1 },
  "cursor": null,
  "truncated": false
}
```

```json
// Only dead links, first page of 500
{ "include": ["deadLinks"], "limit": 500 }
```

---

## Error Reference

All errors are returned as MCP tool results with `isError: true` and a JSON body `{code, message}`. A `CONFLICT` body also carries `reason` (see [Conflict reasons](#conflict-reasons)); any error body may carry the optional `_hints` array. Non-`CONFLICT` bodies never have a `reason` key.

| Code | HTTP Equivalent | When it occurs | Example message |
|---|---|---|---|
| `UNAUTHORIZED` | 401 | Missing or invalid Bearer token | `"Missing authentication token"` |
| `FORBIDDEN` | 403 | Permission denied by any gate in the chain, or by a tag rule | `"Path not in scope"`, `"Access denied by tag rules."` |
| `NOT_FOUND` | 404 | Requested file does not exist in the vault | `"File not found: Calendar/missing.md"` |
| `CONFLICT` | 409 | The write could not be applied safely: stale or missing `expectedModified` (also a create on an existing path), the note is open with unsaved changes, a targeted heading moved, or the target path is taken. `reason` names which | `"File was updated in the background. Re-read before retrying."` |
| `VALIDATION_ERROR` | 400 | Invalid parameters or missing required fields | `"mapReadRequest: missing required field \"path\""` |
| `INTERNAL_ERROR` | 500 | Unexpected server-side failure | *(varies)* |

**Error response shape:**

```json
{
  "code": "CONFLICT",
  "reason": "editor-unsaved",
  "message": "File Projects/doc.md is open in the editor with unsaved changes. Save or close it (Obsidian auto-saves about 2 s after the last keystroke), then re-read and retry.",
  "_hints": [
    { "why": "The note is open in Obsidian with unsaved changes. Ask the user to save (Cmd/Ctrl+S) or close the note, then retry. Re-reading alone does not resolve this." }
  ]
}
```

### Conflict reasons

Every `CONFLICT` carries a `reason` from a closed set, so a client can choose the recovery without parsing `message`. `code` and `message` are unchanged; `reason` is additive and available from Kado 1.5.0. Each reason comes with exactly one `_hints` entry.

| `reason` | Cause | What fixes it | Hint |
|---|---|---|---|
| `modified-mismatch` | `expectedModified` differs from the file's current `modified` (write, delete, rename source), or the file was deleted since the read | Re-read, retry with the new `modified` value | `kado-read` the path |
| `modified-required` | An existing file was written without `expectedModified`. This includes a create (`kado-write` without `expectedModified`) on a path that is already taken — Kado cannot tell the two apart | To update: read, retry with `expectedModified`. To create: choose another path | `kado-read` the path; the text also names the create case |
| `editor-unsaved` | The note is open in Obsidian with unsaved changes (any note write mode, including `append`/`prepend`) | Ask the user to save (Cmd/Ctrl+S) or close the note, or wait for Obsidian's auto-save (about 2 s after the last keystroke), then retry. Re-reading alone does not resolve it | Advisory only (no `do`) |
| `heading-moved` | A heading-targeted write (`insertUnderHeading`, `replaceSection`) found the cached heading position stale | Re-read the note, then retry | `kado-read` the path |
| `already-exists` | `kado-rename` onto an occupied target, or a file appeared at a create's path between the check and the write | Choose another path, or update the existing file (read it first for `expectedModified`) | Advisory only (no `do`) |

A `CONFLICT` is also recorded in the audit log as a `failed` entry with `code` and `reason` (see [Audit Log](how-it-works.md#audit-log)).

---

## Security Model

Every request passes through a 5-gate permission chain. Gates are evaluated in order; the first denial short-circuits the chain.

| # | Gate | What it checks |
|---|---|---|
| 0 | **authenticate** | Token exists and matches an enabled API key |
| 1 | **global-scope** | File path is within the global security scope (whitelist/blacklist) |
| 2 | **key-scope** | File path is within the API key's own scope (whitelist/blacklist) |
| 3 | **datatype-permission** | The operation's data type + CRUD action is permitted for the matched path rule |
| 4 | **path-access** | Final path-level access check against the resolved permission set |

### Scope Modes

Both global security and per-key scopes support two modes:

- **Whitelist**: only paths matching a listed pattern are accessible. Everything else is denied.
- **Blacklist**: all paths are accessible except those matching a listed pattern.

### CRUD Permissions

Each path rule specifies independent Create/Read/Update/Delete flags for each data type:

- `note` — markdown content
- `frontmatter` — YAML metadata
- `file` — binary files
- `dataviewInlineField` — Dataview inline fields

Some flags are inert because no adapter path reaches them:

- `frontmatter.create` and `dataviewInlineField.create` — values are written by **updating** the
  existing note (there is no standalone create); use `update` instead.
- `dataviewInlineField.delete` — deleting individual inline fields is intentionally unsupported.

See [Configuration Guide -- Permission semantics per data type](configuration.md#permission-semantics-per-data-type)
for the full per-type breakdown.

### Tag Restrictions

Tag-based search operations (`byTag`, `listTags`) respect the intersection of global and key-level search-tag lists, plus the *Only notes tagged* (`tagAllow`) patterns of both scopes.
This only limits which tags may be queried; which notes are visible at all is decided by path rules and
[tag rules](configuration.md#tag-rules).

**Tag rules** (`tagAllow` / `tagDeny`, global and per key) are enforced on every note operation after the
permission chain: a denied note returns `FORBIDDEN` (audited with gate `tag-access`) for `kado-read`,
`kado-write`, `kado-delete`, `kado-rename` and as the `kado-graph` source; creating a note checks the tags in
the new content; a folder rename requires every contained note to pass. `file` operations are not affected.
Tag-rule denials always carry the same message (`"Access denied by tag rules."`, or a fixed folder-rename
message) whether the note is missing, untagged or carries a denied tag, so a key learns nothing about notes
it may not access. The detailed reason is shown on the Permission test sub-page and in the debug log. If neither level has tags configured, all tags are accessible. If both have tags, only the intersection is permitted.
