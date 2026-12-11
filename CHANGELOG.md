## [1.6.1](https://github.com/MMoMM-org/miyo-kado/compare/1.6.0...1.6.1) (2026-12-11)

### Bug Fixes

* **deps:** ship patched @hono/node-server to users ([#175](https://github.com/MMoMM-org/miyo-kado/issues/175)) ([537368a](https://github.com/MMoMM-org/miyo-kado/commit/537368ab5480ab2de9f452c7bcc8bcc4309d5d0e)), closes [#173](https://github.com/MMoMM-org/miyo-kado/issues/173) [#174](https://github.com/MMoMM-org/miyo-kado/issues/174)

## [1.6.0](https://github.com/MMoMM-org/miyo-kado/compare/1.5.0...1.6.0) (2026-12-10)

### Features

* switch Kado's settings to Obsidian's declarative settings ([#167](https://github.com/MMoMM-org/miyo-kado/issues/167)) ([5a7d515](https://github.com/MMoMM-org/miyo-kado/commit/5a7d51502e915d64439b4d31935ab96be6b44d7b)), closes [#164](https://github.com/MMoMM-org/miyo-kado/issues/164) [#165](https://github.com/MMoMM-org/miyo-kado/issues/165) [#166](https://github.com/MMoMM-org/miyo-kado/issues/166) [#137](https://github.com/MMoMM-org/miyo-kado/issues/137)

## [1.5.0](https://github.com/MMoMM-org/miyo-kado/compare/1.4.1...1.5.0) (2026-12-10)

### Features

* name the cause of every CONFLICT and audit failed requests ([#159](https://github.com/MMoMM-org/miyo-kado/issues/159)) ([f63c6ea](https://github.com/MMoMM-org/miyo-kado/commit/f63c6ea217fc9c392319976db8a311fada479aad))

## [1.4.1](https://github.com/MMoMM-org/miyo-kado/compare/1.4.0...1.4.1) (2026-11-11)

### Bug Fixes

* **security:** don't disclose unreadable descendant paths in folder-rename errors ([#136](https://github.com/MMoMM-org/miyo-kado/issues/136)) ([#141](https://github.com/MMoMM-org/miyo-kado/issues/141)) ([14a7508](https://github.com/MMoMM-org/miyo-kado/commit/14a75085a3c3113483a95cf77fec6a119bd6c347))

## [1.4.0](https://github.com/MMoMM-org/miyo-kado/compare/1.3.3...1.4.0) (2026-11-11)

### Features

* tag access rules — allow-only and deny by tag ([#81](https://github.com/MMoMM-org/miyo-kado/issues/81)) ([#138](https://github.com/MMoMM-org/miyo-kado/issues/138)) ([f177bee](https://github.com/MMoMM-org/miyo-kado/commit/f177bee31ebbf207f8cbff14aafd2e7e67e9a9f2)), closes [#Work](https://github.com/MMoMM-org/miyo-kado/issues/Work) [#137](https://github.com/MMoMM-org/miyo-kado/issues/137)

## [1.3.3](https://github.com/MMoMM-org/miyo-kado/compare/1.3.2...1.3.3) (2026-11-02)

### Bug Fixes

* **read:** report truncated only when content follows the slice ([#130](https://github.com/MMoMM-org/miyo-kado/issues/130)) ([d101642](https://github.com/MMoMM-org/miyo-kado/commit/d101642b70739b9a09048a6f730109f027520896))

## [1.3.2](https://github.com/MMoMM-org/miyo-kado/compare/1.3.1...1.3.2) (2026-10-29)

### Bug Fixes

* **deps:** update bundled runtime dependencies and dev toolchain ([#124](https://github.com/MMoMM-org/miyo-kado/issues/124)) ([c2821b3](https://github.com/MMoMM-org/miyo-kado/commit/c2821b343d85562f20134ff0e478fa5f125cc791)), closes [#40](https://github.com/MMoMM-org/miyo-kado/issues/40) [#114](https://github.com/MMoMM-org/miyo-kado/issues/114) [#115](https://github.com/MMoMM-org/miyo-kado/issues/115)

## [1.3.1](https://github.com/MMoMM-org/miyo-kado/compare/1.3.0...1.3.1) (2026-10-29)

### Bug Fixes

* **security:** harden permission filtering for search, graph, rename and tags ([#121](https://github.com/MMoMM-org/miyo-kado/issues/121)) ([174e232](https://github.com/MMoMM-org/miyo-kado/commit/174e23262979afa9ce6893cfb5057980bb6c8a86)), closes [#8](https://github.com/MMoMM-org/miyo-kado/issues/8)

## [1.3.0](https://github.com/MMoMM-org/miyo-kado/compare/1.2.1...1.3.0) (2026-09-14)

### Features

* **mcp:** separate rate-limit bucket for the MCP handshake ([#118](https://github.com/MMoMM-org/miyo-kado/issues/118)) ([f42d6d7](https://github.com/MMoMM-org/miyo-kado/commit/f42d6d7acb26e5cfe5238de3455985d109e9d074))

## [1.2.1](https://github.com/MMoMM-org/miyo-kado/compare/1.2.0...1.2.1) (2026-08-31)

### Bug Fixes

* **deps:** release patched dependency bundle ([f3b4c1d](https://github.com/MMoMM-org/miyo-kado/commit/f3b4c1dfb5fbe34b9ed5578efe738e95f5f342bf)), closes [#102](https://github.com/MMoMM-org/miyo-kado/issues/102)

## [1.2.0](https://github.com/MMoMM-org/miyo-kado/compare/1.1.0...1.2.0) (2026-07-18)

### Features

* **graph:** add kado-graph-audit tool for vault-wide orphans + dead links ([#98](https://github.com/MMoMM-org/miyo-kado/issues/98)) ([#99](https://github.com/MMoMM-org/miyo-kado/issues/99)) ([b9f3c15](https://github.com/MMoMM-org/miyo-kado/commit/b9f3c158c0083aed1a63d2b7b3f51c1a241161d1))

## [1.1.0](https://github.com/MMoMM-org/miyo-kado/compare/1.0.0...1.1.0) (2026-07-08)

### Features

* **folder-ops:** folder create/delete/rename via existing tools (spec 009) ([#96](https://github.com/MMoMM-org/miyo-kado/issues/96)) ([38e1453](https://github.com/MMoMM-org/miyo-kado/commit/38e14536229e48b3c8718b4ce0c595fbdf358c6b))

## [1.0.0](https://github.com/MMoMM-org/miyo-kado/compare/0.21.1...1.0.0) (2026-07-02)

### ⚠ BREAKING CHANGES

* first stable 1.0.0 release. From now on, `!` / BREAKING CHANGE commits produce a major version bump.

### Features

* 1.0.0 — first stable release ([#95](https://github.com/MMoMM-org/miyo-kado/issues/95)) ([fc16444](https://github.com/MMoMM-org/miyo-kado/commit/fc164445a02d18e26e8b25b039df497714c66439))

## [0.21.1](https://github.com/MMoMM-org/miyo-kado/compare/0.21.0...0.21.1) (2026-07-02)


### Bug Fixes

* **settings:** dry-run probes a selected folder as its subtree ([#94](https://github.com/MMoMM-org/miyo-kado/issues/94)) ([107488e](https://github.com/MMoMM-org/miyo-kado/commit/107488e1b1d3feb53b9edef9e3ec037807a9d4db))

# [0.21.0](https://github.com/MMoMM-org/miyo-kado/compare/0.20.0...0.21.0) (2026-07-01)


### Features

* settings backup & restore (config import/export) ([#84](https://github.com/MMoMM-org/miyo-kado/issues/84)) ([#92](https://github.com/MMoMM-org/miyo-kado/issues/92)) ([d5b907c](https://github.com/MMoMM-org/miyo-kado/commit/d5b907c96dae7233d3d3dc0e100fe0c7bf0d340e))

# [0.20.0](https://github.com/MMoMM-org/miyo-kado/compare/0.19.1...0.20.0) (2026-07-01)


### Features

* Permission Test (dry-run) settings panel ([#83](https://github.com/MMoMM-org/miyo-kado/issues/83)) ([#90](https://github.com/MMoMM-org/miyo-kado/issues/90)) ([bda40a6](https://github.com/MMoMM-org/miyo-kado/commit/bda40a6f6731991a302128b26be4385852d24c45)), closes [#81](https://github.com/MMoMM-org/miyo-kado/issues/81) [#81](https://github.com/MMoMM-org/miyo-kado/issues/81)

## [0.19.1](https://github.com/MMoMM-org/miyo-kado/compare/0.19.0...0.19.1) (2026-07-01)


### Bug Fixes

* **settings:** give feedback after creating an API key ([#91](https://github.com/MMoMM-org/miyo-kado/issues/91)) ([3bf684c](https://github.com/MMoMM-org/miyo-kado/commit/3bf684c5b979fe845c0babd79abbe54f410a9f6d))

# [0.19.0](https://github.com/MMoMM-org/miyo-kado/compare/0.18.0...0.19.0) (2026-06-24)


### Features

* configurable MCP rate limit (max requests + window) ([#89](https://github.com/MMoMM-org/miyo-kado/issues/89)) ([22d67f6](https://github.com/MMoMM-org/miyo-kado/commit/22d67f690d35a76542862518365e5865c2f03d95))

# [0.18.0](https://github.com/MMoMM-org/miyo-kado/compare/0.17.0...0.18.0) (2026-06-24)


### Features

* firstXWords partial-read mode + code-point-correct truncated hint ([#85](https://github.com/MMoMM-org/miyo-kado/issues/85)) ([#88](https://github.com/MMoMM-org/miyo-kado/issues/88)) ([eba114e](https://github.com/MMoMM-org/miyo-kado/commit/eba114e59fba5a79875e302f2db223955c7c5549))

# [0.17.0](https://github.com/MMoMM-org/miyo-kado/compare/0.16.0...0.17.0) (2026-06-23)


### Features

* tool-layer enrichment — ranked byContent, response hints, kado-graph ([#87](https://github.com/MMoMM-org/miyo-kado/issues/87)) ([d069dca](https://github.com/MMoMM-org/miyo-kado/commit/d069dca316aae347d23f6654a61a2e6814b7cbc8))

# [0.16.0](https://github.com/MMoMM-org/miyo-kado/compare/0.15.1...0.16.0) (2026-06-20)


### Features

* status bar activity indicator (門 gate glyph) ([#79](https://github.com/MMoMM-org/miyo-kado/issues/79)) ([98a25c2](https://github.com/MMoMM-org/miyo-kado/commit/98a25c28c4a60c7d85c131a9f40266081d42080a))

## [0.15.1](https://github.com/MMoMM-org/miyo-kado/compare/0.15.0...0.15.1) (2026-06-18)


### Bug Fixes

* stop dirty-editor guard false-positive on property notes ([#77](https://github.com/MMoMM-org/miyo-kado/issues/77)) ([4bd3b93](https://github.com/MMoMM-org/miyo-kado/commit/4bd3b939df3d72c9957deece6783e5ca11eb9759))

# [0.15.0](https://github.com/MMoMM-org/miyo-kado/compare/0.14.0...0.15.0) (2026-06-15)


### Features

* narrow API-key paths to subfolders of global paths ([#74](https://github.com/MMoMM-org/miyo-kado/issues/74)) ([#76](https://github.com/MMoMM-org/miyo-kado/issues/76)) ([a98482f](https://github.com/MMoMM-org/miyo-kado/commit/a98482f0a50e2c58ef2bbfd46c983dfaeaa09fd9))

# [0.14.0](https://github.com/MMoMM-org/miyo-kado/compare/0.13.0...0.14.0) (2026-06-15)


### Features

* kado-rename tool (rename + move with backlink updates) ([#73](https://github.com/MMoMM-org/miyo-kado/issues/73)) ([2bf5d83](https://github.com/MMoMM-org/miyo-kado/commit/2bf5d830eb8b97860e29e985ae6ffcead3eec0a8))

# [0.13.0](https://github.com/MMoMM-org/miyo-kado/compare/0.12.0...0.13.0) (2026-06-14)


### Features

* partial note read/write (section/range + firstXChars) ([#71](https://github.com/MMoMM-org/miyo-kado/issues/71)) ([ca7ba03](https://github.com/MMoMM-org/miyo-kado/commit/ca7ba031e9625310d83377bab5df6ee7857f1160)), closes [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69) [#69](https://github.com/MMoMM-org/miyo-kado/issues/69)

# [0.12.0](https://github.com/MMoMM-org/miyo-kado/compare/0.11.1...0.12.0) (2026-06-04)


### Features

* **search:** add listNotes operation with outlinks/headings/tags projection ([#59](https://github.com/MMoMM-org/miyo-kado/issues/59)) ([c4245a8](https://github.com/MMoMM-org/miyo-kado/commit/c4245a839c5b816cc939fe8157a7ee5abf22e056))

## [0.11.1](https://github.com/MMoMM-org/miyo-kado/compare/0.11.0...0.11.1) (2026-05-26)


### Bug Fixes

* **search:** byFrontmatter dot-notation for nested YAML keys ([#55](https://github.com/MMoMM-org/miyo-kado/issues/55)) ([05b1202](https://github.com/MMoMM-org/miyo-kado/commit/05b1202f81ed2e273f7bd6a66eab999cb1a86a23))

# [0.11.0](https://github.com/MMoMM-org/miyo-kado/compare/0.10.1...0.11.0) (2026-05-21)


### Features

* **search:** time-range filters for kado-search ([#53](https://github.com/MMoMM-org/miyo-kado/issues/53)) ([e2117c5](https://github.com/MMoMM-org/miyo-kado/commit/e2117c5a36d55930c9c9aaddce922451df919cb8)), closes [#54](https://github.com/MMoMM-org/miyo-kado/issues/54) [#30](https://github.com/MMoMM-org/miyo-kado/issues/30)

## [0.10.1](https://github.com/MMoMM-org/miyo-kado/compare/0.10.0...0.10.1) (2026-05-20)


### Bug Fixes

* **deep-merge:** inline pollution-key guard to satisfy CodeQL ([#51](https://github.com/MMoMM-org/miyo-kado/issues/51)) ([1579e5b](https://github.com/MMoMM-org/miyo-kado/commit/1579e5ba40207387a0bbca99021e34fc5dbc8d1e))

# [0.10.0](https://github.com/MMoMM-org/miyo-kado/compare/0.9.6...0.10.0) (2026-05-20)


### Features

* **mcp:** add kado-write frontmatter mode=merge|replace with deep-merge ([#49](https://github.com/MMoMM-org/miyo-kado/issues/49)) ([71ea690](https://github.com/MMoMM-org/miyo-kado/commit/71ea690842625007ffe8de39b73c79193ac3125c))

## [0.9.6](https://github.com/MMoMM-org/miyo-kado/compare/0.9.5...0.9.6) (2026-05-13)


### Bug Fixes

* **perm-matrix:** drop display:contents row wrapper for popout compat ([#48](https://github.com/MMoMM-org/miyo-kado/issues/48)) ([e4025b4](https://github.com/MMoMM-org/miyo-kado/commit/e4025b4fc002307ea28a5dae700083f465ae08e1))

## [0.9.5](https://github.com/MMoMM-org/miyo-kado/compare/0.9.4...0.9.5) (2026-05-13)


### Bug Fixes

* **popout:** qualify timers and document for popout window compatibility ([#46](https://github.com/MMoMM-org/miyo-kado/issues/46)) ([c728c56](https://github.com/MMoMM-org/miyo-kado/commit/c728c56a644d5c6461d67549a89a549dd418f2ec))

## [0.9.4](https://github.com/MMoMM-org/miyo-kado/compare/0.9.3...0.9.4) (2026-05-13)


### Bug Fixes

* **manifest:** bump minAppVersion to 1.6.6 for fileManager.trashFile ([#45](https://github.com/MMoMM-org/miyo-kado/issues/45)) ([d152128](https://github.com/MMoMM-org/miyo-kado/commit/d15212807c4fb205d316dfe5fb0638dc94beffb2))

## [0.9.3](https://github.com/MMoMM-org/miyo-kado/compare/0.9.2...0.9.3) (2026-05-13)


### Bug Fixes

* **manifest:** remove email from author field ([#39](https://github.com/MMoMM-org/miyo-kado/issues/39)) ([942121a](https://github.com/MMoMM-org/miyo-kado/commit/942121a4a6e69cbfeed8799b615a5ddd12b7cc55))

## [0.9.2](https://github.com/MMoMM-org/miyo-kado/compare/0.9.1...0.9.2) (2026-05-09)


### Bug Fixes

* **permissions:** resolve scope by pattern specificity, not declaration order ([#38](https://github.com/MMoMM-org/miyo-kado/issues/38)) ([13e2364](https://github.com/MMoMM-org/miyo-kado/commit/13e2364259858ac564d044964b04a62e94c866fc))

## [0.9.1](https://github.com/MMoMM-org/miyo-kado/compare/0.9.0...0.9.1) (2026-05-08)


### Bug Fixes

* **settings:** inline hanko as data URI for BRAT/manual install compat ([#36](https://github.com/MMoMM-org/miyo-kado/issues/36)) ([230d42d](https://github.com/MMoMM-org/miyo-kado/commit/230d42db675be62b748ad45f5c2e4884ff20f67d))

# [0.9.0](https://github.com/MMoMM-org/miyo-kado/compare/0.8.0...0.9.0) (2026-05-07)


### Features

* **settings:** manifest-driven header with hanko + tagline ([#34](https://github.com/MMoMM-org/miyo-kado/issues/34)) ([68b372e](https://github.com/MMoMM-org/miyo-kado/commit/68b372efa38f877cb44f1c6be0fde0a6c2a7a40a))

# [0.8.0](https://github.com/MMoMM-org/miyo-kado/compare/0.7.0...0.8.0) (2026-04-21)


### Features

* **mcp:** enforce strict extension/operation separation ([#29](https://github.com/MMoMM-org/miyo-kado/issues/29)) ([9c4bfbe](https://github.com/MMoMM-org/miyo-kado/commit/9c4bfbed0b312be10d98b2846d13cad85b0e007c))

# [0.7.0](https://github.com/MMoMM-org/miyo-kado/compare/0.6.2...0.7.0) (2026-04-20)


### Features

* **open-notes:** add kado-open-notes MCP tool (spec 006) ([#27](https://github.com/MMoMM-org/miyo-kado/issues/27)) ([543a201](https://github.com/MMoMM-org/miyo-kado/commit/543a201e8a112f69b431a7ae06ba5fe99b2bd1b8))

## [0.6.2](https://github.com/MMoMM-org/miyo-kado/compare/0.6.1...0.6.2) (2026-04-19)


### Bug Fixes

* **logger:** revert to console.debug and document Verbose workflow ([#24](https://github.com/MMoMM-org/miyo-kado/issues/24)) ([207a130](https://github.com/MMoMM-org/miyo-kado/commit/207a1305e9513ffd6cf6f6a7c5ba73102ff2779a))

## [0.6.1](https://github.com/MMoMM-org/miyo-kado/compare/0.6.0...0.6.1) (2026-04-18)


### Bug Fixes

* **logger:** use console.log for debug output ([#23](https://github.com/MMoMM-org/miyo-kado/issues/23)) ([a2812eb](https://github.com/MMoMM-org/miyo-kado/commit/a2812ebbb5f210b7275a138140b2e4903d9f1f76))

# [0.6.0](https://github.com/MMoMM-org/miyo-kado/compare/0.5.3...0.6.0) (2026-04-18)


### Features

* **mcp:** universal filter for kado-search ([#21](https://github.com/MMoMM-org/miyo-kado/issues/21)) ([0804cda](https://github.com/MMoMM-org/miyo-kado/commit/0804cdad35d70b4413ed73ff0a1acdcb0091a242))

## [0.5.3](https://github.com/MMoMM-org/miyo-kado/compare/0.5.2...0.5.3) (2026-04-16)


### Bug Fixes

* **mcp:** propagate adapter error codes from kado-read ([#20](https://github.com/MMoMM-org/miyo-kado/issues/20)) ([bfcd638](https://github.com/MMoMM-org/miyo-kado/commit/bfcd6380bc014077b316860cc8fa786e1a587979)), closes [#19](https://github.com/MMoMM-org/miyo-kado/issues/19)

## [0.5.2](https://github.com/MMoMM-org/miyo-kado/compare/0.5.1...0.5.2) (2026-04-15)


### Bug Fixes

* refuse kado-write on a dirty open editor with CONFLICT ([#19](https://github.com/MMoMM-org/miyo-kado/issues/19)) ([7856e73](https://github.com/MMoMM-org/miyo-kado/commit/7856e735220352203067a7f5e72b123234bedd07))

## [0.5.1](https://github.com/MMoMM-org/miyo-kado/compare/0.5.0...0.5.1) (2026-04-15)


### Bug Fixes

* **gates:** blacklist per-entry CRUD flags are literal ([#8](https://github.com/MMoMM-org/miyo-kado/issues/8), T9.3) ([#18](https://github.com/MMoMM-org/miyo-kado/issues/18)) ([9a25890](https://github.com/MMoMM-org/miyo-kado/commit/9a25890dd728601ae57c179270b141a95295214e))

# [0.5.0](https://github.com/MMoMM-org/miyo-kado/compare/0.4.0...0.5.0) (2026-04-15)


### Features

* kado-read operation=tags (frontmatter + inline) ([#17](https://github.com/MMoMM-org/miyo-kado/issues/17)) ([e4fc355](https://github.com/MMoMM-org/miyo-kado/commit/e4fc355332749ecff23bde823d96822e13409f9a)), closes [#tags](https://github.com/MMoMM-org/miyo-kado/issues/tags) [#foo](https://github.com/MMoMM-org/miyo-kado/issues/foo)

# [0.4.0](https://github.com/MMoMM-org/miyo-kado/compare/0.3.2...0.4.0) (2026-04-14)


### Bug Fixes

* **search:** byFrontmatter matches array values ([ca89e4a](https://github.com/MMoMM-org/miyo-kado/commit/ca89e4a415f29a4711a488861d00038b18cb42cd))


### Features

* **delete:** add kado-delete MCP tool ([b85faec](https://github.com/MMoMM-org/miyo-kado/commit/b85faec5979e8d908439911266d72200b048a5ac))

## [0.3.2](https://github.com/MMoMM-org/miyo-kado/compare/0.3.1...0.3.2) (2026-04-13)


### Bug Fixes

* **search:** frontmatter tags in byTag, query in audit ([b5c6c5b](https://github.com/MMoMM-org/miyo-kado/commit/b5c6c5b6301fd93c491db957af9af8097daecda7))

## [0.3.1](https://github.com/MMoMM-org/miyo-kado/compare/0.3.0...0.3.1) (2026-04-12)


### Bug Fixes

* **tags:** whitelist semantics, * wildcard, bare-name sub-tag expansion ([dd21af5](https://github.com/MMoMM-org/miyo-kado/commit/dd21af57de4841dbac5281330adf38115e1563c8))

# [0.3.0](https://github.com/MMoMM-org/miyo-kado/compare/0.2.1...0.3.0) (2026-04-12)


### Bug Fixes

* **glob:** remove warning for ** pattern (ADR-4 full vault access) ([6b29250](https://github.com/MMoMM-org/miyo-kado/commit/6b292501d4d97098132d2900f515c11985b2e0e1))
* **listDir:** filter files by scope in walk() at walk time ([036e811](https://github.com/MMoMM-org/miyo-kado/commit/036e81154cebe58e8cbf8fe5419610bef09052d6))


### Features

* **config:** migrate legacy path "/" to "**" on load ([6731f5c](https://github.com/MMoMM-org/miyo-kado/commit/6731f5c5469beb376c5f16ece333f64e068a76c3))
* **settings:** full vault picker entry + / error notice ([545e72e](https://github.com/MMoMM-org/miyo-kado/commit/545e72e1f36ea7e3cccb8075f381991182acb8f2))

## [0.2.1](https://github.com/MMoMM-org/miyo-kado/compare/0.2.0...0.2.1) (2026-04-12)


### Bug Fixes

* **search:** return FORBIDDEN for glob queries on denied tag namespaces ([d7b081e](https://github.com/MMoMM-org/miyo-kado/commit/d7b081e8d7ead010bf777f1a355520d3e2ee30b2))

# [0.2.0](https://github.com/MMoMM-org/miyo-kado/compare/0.1.6...0.2.0) (2026-04-12)


### Bug Fixes

* **test:** add missing debugLogging to makeBarePathConfig ([eaa6292](https://github.com/MMoMM-org/miyo-kado/commit/eaa6292152bb72a0584e9c4caa29b9609a5fa298))
* **test:** narrow adapter.search results in listDir test block ([2b52e5d](https://github.com/MMoMM-org/miyo-kado/commit/2b52e5d205979e9c35a863a64d4b5e8439b0612a))
* **test:** resolve pre-existing TypeScript strict-mode errors ([10c60c7](https://github.com/MMoMM-org/miyo-kado/commit/10c60c7d5e9541f9c0ff5854fc9aac65d318d3c8))
* **test:** use public .description accessor on Zod schemas ([ecadc2e](https://github.com/MMoMM-org/miyo-kado/commit/ecadc2e911176fb77c39e54630b88ae0ed2a4bd4))


### Features

* **mcp:** depth validation and root marker in mapSearchRequest ([d1ec1bd](https://github.com/MMoMM-org/miyo-kado/commit/d1ec1bd405e88d355d152942c17cb471dbe1426a))
* **mcp:** document depth, type, folder behaviors in kado-search schema ([08d3dfb](https://github.com/MMoMM-org/miyo-kado/commit/08d3dfbc55b727b7843a139e8d7090dcd4e74f56))
* **mcp:** folder-aware scope filter in tools-layer filterResultsByScope ([c6f47b3](https://github.com/MMoMM-org/miyo-kado/commit/c6f47b319cde83d12a1592b13af5c8fa40404319))
* **search:** folder-aware scope filter in walk and filterItemsByScope ([cb3c69e](https://github.com/MMoMM-org/miyo-kado/commit/cb3c69e2ee2dcefe057731b753f2f922d2ba5d48))
* **search:** replace listDir with TFolder walk and depth control ([3f6709e](https://github.com/MMoMM-org/miyo-kado/commit/3f6709e79d6bb349f78a5b67a9d201691230a087))
* **types:** add depth, type, childCount fields to canonical types ([82de612](https://github.com/MMoMM-org/miyo-kado/commit/82de6128bd3513dbad5593ce64d01182c50dcc71))

## [0.1.6](https://github.com/MMoMM-org/miyo-kado/compare/0.1.5...0.1.6) (2026-04-08)


### Bug Fixes

* address ObsidianReviewBot feedback on submission ([c33e263](https://github.com/MMoMM-org/miyo-kado/commit/c33e2631ef7f39bd7bc7127a845284427a47a228))

## [0.1.5](https://github.com/MMoMM-org/miyo-kado/compare/0.1.4...0.1.5) (2026-04-08)


### Bug Fixes

* **manifest:** drop 'Obsidian' from description and end with period ([a3c8f7e](https://github.com/MMoMM-org/miyo-kado/commit/a3c8f7e6065c9fa125fc3a9b3944e257406f143f))

## [0.1.4](https://github.com/MMoMM-org/miyo-kado/compare/0.1.3...0.1.4) (2026-04-08)


### Bug Fixes

* **release:** drop v-prefix from release tags ([ecebee3](https://github.com/MMoMM-org/miyo-kado/commit/ecebee38cac71ef96f96645468097bbd23e03e5a))

## [0.1.3](https://github.com/MMoMM-org/miyo-kado/compare/v0.1.2...v0.1.3) (2026-04-08)


### Bug Fixes

* **release:** clean stale versions.json and always map current version ([f357a1c](https://github.com/MMoMM-org/miyo-kado/commit/f357a1c389aba47799f6a2ee06b7921d99646501))

## [0.1.2](https://github.com/MMoMM-org/miyo-kado/compare/v0.1.1...v0.1.2) (2026-04-08)


### Bug Fixes

* **release:** make package.json single source of truth for version ([ef062fe](https://github.com/MMoMM-org/miyo-kado/commit/ef062fe7643f8c7e1a50c448bdc5e650f5b03a6f))

## [0.1.1](https://github.com/MMoMM-org/miyo-kado/compare/v0.1.0...v0.1.1) (2026-04-08)


### Bug Fixes

* **release:** align manifest.json version with semantic-release tag ([75c9451](https://github.com/MMoMM-org/miyo-kado/commit/75c94512ab33e783c07972c30b4746701e82c991))

# [0.1.0](https://github.com/MMoMM-org/miyo-kado/compare/v0.0.0...v0.1.0) (2026-04-08)


### Bug Fixes

* adapter.write() workaround for Obsidian disk truncation ([0425d33](https://github.com/MMoMM-org/miyo-kado/commit/0425d33624edbb16b6e351569602c60a06b1c993))
* address code review findings (C1-C2, H1-H4, M1-M7, L1-L4) ([8284b48](https://github.com/MMoMM-org/miyo-kado/commit/8284b4817ca863bacf566cb8c279de857d96bbae))
* audit log directory auto-creation + audit log live tests ([dd4e7b6](https://github.com/MMoMM-org/miyo-kado/commit/dd4e7b6b1a394581863d94e81d4d47ff84d307a9))
* critical MCP client compatibility (C1, C2, C3) ([daa9275](https://github.com/MMoMM-org/miyo-kado/commit/daa9275dda364faea9cd154bd197da6268486163))
* hardening pass — all deferred review items resolved ([97141e3](https://github.com/MMoMM-org/miyo-kado/commit/97141e3f5162752e10d4d387977eefe53d809be6))
* hardening pass (M13, M14, H7, L4, L5, L8) ([49898ec](https://github.com/MMoMM-org/miyo-kado/commit/49898ec979bf8ea150036b6c9eee806fbeae4493))
* high-priority review items (H1, H2, H3, H4, H8, H9) ([df17d81](https://github.com/MMoMM-org/miyo-kado/commit/df17d814046dbeed4bcf25de4b02c8d53b2a0126)), closes [hi#priority](https://github.com/hi/issues/priority)
* **lint:** ignore vitest.live.config.ts in eslint project service ([9458351](https://github.com/MMoMM-org/miyo-kado/commit/9458351976718110920f872fce7ed0ed4be81b8e))
* live tests write deterministic config and handle rate limiting ([b5c605d](https://github.com/MMoMM-org/miyo-kado/commit/b5c605ded80f7d681489d94d374a830fa54a8973))
* remove double-write race in vault adapters ([2450da6](https://github.com/MMoMM-org/miyo-kado/commit/2450da6624f3629affd225ce4530ed2f7a22282e))
* resolve transient disk truncation in write test ([ea0e764](https://github.com/MMoMM-org/miyo-kado/commit/ea0e764fd8c680dcab840c7606d2db9fbb63ed1d))
* review items H5, H6, M1-M12, L1-L7 ([c57c823](https://github.com/MMoMM-org/miyo-kado/commit/c57c82317388336b757901c5f549dc7ac5fc18fa))
* second-pass review — remaining robustness and security items ([4a27b86](https://github.com/MMoMM-org/miyo-kado/commit/4a27b8631adfffa309a0b7a54e5c6768ce8a8a1f))
* **settings:** scope ApiKeyTab picker outside-click to tab DOM ([837d8f0](https://github.com/MMoMM-org/miyo-kado/commit/837d8f04cdfb9e1cd4738884616a2fe9724d359c))
* vault write flush + rate-limit headers + test hardening ([617ca61](https://github.com/MMoMM-org/miyo-kado/commit/617ca6160cdf8f9b9c34a30b757c56986c240773))


### Features

* add byContent and byFrontmatter search operations (F-18, F-19) ([92f4a87](https://github.com/MMoMM-org/miyo-kado/commit/92f4a87cecdd116731cbc9f0e78a89ccd5cdd069))
* add complete Kado v1 specification (PRD, SDD, PLAN) ([5b048f1](https://github.com/MMoMM-org/miyo-kado/commit/5b048f1c534e94745f4fef1df3882e4f166d6459))
* add Docker Claude Code environment (secure config v1.0) ([393b0a7](https://github.com/MMoMM-org/miyo-kado/commit/393b0a72a6742d652d06e6a87115e1d645ae268d))
* add project scaffolding, Docker env updates, and MiYo structure ([375d026](https://github.com/MMoMM-org/miyo-kado/commit/375d026ee350798d0175ed85f67a0f00cf5ec8ba))
* add release workflow, tests, and config updates ([272370f](https://github.com/MMoMM-org/miyo-kado/commit/272370fb9174790f3d673a60bcd0a34c44c9aab2))
* **audit:** buffered writes with 500ms flush timer (H5) ([f8336b4](https://github.com/MMoMM-org/miyo-kado/commit/f8336b4e92ebbd5ad678aea9c04d72a48b35e3f0))
* complete Kado v1 implementation (all 6 phases) ([4e53b79](https://github.com/MMoMM-org/miyo-kado/commit/4e53b7938d283d23f4e9dc613973f53e8d98f41d))
* **core:** add ConfigManager with TDD (T1.2) ([38e456b](https://github.com/MMoMM-org/miyo-kado/commit/38e456bacdcc066f6654b3cf64bcdd2b2f55e666))
* **core:** add DataTypePermissionGate with TDD (T2.4) ([5b22289](https://github.com/MMoMM-org/miyo-kado/commit/5b22289a5d9e58e5b619b39feb8d74e681e88b16))
* **core:** add GlobalScopeGate with TDD (T2.2) ([d3ee4c6](https://github.com/MMoMM-org/miyo-kado/commit/d3ee4c637a2c6e06c24bad2fc7166c81169cb1f5))
* **core:** add KeyScopeGate and shared glob-match utility (T2.3) ([9280874](https://github.com/MMoMM-org/miyo-kado/commit/9280874a76b4410569c0817ac923da44ae935c0b))
* **core:** add PathAccessGate with TDD (T2.5) ([afd1335](https://github.com/MMoMM-org/miyo-kado/commit/afd13350974da85fb06dbc2d66a37e6d2780d391))
* **logger:** gate kadoLog behind opt-in debugLogging setting ([e297e6b](https://github.com/MMoMM-org/miyo-kado/commit/e297e6bb78b7963f514b29c66e493a2cb435a194))
* MCP server hardening and search improvements ([63fd74c](https://github.com/MMoMM-org/miyo-kado/commit/63fd74cd34ecfcaed9655efc192707023eea71ca))
* **mcp:** periodic eviction of expired rate-limit entries (L8) ([edaa5c4](https://github.com/MMoMM-org/miyo-kado/commit/edaa5c4fb05f8414692344f68dae6aba7448ed6a)), closes [hi#traffic](https://github.com/hi/issues/traffic)
* Phase 1 — data model & config extensions for settings rework ([ed888a9](https://github.com/MMoMM-org/miyo-kado/commit/ed888a99ac8c12769df29192c9e162ea4168d6cf))
* Phase 2 — reusable UI components for settings rework ([60d2525](https://github.com/MMoMM-org/miyo-kado/commit/60d2525aa8d349e91e63e73e04b718bc4815bd0d))
* Phase 3 — settings tabs (General, Global Security, API Key) ([2493f66](https://github.com/MMoMM-org/miyo-kado/commit/2493f66113ddb026db19d546b82e71d2eafcfd2e))
* Phase 4 — wiring, audit migration, and settings.ts replacement ([64a0e6c](https://github.com/MMoMM-org/miyo-kado/commit/64a0e6cd8b5c10b8d3fd68976318d60af4e39d32))
* Phase 5 — integration tests, lint fixes, and polish ([168a2cd](https://github.com/MMoMM-org/miyo-kado/commit/168a2cd7c9849e0b5cb3368d5aeb635923fafa1c))
* **scaffold:** implement KadoPlugin entry point and settings tab (T1.3) ([86c27d6](https://github.com/MMoMM-org/miyo-kado/commit/86c27d6f862c694017fdd6cab0034c78c0f7c55f))
* **security:** validate glob patterns to prevent backtracking (L4) ([ce618a4](https://github.com/MMoMM-org/miyo-kado/commit/ce618a49027e3de310b4be6174727612d5eb2769))
* settings UI rework — single scope, per-path perms ([034c64c](https://github.com/MMoMM-org/miyo-kado/commit/034c64caa718ddd2f652f3056f707ce3d89af3ad))
* **T2.7:** add ConcurrencyGuard — validateConcurrency gate ([a29f05e](https://github.com/MMoMM-org/miyo-kado/commit/a29f05e31da9c89ba12abd33da20ae289e40f8fa))
* **T2.8:** add OperationRouter — routes CoreRequests to adapters ([e24dcbb](https://github.com/MMoMM-org/miyo-kado/commit/e24dcbbf7c82966556f89bceca4ed53f6ed3da1b))
* **T3.2:** add FrontmatterAdapter for Obsidian frontmatter read/write ([0184b77](https://github.com/MMoMM-org/miyo-kado/commit/0184b77aeda6d1c97e77e244e1558b27047986ac))
* **T3.3:** add FileAdapter for binary vault files with TDD ([69e14ee](https://github.com/MMoMM-org/miyo-kado/commit/69e14ee5be8f07960c8a7a6fcc2bee8614970764))
* **T3.4:** add InlineFieldAdapter — Dataview inline field read/write ([e2b9461](https://github.com/MMoMM-org/miyo-kado/commit/e2b94616489309d9e1b31d3c90f91bba9ff32145))
* **T4.1:** add MCP AuthMiddleware — Bearer token validation ([5534f6e](https://github.com/MMoMM-org/miyo-kado/commit/5534f6ee425153c74c29f2aae92fffc30172c881))
* **T4.3:** add registerTools — MCP tool registration layer ([31734ff](https://github.com/MMoMM-org/miyo-kado/commit/31734fffdbfe2b9d9702db61a69d72da6ed1cd40))
* **T4.5:** wire KadoPlugin — adapters, ConfigManager, MCP server ([af6ea7b](https://github.com/MMoMM-org/miyo-kado/commit/af6ea7bd820b2f43af2489295cb3ab3d9558e9d7))
* **T6.1:** add AuditLogger — NDJSON audit log with rotation support ([4d061bf](https://github.com/MMoMM-org/miyo-kado/commit/4d061bfb66b99b7f2633cb118d0d8f1adfee0808))
* **T6.2:** wire AuditLogger into tool handlers ([d452e0e](https://github.com/MMoMM-org/miyo-kado/commit/d452e0eae380e065932cd7eb0a3e70248d0914b1))
* **types:** add canonical type definitions for Kado Core (T1.1) ([bdd8cdb](https://github.com/MMoMM-org/miyo-kado/commit/bdd8cdb4573b960ce7a1b11cfc36327d29918a36))
* UI polish (F-9, F-12, F-16), README, PR template, concurrency cap ([143f447](https://github.com/MMoMM-org/miyo-kado/commit/143f4474c6511886a2107c5cb936360a3c79e819))
