# Tools — Kado
<!-- CI, build pipeline, API clients, local dev setup. Updated: 2026-04-14 -->
<!-- What goes here: commands that are non-obvious, tool quirks, CI gotchas, env var names -->
<!-- What does NOT go here: domain rules (→ domain.md), code style (→ general.md) -->

<!-- 2026-03-30 -->
- **Test Runner:** Vitest with jsdom environment. Obsidian API mocked via alias in `vitest.config.ts` → `test/__mocks__/obsidian.ts`. Run: `npm test`, `npm run test:watch`, `npm run test:coverage`
- **Build Output:** Production build (`npm run build`) writes to `build/` directory (main.js + manifest.json + styles.css via esbuild copy-assets plugin). Dev build writes to root `main.js`
- **Release Automation:** semantic-release on push to main. Config in `.releaserc.json`. Requires Conventional Commits. Plugins: commit-analyzer, changelog, npm (no publish), exec (version-bump.mjs), git, github (uploads build/ assets). semantic-release 26 + plugins need Node >= 26.13 (`release.yml` runs 26); the CLI refuses Node 24, so locally check notes by calling release-notes-generator's `generateNotes` directly
- **CI Workflows:** `ci.yml` (job `CI`, required check) runs build + typecheck:test + test + lint on Node 24 for every PR and pushes to main. `codeql.yml` (MMoMM baseline copy) runs CodeQL on PRs, main and weekly. `release.yml` runs build + test + semantic-release on main only, in the `release` environment with the release App token
- **ESLint Ignores:** `claude-docker-home/`, `test/MiYo-Kado/`, `test/__mocks__/`, `test/**/*.test.ts`, `build/` are all globally ignored in eslint.config.mts
- **@types/node:** Bumped to ^22.0.0 (required by vitest peer dependency)

<!-- 2026-04-14 -->
- **Hot-Reload Mechanik (TestVault):** Das `hot-reload` Plugin im TestVault watched `main.js` und `styles.css` auf mtime-Änderungen (nicht `data.json`). Ein touch/utimesSync auf `main.js` triggert einen vollständigen disable→enable Zyklus, der auch `data.json` neu lädt. Funktioniert in macOS und Docker (solange Plugin-Verzeichnis gemountet). Nutzung in Tests: nach Config-Änderung `utimesSync(main.js)` + ~5s warten. Ersetzt manuelles Reload in Obsidian. (Alter Eintrag "hot-reload does not detect copied files" war falsch.)
- **MCP-SDK Zod-Rejection Format:** Wenn ein Zod-Schema einen Tool-Call rejected, gibt das MCP SDK einen non-JSON Error-String an den Client zurück (statt eines strukturierten `{code, message}` JSON). Das bricht client-side `parseResult(JSON.parse)` mit `PARSE_ERROR`. Workaround: Zod-Schema breit halten (alle semantisch möglichen Werte akzeptieren), dann im Request-Mapper mit eigener VALIDATION_ERROR ablehnen. Beispiel: `kado-delete` operation-enum akzeptiert alle 4 DataTypes inkl. `dataview-inline-field`, der Mapper rejectet es aber mit sauberer JSON-Error-Response.
