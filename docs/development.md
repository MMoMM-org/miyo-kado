# Development Guide

## Prerequisites

- Node.js 20+
- An Obsidian vault for live testing (see [Live Testing](live-testing.md))

## Commands

```bash
npm ci                # Install dependencies
npm run dev           # Watch mode (hot-reload into test vault)
npm run build         # TypeScript check (src/ only) + esbuild production build
npm run typecheck:test # TypeScript check of test files (CI-enforced, not part of build)
npm test              # Run tests (vitest)
npm run test:watch    # Watch mode tests
npm run test:coverage # Coverage report
npm run lint          # ESLint
```

## Project Structure

```
src/
  core/              # Permission gates, routing, config — no Obsidian/MCP imports
    gates/           # authenticate, global-scope, key-scope, datatype-permission, path-access
    glob-match.ts    # Glob pattern matching for path permissions
    tag-utils.ts     # Tag normalization and wildcard matching
    note-tags.ts     # Note tags from raw markdown (frontmatter tags/tag + inline), shared by adapters
    tag-access.ts    # Tag rules policy (#81): tagAllow/tagDeny, deny wins, search-tag scope
    permission-chain.ts
    concurrency-guard.ts
    config-manager.ts
    audit-logger.ts
    operation-router.ts
    content-score.ts   # Pure proximity scorer + snippet extraction (byContent ranking)
    graph-traverse.ts  # Pure neighbours/related traversal over an adjacency interface
    graph-policy.ts    # kado-graph permission: synthetic note.read on the source
  mcp/               # MCP SDK layer — Express server, auth, tool registration
    server.ts        # HTTP server lifecycle, rate limiting, concurrency cap
    auth.ts          # Bearer token middleware (constant-time comparison)
    tools.ts         # Entry point: registerTools + re-exports of the tool-layer public API
    tool-*.ts        # One module per handler group (read-write, delete-rename, search, open-notes, graph)
                     #   plus tool-shapes (Zod + descriptions), tool-logging, tool-support, tool-deps
    scope-filters.ts # Result-disclosure filters + search scope injection
    hints.ts         # Pure deriveHints() — optional, additive _hints next-step guidance
    tag-policy.ts    # Tool-side tag rules: single-note checks, redacted denials, disclosure predicate
    request-mapper.ts
    response-mapper.ts
  obsidian/          # Obsidian API adapters — vault I/O
    note-adapter.ts
    frontmatter-adapter.ts
    file-adapter.ts
    inline-field-adapter.ts
    search-adapter.ts
    link-graph-index.ts # Bidirectional link index (resolvedLinks/unresolvedLinks), rebuilt on 'resolved'
    graph-adapter.ts    # Maps a CoreGraphRequest to a result via the index + traversal
  settings/          # Obsidian settings UI
    SettingsTab.ts   # Declarative settings tab: assembles the definition tree, routes values to bindings
    bindings.ts      # SettingsBindings: single read/validate/write/effect path for controls
    definitions/     # Setting definitions: header, general groups, API key list + pages, Global security
    pages/           # Permission test sub-page (dry-run form and result)
    components/      # Reusable UI components (PathEntry, PermissionMatrix, etc.)
  types/
    canonical.ts     # All internal types — the contract between layers
  main.ts            # Plugin entry point, wires everything together
```

## Architecture

Four-layer design with clean boundaries:

```
MCP Client
    |
    v
[MCP API Handler]     Express, StreamableHTTP, auth, rate limiting
    |                  Imports: @modelcontextprotocol/sdk, express
    v
[Kado Core]           Permission gates, routing, concurrency guard
    |                  Imports: NONE from obsidian or MCP SDK
    v
[Obsidian Interface]  Vault adapters for read/write/search
    |                  Imports: obsidian
    v
Vault (filesystem)
```

The core layer has zero dependencies on Obsidian or the MCP SDK. This allows it to be fully unit tested with mocks.

## Testing

Tests mirror the `src/` structure under `test/`:

```
test/
  core/              # Unit tests for gates, routing, config, etc.
  mcp/               # Unit tests for server, auth, tools, mappers
  obsidian/          # Unit tests for vault adapters (mocked Obsidian API)
  integration/       # End-to-end tool call pipeline
  live/              # Tests against running Obsidian (manual, not in CI)
  __mocks__/         # Obsidian API mock
  TEST-MATRIX.md     # Full test inventory with positive/negative coverage
```

See [TEST-MATRIX.md](../test/TEST-MATRIX.md) for the complete test inventory.

### Running Live Tests

Live tests connect to a real Obsidian instance. See [Live Testing](live-testing.md) for setup.

### Hot-Reload Caveat

Copying a new `main.js` while Obsidian is running triggers a hot-reload, but Kado's settings UI and MCP server state may retain old code. Always use **disable > enable** after deploying a new build.

## Dependencies

| Package | Purpose |
|---------|---------|
| `@modelcontextprotocol/sdk` | MCP TypeScript SDK -- Streamable HTTP transport |
| `express` | HTTP server for MCP endpoint |
| `cors` | CORS middleware (restricted to `origin: false`) |
| `zod` | Schema validation for MCP tool inputs |
| `obsidian` | Obsidian Plugin API (peer dependency) |

## Code Conventions

- Strict TypeScript (`"strict": true`) -- no `any`, use `unknown` + narrowing
- Import order: node builtins > external > internal
- Each file has a header comment explaining why it exists
- Public functions have JSDoc with `@param` / `@returns` / `@throws`
- TDD: write failing test first, then minimal implementation
