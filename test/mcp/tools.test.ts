/**
 * Behavioral tests for registerTools — the MCP tool registration layer.
 *
 * Tests cover: 3 tools registered, each handler orchestrates the correct
 * pipeline (map request → permission check → concurrency guard for writes
 * → route → map response), and error paths return isError:true results.
 * Also covers kado-open-notes tool handler (T2.2, spec 006).
 */

import {describe, it, expect, vi} from 'vitest';
import {z} from 'zod';
import type {CallToolResult} from '@modelcontextprotocol/sdk/types.js';
import {registerTools, filterResultsByScope, computeAllowedTags, computeScopePatterns, kadoSearchShape, kadoReadShape, kadoWriteShape, KADO_SEARCH_TOOL_DESCRIPTION} from '../../src/mcp/tools';
import type {ToolDependencies} from '../../src/mcp/tools';
import {KADO_WRITE_TOOL_DESCRIPTION, KADO_DELETE_TOOL_DESCRIPTION, KADO_RENAME_TOOL_DESCRIPTION} from '../../src/mcp/tool-shapes';
import {createDefaultGateChain} from '../../src/core/permission-chain';
import {firstText} from '../helpers/mcp-result';
import type {
	CoreRequest,
	CoreRenameRequest,
	CoreRenameResult,
	CoreSearchRequest,
	CoreFileResult,
	CoreWriteResult,
	CoreSearchResult,
	CoreSearchItem,
	CoreError,
	CrudFlags,
	DataTypePermissions,
	PathPermission,
	PermissionGate,
	KadoConfig,
	ApiKeyConfig,
	SecurityConfig,
	OpenNoteDescriptor,
} from '../../src/types/canonical';
import {createDefaultConfig} from '../../src/types/canonical';
import {TFile, TFolder} from '../__mocks__/obsidian';
import type {ConfigManager} from '../../src/core/config-manager';
import type {App} from 'obsidian';
import {TEST_KEY_REF} from '../helpers/key-ref';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ToolRegistration = {
	name: string;
	config: unknown;
	handler: (args: Record<string, unknown>, extra: MockExtra) => Promise<CallToolResult>;
};

type MockExtra = {
	authInfo?: {token: string; clientId: string; scopes: string[]};
	signal: AbortSignal;
	requestId: string;
	sendNotification: ReturnType<typeof vi.fn>;
	sendRequest: ReturnType<typeof vi.fn>;
};

// ---------------------------------------------------------------------------
// Factories
// ---------------------------------------------------------------------------

function makeMockServer(): {
	tools: ToolRegistration[];
	registerTool: ReturnType<typeof vi.fn>;
} {
	const tools: ToolRegistration[] = [];
	const registerTool = vi.fn(
		(name: string, config: unknown, handler: ToolRegistration['handler']) => {
			tools.push({name, config, handler});
		},
	);
	return {tools, registerTool};
}

function makeExtra(keyId = 'kado_test-key'): MockExtra {
	return {
		authInfo: {token: keyId, clientId: 'client', scopes: []},
		signal: new AbortController().signal,
		requestId: 'req-1',
		sendNotification: vi.fn(),
		sendRequest: vi.fn(),
	};
}

function makeFileResult(overrides?: Partial<CoreFileResult>): CoreFileResult {
	return {
		path: 'notes/a.md',
		content: 'Hello world',
		created: 1000,
		modified: 2000,
		size: 11,
		...overrides,
	};
}

function makeWriteResult(overrides?: Partial<CoreWriteResult>): CoreWriteResult {
	return {
		path: 'notes/a.md',
		created: 1000,
		modified: 2000,
		...overrides,
	};
}

function makeSearchResult(overrides?: Partial<CoreSearchResult>): CoreSearchResult {
	return {
		items: [{path: 'notes/a.md', name: 'a.md', created: 1000, modified: 2000, size: 11}],
		...overrides,
	};
}

function makeCoreError(overrides?: Partial<CoreError>): CoreError {
	// Partial of the CoreError union widens `code`; the caller pairs CONFLICT with a reason.
	return {
		code: 'FORBIDDEN',
		message: 'Access denied',
		...overrides,
	} as CoreError;
}

function makeReadPermissions() {
	return {
		note: {create: false, read: true, update: false, delete: false},
		frontmatter: {create: false, read: true, update: false, delete: false},
		file: {create: false, read: true, update: false, delete: false},
		dataviewInlineField: {create: false, read: true, update: false, delete: false},
	};
}

/** All CRUD disabled — a blacklist entry that blocks the path (flags mean the same in both modes). */
function makeNoPermissions() {
	const none = {create: false, read: false, update: false, delete: false};
	return {note: none, frontmatter: none, file: none, dataviewInlineField: none};
}

function makeSecurityConfig(overrides?: Partial<SecurityConfig>): SecurityConfig {
	return {
		listMode: 'whitelist',
		paths: [],
		tags: [],
		tagAllow: [],
		tagDeny: [],
		allowActiveNote: false,
		allowOtherNotes: false,
		...overrides,
	};
}

function makeApiKey(id: string, overrides?: Partial<ApiKeyConfig>): ApiKeyConfig {
	return {
		id,
		ref: TEST_KEY_REF,
		label: 'Test Key',
		enabled: true,
		createdAt: 1000,
		listMode: 'whitelist',
		paths: [],
		tags: [],
		tagAllow: [],
		tagDeny: [],
		allowActiveNote: false,
		allowOtherNotes: false,
		...overrides,
	};
}

function makeConfigManager(config?: Partial<KadoConfig>): ConfigManager {
	const merged = {...createDefaultConfig(), ...config};
	return {getConfig: () => merged} as unknown as ConfigManager;
}

function makeAllowGate(): PermissionGate {
	return {
		name: 'allow-all',
		evaluate: () => ({allowed: true}),
	};
}

function makeDenyGate(error: CoreError): PermissionGate {
	return {
		name: 'deny-all',
		evaluate: () => ({allowed: false, error}),
	};
}

function makeMockApp(openNotes: OpenNoteDescriptor[] = []): App {
	return {
		// Default vault: no folder resolves (getAbstractFileByPath → null), so the
		// folder-rename RBAC neutrality check is skipped unless a test supplies a
		// folder tree. Tests that need one override deps.app.
		vault: {
			getAbstractFileByPath: vi.fn(() => null),
		},
		workspace: {
			activeLeaf: openNotes.find((n) => n.active) ?? null,
			getLeavesOfType: vi.fn((_type: string) => {
				// Return mock leaves matching the open notes list
				return openNotes.map((note) => ({
					view: {
						file: {basename: note.name, path: note.path},
						getViewType: () => note.type,
					},
				}));
			}),
		},
	} as unknown as App;
}

function makeDeps(overrides?: Partial<ToolDependencies>): ToolDependencies {
	return {
		configManager: makeConfigManager(),
		gates: [makeAllowGate()],
		router: vi.fn(async () => makeFileResult()),
		getFileMtime: vi.fn(() => undefined),
		app: makeMockApp(),
		...overrides,
	};
}


// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

describe('registerTools()', () => {
	it('registers exactly 8 tools on the server', () => {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], makeDeps());
		expect(server.tools).toHaveLength(8);
	});

	it('registers a tool named kado-graph', () => {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], makeDeps());
		expect(server.tools.map((t) => t.name)).toContain('kado-graph');
	});

	it('registers a tool named kado-delete', () => {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], makeDeps());
		expect(server.tools.map((t) => t.name)).toContain('kado-delete');
	});

	it('registers a tool named kado-rename', () => {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], makeDeps());
		expect(server.tools.map((t) => t.name)).toContain('kado-rename');
	});

	it('does NOT register kado-rename when renameToolEnabled is false (7 tools)', () => {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], makeDeps({renameToolEnabled: false}));
		expect(server.tools.map((t) => t.name)).not.toContain('kado-rename');
		expect(server.tools).toHaveLength(7);
	});

	it('registers a tool named kado-read', () => {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], makeDeps());
		expect(server.tools.map((t) => t.name)).toContain('kado-read');
	});

	it('registers a tool named kado-write', () => {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], makeDeps());
		expect(server.tools.map((t) => t.name)).toContain('kado-write');
	});

	it('registers a tool named kado-search', () => {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], makeDeps());
		expect(server.tools.map((t) => t.name)).toContain('kado-search');
	});

	it('registers a tool named kado-open-notes', () => {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], makeDeps());
		expect(server.tools.map((t) => t.name)).toContain('kado-open-notes');
	});
});

// ---------------------------------------------------------------------------
// kado-read handler
// ---------------------------------------------------------------------------

describe('kado-read handler', () => {
	function getReadHandler(deps: ToolDependencies) {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], deps);
		const reg = server.tools.find((t) => t.name === 'kado-read')!;
		return reg.handler;
	}

	it('routes the request to the adapter and returns mapped file result', async () => {
		const fileResult = makeFileResult({path: 'notes/test.md', content: 'body'});
		const router = vi.fn(async () => fileResult);
		const handler = getReadHandler(makeDeps({router}));
		const extra = makeExtra();

		const result = await handler(
			{operation: 'note', path: 'notes/test.md'},
			extra,
		);

		expect(result.isError).toBeFalsy();
		expect(firstText(result)).toContain('notes/test.md');
	});

	it('passes the keyId from extra.authInfo.token to the request mapper', async () => {
		const router = vi.fn(async (req: CoreRequest) => {
			expect(req.apiKeyId).toBe('kado_my-key');
			return makeFileResult();
		});
		const handler = getReadHandler(makeDeps({router}));

		await handler({operation: 'note', path: 'notes/a.md'}, makeExtra('kado_my-key'));
		expect(router).toHaveBeenCalledOnce();
	});

	it('returns isError:true when permission is denied', async () => {
		const denyError = makeCoreError({code: 'FORBIDDEN', gate: 'deny-all'});
		const deps = makeDeps({gates: [makeDenyGate(denyError)]});
		const handler = getReadHandler(deps);

		const result = await handler({operation: 'note', path: 'notes/a.md'}, makeExtra());

		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('FORBIDDEN');
	});

	it('returns isError:true when the router returns a CoreError', async () => {
		const coreError: CoreError = {code: 'NOT_FOUND', message: 'File missing'};
		const router = vi.fn(async () => coreError);
		const handler = getReadHandler(makeDeps({router}));

		const result = await handler({operation: 'note', path: 'notes/missing.md'}, makeExtra());

		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('NOT_FOUND');
	});

	it('returns isError:true when extra.authInfo is absent', async () => {
		const handler = getReadHandler(makeDeps());
		const extraWithoutAuth = {...makeExtra(), authInfo: undefined};

		const result = await handler(
			{operation: 'note', path: 'notes/a.md'},
			extraWithoutAuth,
		);

		expect(result.isError).toBe(true);
	});
});

// ---------------------------------------------------------------------------
// kado-write handler
// ---------------------------------------------------------------------------

describe('kado-write handler', () => {
	function getWriteHandler(deps: ToolDependencies) {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], deps);
		const reg = server.tools.find((t) => t.name === 'kado-write')!;
		return reg.handler;
	}

	it('routes the write request and returns mapped write result', async () => {
		const writeResult = makeWriteResult({path: 'notes/w.md'});
		const router = vi.fn(async () => writeResult);
		const handler = getWriteHandler(makeDeps({router}));

		const result = await handler(
			{operation: 'note', path: 'notes/w.md', content: 'text'},
			makeExtra(),
		);

		expect(result.isError).toBeFalsy();
		expect(firstText(result)).toContain('notes/w.md');
	});

	it('passes keyId from extra.authInfo.token to the request mapper', async () => {
		const router = vi.fn(async (req: CoreRequest) => {
			expect(req.apiKeyId).toBe('kado_writer-key');
			return makeWriteResult();
		});
		const handler = getWriteHandler(makeDeps({router}));

		await handler(
			{operation: 'note', path: 'notes/a.md', content: 'text'},
			makeExtra('kado_writer-key'),
		);
		expect(router).toHaveBeenCalledOnce();
	});

	it('returns isError:true when permission is denied', async () => {
		const denyError = makeCoreError({code: 'FORBIDDEN'});
		const deps = makeDeps({gates: [makeDenyGate(denyError)]});
		const handler = getWriteHandler(deps);

		const result = await handler(
			{operation: 'note', path: 'notes/a.md', content: 'text'},
			makeExtra(),
		);

		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('FORBIDDEN');
	});

	it('returns isError:true when concurrency guard fires a CONFLICT', async () => {
		const getFileMtime = vi.fn(() => 5000);
		const deps = makeDeps({getFileMtime});
		const handler = getWriteHandler(deps);

		const result = await handler(
			{operation: 'note', path: 'notes/a.md', content: 'text', expectedModified: 9999},
			makeExtra(),
		);

		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('CONFLICT');
	});

	it('allows write when expectedModified matches current mtime', async () => {
		const writeResult = makeWriteResult();
		const router = vi.fn(async () => writeResult);
		const getFileMtime = vi.fn(() => 5000);
		const handler = getWriteHandler(makeDeps({router, getFileMtime}));

		const result = await handler(
			{operation: 'note', path: 'notes/a.md', content: 'text', expectedModified: 5000},
			makeExtra(),
		);

		expect(result.isError).toBeFalsy();
	});

	it('allows write when expectedModified is absent (create intent)', async () => {
		const writeResult = makeWriteResult();
		const router = vi.fn(async () => writeResult);
		const getFileMtime = vi.fn(() => undefined);
		const handler = getWriteHandler(makeDeps({router, getFileMtime}));

		const result = await handler(
			{operation: 'note', path: 'notes/new.md', content: 'text'},
			makeExtra(),
		);

		expect(result.isError).toBeFalsy();
	});

	it('returns isError:true when the router returns a CoreError', async () => {
		const coreError: CoreError = {code: 'INTERNAL_ERROR', message: 'Adapter failure'};
		const router = vi.fn(async () => coreError);
		const handler = getWriteHandler(makeDeps({router}));

		const result = await handler(
			{operation: 'note', path: 'notes/a.md', content: 'text'},
			makeExtra(),
		);

		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('INTERNAL_ERROR');
	});
});

// ---------------------------------------------------------------------------
// kado-delete handler — folder delete (spec 009, Phase 2)
// ---------------------------------------------------------------------------

describe('kado-delete handler — folder', () => {
	function getDeleteHandler(deps: ToolDependencies) {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], deps);
		const reg = server.tools.find((t) => t.name === 'kado-delete')!;
		return reg.handler;
	}

	it('routes a folder delete to the router without requiring expectedModified', async () => {
		const router = vi.fn(async (req: CoreRequest) => {
			expect(req).toMatchObject({kind: 'delete', operation: 'folder', path: 'Projects/Empty'});
			return {path: 'Projects/Empty'};
		});
		const handler = getDeleteHandler(makeDeps({router}));

		const result = await handler({operation: 'folder', path: 'Projects/Empty'}, makeExtra());

		expect(result.isError).toBeFalsy();
		expect(router).toHaveBeenCalledOnce();
		expect(firstText(result)).toContain('Projects/Empty');
	});

	it('does not run optimistic concurrency for a folder delete (path resolving to a real mtime must not CONFLICT)', async () => {
		// Regression (live-found): getFileMtime returns a real mtime when the path is
		// a FILE; with expectedModified defaulted to 0 the concurrency guard would
		// spuriously CONFLICT before the adapter can return "not a folder".
		const router = vi.fn(async () => ({path: 'allowed/x'}));
		const handler = getDeleteHandler(makeDeps({router, getFileMtime: vi.fn(() => 9999)}));

		const result = await handler({operation: 'folder', path: 'allowed/x'}, makeExtra());

		expect(result.isError).toBeFalsy();
		expect(router).toHaveBeenCalledOnce();
	});

	it('denies a folder delete when the gate chain rejects (via folder-policy synthetic note delete)', async () => {
		const denyError = makeCoreError({code: 'FORBIDDEN'});
		const router = vi.fn(async () => ({path: 'Projects/Empty'}));
		const handler = getDeleteHandler(makeDeps({router, gates: [makeDenyGate(denyError)]}));

		const result = await handler({operation: 'folder', path: 'Projects/Empty'}, makeExtra());

		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('FORBIDDEN');
		expect(router).not.toHaveBeenCalled();
	});
});

// ---------------------------------------------------------------------------
// kado-search handler
// ---------------------------------------------------------------------------

describe('kado-search handler', () => {
	function getSearchHandler(deps: ToolDependencies) {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], deps);
		const reg = server.tools.find((t) => t.name === 'kado-search')!;
		return reg.handler;
	}

	it('routes the search request and returns mapped search result', async () => {
		const searchResult = makeSearchResult();
		const router = vi.fn(async () => searchResult);
		const security = makeSecurityConfig({paths: [{path: 'notes/**', permissions: makeReadPermissions()}]});
		const config: Partial<KadoConfig> = {
			security,
			apiKeys: [makeApiKey('kado_test-key', {paths: [{path: 'notes/**', permissions: makeReadPermissions()}]})],
		};
		const handler = getSearchHandler(makeDeps({router, configManager: makeConfigManager(config)}));

		const result = await handler({operation: 'byTag', query: 'project'}, makeExtra());

		expect(result.isError).toBeFalsy();
		expect(firstText(result)).toContain('notes/a.md');
	});

	it('passes keyId from extra.authInfo.token to the request mapper', async () => {
		const router = vi.fn(async (req: CoreRequest) => {
			expect(req.apiKeyId).toBe('kado_searcher-key');
			return makeSearchResult();
		});
		const handler = getSearchHandler(makeDeps({router}));

		await handler({operation: 'byTag', query: 'x'}, makeExtra('kado_searcher-key'));
		expect(router).toHaveBeenCalledOnce();
	});

	it('returns isError:true when permission is denied', async () => {
		const denyError = makeCoreError({code: 'UNAUTHORIZED'});
		const deps = makeDeps({gates: [makeDenyGate(denyError)]});
		const handler = getSearchHandler(deps);

		const result = await handler({operation: 'byTag', query: 'x'}, makeExtra());

		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('UNAUTHORIZED');
	});

	it('returns isError:true when the router returns a CoreError', async () => {
		const coreError: CoreError = {code: 'VALIDATION_ERROR', message: 'Bad query'};
		const router = vi.fn(async () => coreError);
		const handler = getSearchHandler(makeDeps({router}));

		const result = await handler({operation: 'byTag', query: 'x'}, makeExtra());

		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('VALIDATION_ERROR');
	});

	it('injects scopePatterns from key config into the search request', async () => {
		const security = makeSecurityConfig({
			listMode: 'whitelist',
			paths: [{path: 'projects/**', permissions: makeReadPermissions()}],
		});
		const config: Partial<KadoConfig> = {
			security,
			apiKeys: [
				makeApiKey('kado_test-key', {
					paths: [{path: 'projects/**', permissions: makeReadPermissions()}],
				}),
			],
		};
		const searchResult = makeSearchResult({
			items: [
				{path: 'projects/a.md', name: 'a.md', created: 1000, modified: 2000, size: 10},
			],
		});
		const router = vi.fn(async () => searchResult);
		const deps = makeDeps({router, configManager: makeConfigManager(config)});
		const handler = getSearchHandler(deps);

		await handler({operation: 'byTag', query: 'x'}, makeExtra());

		// The router receives the request with scopePatterns injected
		const routedRequest = (router.mock.calls as unknown as [CoreSearchRequest[]])[0][0];
		expect(routedRequest!.scopePatterns).toEqual(['projects/**']);
	});

	it('passes through adapter-filtered results without re-filtering', async () => {
		const security = makeSecurityConfig({
			listMode: 'whitelist',
			paths: [{path: 'projects/**', permissions: makeReadPermissions()}],
		});
		const config: Partial<KadoConfig> = {
			security,
			apiKeys: [
				makeApiKey('kado_test-key', {
					paths: [{path: 'projects/**', permissions: makeReadPermissions()}],
				}),
			],
		};
		// Simulate adapter already filtered — only in-scope items returned
		const searchResult = makeSearchResult({
			items: [
				{path: 'projects/a.md', name: 'a.md', created: 1000, modified: 2000, size: 10},
			],
			total: 1,
		});
		const router = vi.fn(async () => searchResult);
		const deps = makeDeps({router, configManager: makeConfigManager(config)});
		const handler = getSearchHandler(deps);

		const result = await handler({operation: 'byName', query: 'a'}, makeExtra());

		expect(result.isError).toBeFalsy();
		const parsed = JSON.parse(firstText(result));
		expect(parsed.items).toHaveLength(1);
		expect(parsed.total).toBe(1);
	});
});

// ---------------------------------------------------------------------------
// filterResultsByScope — scope filtering
// ---------------------------------------------------------------------------

describe('filterResultsByScope()', () => {
	function makeFullConfig(overrides?: Partial<KadoConfig>): KadoConfig {
		return {...createDefaultConfig(), ...overrides};
	}

	function makeItems(...paths: string[]): CoreSearchItem[] {
		return paths.map((p) => ({path: p, name: p.split('/').pop()!, created: 1000, modified: 2000, size: 10}));
	}

	it('returns only items matching both global and key whitelist patterns', () => {
		const config = makeFullConfig({
			security: makeSecurityConfig({paths: [{path: 'docs/**', permissions: makeReadPermissions()}]}),
			apiKeys: [makeApiKey('key-1', {paths: [{path: 'docs/**', permissions: makeReadPermissions()}]})],
		});

		const items = makeItems('docs/readme.md', 'secret/passwd.md', 'docs/guide.md');
		const filtered = filterResultsByScope(items, 'key-1', config);

		expect(filtered).toHaveLength(2);
		expect(filtered.map((i) => i.path)).toEqual(['docs/readme.md', 'docs/guide.md']);
	});

	it('returns empty array when the key has no whitelist paths (empty whitelist = no access)', () => {
		const config = makeFullConfig({
			security: makeSecurityConfig({paths: [{path: 'docs/**', permissions: makeReadPermissions()}]}),
			apiKeys: [makeApiKey('key-1', {listMode: 'whitelist', paths: []})],
		});
		const items = makeItems('docs/readme.md');
		const filtered = filterResultsByScope(items, 'key-1', config);

		expect(filtered).toHaveLength(0);
	});

	it('returns empty array when the key is unknown', () => {
		const config = makeFullConfig();
		const items = makeItems('docs/readme.md');
		const filtered = filterResultsByScope(items, 'unknown-key', config);

		expect(filtered).toHaveLength(0);
	});

	it('returns items matching either of multiple key whitelist path patterns', () => {
		const config = makeFullConfig({
			security: makeSecurityConfig({listMode: 'blacklist', paths: []}),
			apiKeys: [
				makeApiKey('key-1', {
					listMode: 'whitelist',
					paths: [
						{path: 'docs/**', permissions: makeReadPermissions()},
						{path: 'logs/**', permissions: makeReadPermissions()},
					],
				}),
			],
		});

		const items = makeItems('docs/a.md', 'logs/b.log', 'secret/c.md');
		const filtered = filterResultsByScope(items, 'key-1', config);

		expect(filtered).toHaveLength(2);
		expect(filtered.map((i) => i.path)).toEqual(['docs/a.md', 'logs/b.log']);
	});

	it('excludes items matching a global blacklist pattern', () => {
		const config = makeFullConfig({
			security: makeSecurityConfig({
				listMode: 'blacklist',
				paths: [{path: 'private/**', permissions: makeNoPermissions()}],
			}),
			apiKeys: [makeApiKey('key-1', {listMode: 'blacklist', paths: []})],
		});

		const items = makeItems('projects/a.md', 'private/secret.md', 'projects/b.md');
		const filtered = filterResultsByScope(items, 'key-1', config);

		expect(filtered).toHaveLength(2);
		expect(filtered.map((i) => i.path)).toEqual(['projects/a.md', 'projects/b.md']);
	});

	it('excludes items matching a key blacklist pattern', () => {
		const config = makeFullConfig({
			security: makeSecurityConfig({listMode: 'blacklist', paths: []}),
			apiKeys: [
				makeApiKey('key-1', {
					listMode: 'blacklist',
					paths: [{path: 'restricted/**', permissions: makeNoPermissions()}],
				}),
			],
		});

		const items = makeItems('projects/a.md', 'restricted/secret.md');
		const filtered = filterResultsByScope(items, 'key-1', config);

		expect(filtered).toHaveLength(1);
		expect(filtered[0]!.path).toBe('projects/a.md');
	});
});

// ---------------------------------------------------------------------------
// filterResultsByScope — folder-aware scope filter (T4.2)
// ---------------------------------------------------------------------------

describe('filterResultsByScope() — folder items', () => {
	function makeConfig(
		globalListMode: 'whitelist' | 'blacklist',
		globalPaths: string[],
		keyListMode: 'whitelist' | 'blacklist',
		keyPaths: string[],
	): KadoConfig {
		return {
			...createDefaultConfig(),
			security: makeSecurityConfig({
				listMode: globalListMode,
				paths: globalPaths.map((p) => ({path: p, permissions: globalListMode === 'blacklist' ? makeNoPermissions() : makeReadPermissions()})),
			}),
			apiKeys: [
				makeApiKey('key-1', {
					listMode: keyListMode,
					paths: keyPaths.map((p) => ({path: p, permissions: keyListMode === 'blacklist' ? makeNoPermissions() : makeReadPermissions()})),
				}),
			],
		};
	}

	function makeFolderItem(path: string, childCount = 5): CoreSearchItem {
		return {path, name: path.split('/').pop()!, created: 1000, modified: 2000, size: 0, type: 'folder', childCount};
	}

	function makeFileItem(path: string): CoreSearchItem {
		return {path, name: path.split('/').pop()!, created: 1000, modified: 2000, size: 100, type: 'file'};
	}

	// T4.2-case-1: whitelist folder visibility
	it('returns a folder item when a whitelist pattern could match its children', () => {
		const config = makeConfig('whitelist', ['Atlas/**'], 'whitelist', ['Atlas/**']);
		const items: CoreSearchItem[] = [makeFolderItem('Atlas'), makeFolderItem('Notes')];
		const filtered = filterResultsByScope(items, 'key-1', config);

		expect(filtered).toHaveLength(1);
		expect(filtered[0]!.path).toBe('Atlas');
	});

	// T4.2-case-2: blacklist folder blocking
	it('filters out a folder item when a blacklist pattern covers its children', () => {
		const config = makeConfig('blacklist', ['Private/**'], 'blacklist', ['Private/**']);
		const items: CoreSearchItem[] = [makeFolderItem('Private')];
		const filtered = filterResultsByScope(items, 'key-1', config);

		expect(filtered).toHaveLength(0);
	});

	// T4.2-case-3: blacklist parent-leakage prevention
	it('does NOT block a folder when the blacklist pattern covers only unrelated descendants', () => {
		const config = makeConfig('blacklist', ['Private/**'], 'blacklist', ['Private/**']);
		const items: CoreSearchItem[] = [makeFolderItem('Atlas'), makeFolderItem('Private')];
		const filtered = filterResultsByScope(items, 'key-1', config);

		expect(filtered).toHaveLength(1);
		expect(filtered[0]!.path).toBe('Atlas');
	});

	// T4.2-case-4: file items unchanged (regression)
	it('keeps file items by read permission — whitelist allows, read-blocking blacklist blocks', () => {
		const whitelistConfig = makeConfig('whitelist', ['Atlas/**'], 'whitelist', ['Atlas/**']);
		const fileInScope = makeFileItem('Atlas/note.md');
		const fileOutOfScope = makeFileItem('Other/note.md');

		const wFiltered = filterResultsByScope([fileInScope, fileOutOfScope], 'key-1', whitelistConfig);
		expect(wFiltered).toHaveLength(1);
		expect(wFiltered[0]!.path).toBe('Atlas/note.md');

		const blacklistConfig = makeConfig('blacklist', ['Atlas/**'], 'blacklist', ['Atlas/**']);
		const bFiltered = filterResultsByScope([fileInScope, fileOutOfScope], 'key-1', blacklistConfig);
		expect(bFiltered).toHaveLength(1);
		expect(bFiltered[0]!.path).toBe('Other/note.md');
	});

	// T4.2-case-5: defense-in-depth consistency — tools-layer agrees with core helper
	// Both the adapter (T4.1) and this tools-layer filter use dirCouldContainMatches.
	// We verify that for 'Atlas' folder with whitelist ['Atlas/**'], both the tools-layer
	// filterResultsByScope and the underlying dirCouldContainMatches agree it is visible.
	it('agrees with dirCouldContainMatches for Atlas folder with whitelist [Atlas/**]', async () => {
		const {dirCouldContainMatches} = await import('../../src/core/glob-match');

		const config = makeConfig('whitelist', ['Atlas/**'], 'whitelist', ['Atlas/**']);
		const folderItem = makeFolderItem('Atlas');

		// Core helper: dirCouldContainMatches says Atlas/ could contain matches for 'Atlas/**'
		const coreVerdict = dirCouldContainMatches('Atlas/**', 'Atlas/');
		expect(coreVerdict).toBe(true);

		// Tools-layer: filterResultsByScope should agree and include Atlas
		const toolsResult = filterResultsByScope([folderItem], 'key-1', config);
		expect(toolsResult).toHaveLength(1);
		expect(toolsResult[0]!.path).toBe('Atlas');
	});
});

// ---------------------------------------------------------------------------
// computeAllowedTags
// ---------------------------------------------------------------------------

describe('computeAllowedTags()', () => {
	function makeTagConfig(globalTags: string[], keyTags: string[]): KadoConfig {
		return {
			...createDefaultConfig(),
			security: {
				...createDefaultConfig().security,
				tags: globalTags,
			},
			apiKeys: [{
				id: 'key-1',
				ref: TEST_KEY_REF,
				label: 'Test',
				enabled: true,
				createdAt: Date.now(),
				listMode: 'whitelist',
				paths: [],
				tags: keyTags,
				tagAllow: [],
				tagDeny: [],
				allowActiveNote: false,
				allowOtherNotes: false,
			}],
		};
	}

	it('returns empty when both global and key tags are empty (whitelist: no access)', () => {
		const result = computeAllowedTags('key-1', makeTagConfig([], []));
		expect(result).toEqual([]);
	});

	it('returns empty when global tags are empty (empty whitelist blocks)', () => {
		const result = computeAllowedTags('key-1', makeTagConfig([], ['project', 'active']));
		expect(result).toEqual([]);
	});

	it('returns empty when key tags are empty (empty whitelist blocks)', () => {
		const result = computeAllowedTags('key-1', makeTagConfig(['project', 'active'], []));
		expect(result).toEqual([]);
	});

	it('returns intersection when both have tags', () => {
		const result = computeAllowedTags('key-1', makeTagConfig(['project', 'active', 'archive'], ['project', 'archive']));
		expect(result).toEqual(['project', 'archive']);
	});

	it('returns empty when intersection is empty', () => {
		const result = computeAllowedTags('key-1', makeTagConfig(['project'], ['archive']));
		expect(result).toEqual([]);
	});

	it('returns empty for unknown key', () => {
		const result = computeAllowedTags('unknown', makeTagConfig(['project'], ['project']));
		expect(result).toEqual([]);
	});

	it('global * permits all key tags', () => {
		const result = computeAllowedTags('key-1', makeTagConfig(['*'], ['project', 'active']));
		expect(result).toEqual(['project', 'active']);
	});

	it('global bare name permits key sub-tags via matchTag', () => {
		const result = computeAllowedTags('key-1', makeTagConfig(['MiYo-Tomo'], ['MiYo-Tomo/proposed']));
		expect(result).toEqual(['MiYo-Tomo/proposed']);
	});

	it('adds the key\'s "Only notes tagged" rules even without search tags (#81)', () => {
		const config = makeTagConfig([], []);
		config.apiKeys[0]!.tagAllow = ['#Work'];
		expect(computeAllowedTags('key-1', config)).toEqual(['Work']);
	});

	it('adds global "Only notes tagged" rules, deduped, after the search-tag intersection (#81)', () => {
		const config = makeTagConfig(['project'], ['project']);
		config.security.tagAllow = ['Work', 'project'];
		config.apiKeys[0]!.tagAllow = ['Work'];
		expect(computeAllowedTags('key-1', config)).toEqual(['project', 'Work']);
	});

	it('does not add "Never notes tagged" rules to the search scope (#81)', () => {
		const config = makeTagConfig([], []);
		config.apiKeys[0]!.tagDeny = ['Private'];
		expect(computeAllowedTags('key-1', config)).toEqual([]);
	});
});

// ---------------------------------------------------------------------------
// computeScopePatterns (M7)
// ---------------------------------------------------------------------------

describe('computeScopePatterns()', () => {
	function makeConfig(
		globalListMode: 'whitelist' | 'blacklist',
		globalPaths: string[],
		keyListMode: 'whitelist' | 'blacklist',
		keyPaths: string[],
	): KadoConfig {
		return {
			...createDefaultConfig(),
			security: makeSecurityConfig({
				listMode: globalListMode,
				paths: globalPaths.map((p) => ({path: p, permissions: globalListMode === 'blacklist' ? makeNoPermissions() : makeReadPermissions()})),
			}),
			apiKeys: [
				makeApiKey('key-1', {
					listMode: keyListMode,
					paths: keyPaths.map((p) => ({path: p, permissions: keyListMode === 'blacklist' ? makeNoPermissions() : makeReadPermissions()})),
				}),
			],
		};
	}

	it('returns key paths when key is whitelist mode', () => {
		const config = makeConfig('whitelist', ['projects/**'], 'whitelist', ['projects/alpha/**']);
		const result = computeScopePatterns('key-1', config);
		expect(result).toEqual(['projects/alpha/**']);
	});

	it('returns global whitelist paths when key is blacklist and global is whitelist', () => {
		const config = makeConfig('whitelist', ['allowed/**', 'shared/**'], 'blacklist', ['allowed/secret/**']);
		const result = computeScopePatterns('key-1', config);
		expect(result).toEqual(['allowed/**', 'shared/**']);
	});

	it('returns undefined when both global and key are blacklist mode', () => {
		const config = makeConfig('blacklist', ['private/**'], 'blacklist', ['restricted/**']);
		const result = computeScopePatterns('key-1', config);
		expect(result).toBeUndefined();
	});

	it('returns empty array for unknown key', () => {
		const config = makeConfig('whitelist', ['docs/**'], 'whitelist', ['docs/**']);
		const result = computeScopePatterns('unknown-key', config);
		expect(result).toEqual([]);
	});

	it('returns empty key paths when key whitelist has no configured paths', () => {
		const config = makeConfig('whitelist', ['docs/**'], 'whitelist', []);
		const result = computeScopePatterns('key-1', config);
		expect(result).toEqual([]);
	});
});

// ---------------------------------------------------------------------------
// kadoSearchShape — depth and description
// ---------------------------------------------------------------------------

describe('kadoSearchShape — depth and description', () => {
	const schema = z.object(kadoSearchShape);

	it('schema accepts valid depth', () => {
		const result = schema.safeParse({operation: 'listDir', depth: 5});
		expect(result.success).toBe(true);
	});

	it('schema accepts depth omitted', () => {
		const result = schema.safeParse({operation: 'listDir'});
		expect(result.success).toBe(true);
	});

	it('schema rejects invalid depth — negative', () => {
		const result = schema.safeParse({operation: 'listDir', depth: -1});
		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.error).toBeInstanceOf(z.ZodError);
		}
	});

	it('schema rejects invalid depth — zero', () => {
		const result = schema.safeParse({operation: 'listDir', depth: 0});
		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.error).toBeInstanceOf(z.ZodError);
		}
	});

	it('schema rejects invalid depth — non-integer', () => {
		const result = schema.safeParse({operation: 'listDir', depth: 1.5});
		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.error).toBeInstanceOf(z.ZodError);
		}
	});

	it('schema rejects invalid depth — string', () => {
		const result = schema.safeParse({operation: 'listDir', depth: '5' as unknown as number});
		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.error).toBeInstanceOf(z.ZodError);
		}
	});

	it('tool description and schema contain required documentation substrings', () => {
		const pathDesc = kadoSearchShape.path.description ?? '';
		const depthDesc = kadoSearchShape.depth.description ?? '';
		const combined = KADO_SEARCH_TOOL_DESCRIPTION + pathDesc + depthDesc;

		for (const substring of ['type', 'folder', 'childCount', 'depth', '/', 'VALIDATION_ERROR', 'NOT_FOUND']) {
			expect(combined, `expected combined description to contain "${substring}"`).toContain(substring);
		}
	});
});

describe('tool descriptions — CONFLICT reason', () => {
	it.each([
		['kado-write', KADO_WRITE_TOOL_DESCRIPTION],
		['kado-delete', KADO_DELETE_TOOL_DESCRIPTION],
		['kado-rename', KADO_RENAME_TOOL_DESCRIPTION],
	])('%s description says a CONFLICT carries a reason', (_tool, description) => {
		expect(description).toMatch(/CONFLICT[^.]*carries a "reason"/);
	});
});

// ---------------------------------------------------------------------------
// kado-open-notes handler (T2.2 spec 006)
// ---------------------------------------------------------------------------

vi.mock('../../src/obsidian/open-notes-adapter', () => ({
	enumerateOpenNotes: vi.fn(() => [] as OpenNoteDescriptor[]),
}));

describe('kado-open-notes handler', () => {
	// Import the mock so we can configure it per-test
	async function getHandler(deps: ToolDependencies) {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], deps);
		const reg = server.tools.find((t) => t.name === 'kado-open-notes')!;
		return reg.handler;
	}

	function makeOpenNotesDescriptor(overrides?: Partial<OpenNoteDescriptor>): OpenNoteDescriptor {
		return {
			name: 'note',
			path: 'notes/note.md',
			active: false,
			type: 'markdown',
			...overrides,
		};
	}

	function makeOpenNotesConfig(opts: {
		globalActive?: boolean;
		globalOther?: boolean;
		keyActive?: boolean;
		keyOther?: boolean;
		keyPaths?: {path: string}[];
		globalPaths?: {path: string}[];
	} = {}): Partial<KadoConfig> {
		return {
			security: makeSecurityConfig({
				allowActiveNote: opts.globalActive ?? true,
				allowOtherNotes: opts.globalOther ?? true,
				listMode: 'whitelist',
				paths: (opts.globalPaths ?? [{path: 'notes/**'}]).map((p) => ({
					path: p.path,
					permissions: makeReadPermissions(),
				})),
			}),
			apiKeys: [makeApiKey('kado_test-key', {
				allowActiveNote: opts.keyActive ?? true,
				allowOtherNotes: opts.keyOther ?? true,
				listMode: 'whitelist',
				paths: (opts.keyPaths ?? [{path: 'notes/**'}]).map((p) => ({
					path: p.path,
					permissions: makeReadPermissions(),
				})),
			})],
		};
	}

	// Scenario 1: Missing bearer token → UNAUTHORIZED
	it('returns UNAUTHORIZED when bearer token is absent', async () => {
		const {enumerateOpenNotes} = await import('../../src/obsidian/open-notes-adapter');
		vi.mocked(enumerateOpenNotes).mockReturnValue([]);
		const handler = await getHandler(makeDeps());
		const extraWithoutAuth = {...makeExtra(), authInfo: undefined};

		const result = await handler({}, extraWithoutAuth);

		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('UNAUTHORIZED');
		expect(vi.mocked(enumerateOpenNotes)).not.toHaveBeenCalled();
	});

	// Scenario 2: Both gates off, scope:'all' → FORBIDDEN with gate:'feature-gate'; no adapter call
	it('returns FORBIDDEN with gate:feature-gate when both feature flags are off; adapter not called', async () => {
		const {enumerateOpenNotes} = await import('../../src/obsidian/open-notes-adapter');
		vi.mocked(enumerateOpenNotes).mockReturnValue([]);
		const config = makeOpenNotesConfig({globalActive: false, globalOther: false, keyActive: false, keyOther: false});
		const handler = await getHandler(makeDeps({configManager: makeConfigManager(config)}));

		const result = await handler({scope: 'all'}, makeExtra());

		expect(result.isError).toBe(true);
		const parsed = JSON.parse(firstText(result));
		expect(parsed.code).toBe('FORBIDDEN');
		expect(vi.mocked(enumerateOpenNotes)).not.toHaveBeenCalled();
	});

	// L5 — ADR-4: MCP response on gate-denial must not leak any note paths
	it('gate-denial response body has no path key and no note path values (ADR-4 leak check)', async () => {
		const {enumerateOpenNotes} = await import('../../src/obsidian/open-notes-adapter');
		const note1 = makeOpenNotesDescriptor({path: 'notes/sensitive.md', name: 'sensitive', active: true});
		const note2 = makeOpenNotesDescriptor({path: 'private/personal.md', name: 'personal', active: false});
		vi.mocked(enumerateOpenNotes).mockReturnValue([note1, note2]);
		// All flags off — gate will deny before adapter is ever called
		const config = makeOpenNotesConfig({globalActive: false, globalOther: false, keyActive: false, keyOther: false});
		const handler = await getHandler(makeDeps({configManager: makeConfigManager(config)}));

		const result = await handler({scope: 'all'}, makeExtra());

		expect(result.isError).toBe(true);
		const rawText = firstText(result);
		const parsed = JSON.parse(rawText);

		// The response body must not have a path key
		expect(Object.prototype.hasOwnProperty.call(parsed, 'path')).toBe(false);
		// The raw response text must not contain any open-notes path strings
		expect(rawText.includes('notes/sensitive.md')).toBe(false);
		expect(rawText.includes('private/personal.md')).toBe(false);
	});

	// Scenario 3: scope:'active', gates allow, one markdown open with active:true
	it('returns only the active note when scope is active and gates allow', async () => {
		const {enumerateOpenNotes} = await import('../../src/obsidian/open-notes-adapter');
		const activeNote = makeOpenNotesDescriptor({path: 'notes/active.md', name: 'active', active: true});
		vi.mocked(enumerateOpenNotes).mockReturnValue([activeNote]);
		const config = makeOpenNotesConfig({keyPaths: [{path: 'notes/**'}], globalPaths: [{path: 'notes/**'}]});
		const handler = await getHandler(makeDeps({configManager: makeConfigManager(config)}));

		const result = await handler({scope: 'active'}, makeExtra());

		expect(result.isError).toBeFalsy();
		const parsed = JSON.parse(firstText(result));
		expect(parsed.notes).toHaveLength(1);
		expect(parsed.notes[0].active).toBe(true);
		expect(parsed.notes[0].path).toBe('notes/active.md');
	});

	// Scenario 4: scope:'other', two files open (one active, one not) → only non-active returned
	it('returns only non-active notes when scope is other', async () => {
		const {enumerateOpenNotes} = await import('../../src/obsidian/open-notes-adapter');
		const activeNote = makeOpenNotesDescriptor({path: 'notes/active.md', name: 'active', active: true});
		const otherNote = makeOpenNotesDescriptor({path: 'notes/other.md', name: 'other', active: false});
		vi.mocked(enumerateOpenNotes).mockReturnValue([activeNote, otherNote]);
		const config = makeOpenNotesConfig({keyPaths: [{path: 'notes/**'}], globalPaths: [{path: 'notes/**'}]});
		const handler = await getHandler(makeDeps({configManager: makeConfigManager(config)}));

		const result = await handler({scope: 'other'}, makeExtra());

		expect(result.isError).toBeFalsy();
		const parsed = JSON.parse(firstText(result));
		expect(parsed.notes).toHaveLength(1);
		expect(parsed.notes[0].active).toBe(false);
		expect(parsed.notes[0].path).toBe('notes/other.md');
	});

	// Scenario 5: scope:'all', three files open, key has R on only two → third silently omitted
	it('silently omits notes outside path ACL when scope is all', async () => {
		const {enumerateOpenNotes} = await import('../../src/obsidian/open-notes-adapter');
		const note1 = makeOpenNotesDescriptor({path: 'notes/a.md', name: 'a', active: true});
		const note2 = makeOpenNotesDescriptor({path: 'notes/b.md', name: 'b', active: false});
		const note3 = makeOpenNotesDescriptor({path: 'private/secret.md', name: 'secret', active: false});
		vi.mocked(enumerateOpenNotes).mockReturnValue([note1, note2, note3]);
		const config = makeOpenNotesConfig({keyPaths: [{path: 'notes/**'}], globalPaths: [{path: 'notes/**'}]});
		const handler = await getHandler(makeDeps({configManager: makeConfigManager(config)}));

		const result = await handler({scope: 'all'}, makeExtra());

		expect(result.isError).toBeFalsy();
		const parsed = JSON.parse(firstText(result));
		expect(parsed.notes).toHaveLength(2);
		expect(parsed.notes.map((n: OpenNoteDescriptor) => n.path)).not.toContain('private/secret.md');
	});

	// Scenario 6: scope:'all', only allowActiveNote on → response contains only the active file
	it('filters to only active note when only allowActiveNote is on for scope:all', async () => {
		const {enumerateOpenNotes} = await import('../../src/obsidian/open-notes-adapter');
		const activeNote = makeOpenNotesDescriptor({path: 'notes/active.md', name: 'active', active: true});
		const otherNote = makeOpenNotesDescriptor({path: 'notes/other.md', name: 'other', active: false});
		vi.mocked(enumerateOpenNotes).mockReturnValue([activeNote, otherNote]);
		const config = makeOpenNotesConfig({
			globalActive: true, globalOther: false,
			keyActive: true, keyOther: false,
			keyPaths: [{path: 'notes/**'}], globalPaths: [{path: 'notes/**'}],
		});
		const handler = await getHandler(makeDeps({configManager: makeConfigManager(config)}));

		const result = await handler({scope: 'all'}, makeExtra());

		expect(result.isError).toBeFalsy();
		const parsed = JSON.parse(firstText(result));
		expect(parsed.notes).toHaveLength(1);
		expect(parsed.notes[0].active).toBe(true);
	});

	// Scenario 7: all files filtered by path ACL → { notes: [] } with no error
	it('returns empty notes array (no error) when all files are filtered by path ACL', async () => {
		const {enumerateOpenNotes} = await import('../../src/obsidian/open-notes-adapter');
		const note = makeOpenNotesDescriptor({path: 'private/secret.md', name: 'secret', active: true});
		vi.mocked(enumerateOpenNotes).mockReturnValue([note]);
		const config = makeOpenNotesConfig({keyPaths: [{path: 'notes/**'}], globalPaths: [{path: 'notes/**'}]});
		const handler = await getHandler(makeDeps({configManager: makeConfigManager(config)}));

		const result = await handler({scope: 'all'}, makeExtra());

		expect(result.isError).toBeFalsy();
		const parsed = JSON.parse(firstText(result));
		expect(parsed.notes).toHaveLength(0);
	});

	// Scenario 8: zero files open + gates on → { notes: [] } with no error
	it('returns empty notes array when no files are open and gates allow', async () => {
		const {enumerateOpenNotes} = await import('../../src/obsidian/open-notes-adapter');
		vi.mocked(enumerateOpenNotes).mockReturnValue([]);
		const config = makeOpenNotesConfig();
		const handler = await getHandler(makeDeps({configManager: makeConfigManager(config)}));

		const result = await handler({scope: 'all'}, makeExtra());

		expect(result.isError).toBeFalsy();
		const parsed = JSON.parse(firstText(result));
		expect(parsed.notes).toHaveLength(0);
	});

	// Scenario 9: adapter throws unexpected error → INTERNAL_ERROR
	it('returns INTERNAL_ERROR when the adapter throws an unexpected error', async () => {
		const {enumerateOpenNotes} = await import('../../src/obsidian/open-notes-adapter');
		vi.mocked(enumerateOpenNotes).mockImplementation(() => {
			throw new Error('Unexpected Obsidian API failure');
		});
		const config = makeOpenNotesConfig();
		const handler = await getHandler(makeDeps({configManager: makeConfigManager(config)}));

		const result = await handler({scope: 'all'}, makeExtra());

		expect(result.isError).toBe(true);
		const parsed = JSON.parse(firstText(result));
		expect(parsed.code).toBe('INTERNAL_ERROR');
		// Static redacted message — raw exception must not leak to the client.
		expect(parsed.message).toBe('An unexpected error occurred');
		expect(parsed.message).not.toContain('Unexpected Obsidian API failure');
	});

	// L6-a: scope:'active' when no file is currently open → { notes: [] } (no error)
	it('returns empty notes array (no error) when scope is active and no file is open', async () => {
		const {enumerateOpenNotes} = await import('../../src/obsidian/open-notes-adapter');
		// No notes open — enumerateOpenNotes returns []
		vi.mocked(enumerateOpenNotes).mockReturnValue([]);
		const config = makeOpenNotesConfig({
			globalActive: true, globalOther: true,
			keyActive: true, keyOther: true,
			keyPaths: [{path: 'notes/**'}], globalPaths: [{path: 'notes/**'}],
		});
		const handler = await getHandler(makeDeps({configManager: makeConfigManager(config)}));

		const result = await handler({scope: 'active'}, makeExtra());

		expect(result.isError).toBeFalsy();
		const parsed = JSON.parse(firstText(result));
		expect(parsed.notes).toHaveLength(0);
	});

	// L6-b: scope:'all', only KEY has active on but GLOBAL does NOT → feature-gate deny (AND semantics)
	it('denies via feature-gate when global allowActiveNote is off and key allowActiveNote is on (AND semantics)', async () => {
		const {enumerateOpenNotes} = await import('../../src/obsidian/open-notes-adapter');
		// Clear call history from previous tests so we can assert this specific invocation.
		vi.mocked(enumerateOpenNotes).mockClear();
		vi.mocked(enumerateOpenNotes).mockReturnValue([]);
		// Global OFF, Key ON — AND semantics means this must deny
		const config = makeOpenNotesConfig({
			globalActive: false, globalOther: false,
			keyActive: true, keyOther: true,
		});
		const handler = await getHandler(makeDeps({configManager: makeConfigManager(config)}));

		const result = await handler({scope: 'all'}, makeExtra());

		expect(result.isError).toBe(true);
		const parsed = JSON.parse(firstText(result));
		expect(parsed.code).toBe('FORBIDDEN');
		// Adapter must not have been called — gate fired before enumeration
		expect(vi.mocked(enumerateOpenNotes)).not.toHaveBeenCalled();
	});

	// L6-c: scope:'other' end-to-end with mixed ACL — active file excluded, only non-active permitted notes returned
	it('scope:other returns only non-active notes that pass path ACL, excluding active and ACL-filtered notes', async () => {
		const {enumerateOpenNotes} = await import('../../src/obsidian/open-notes-adapter');
		const activeNote = makeOpenNotesDescriptor({path: 'notes/active.md', name: 'active', active: true});
		const permittedOther = makeOpenNotesDescriptor({path: 'notes/other.md', name: 'other', active: false});
		const filteredOther = makeOpenNotesDescriptor({path: 'private/secret.md', name: 'secret', active: false});
		vi.mocked(enumerateOpenNotes).mockReturnValue([activeNote, permittedOther, filteredOther]);
		// Key has whitelist access to notes/** only — private/ is ACL-filtered
		const config = makeOpenNotesConfig({
			globalActive: true, globalOther: true,
			keyActive: true, keyOther: true,
			keyPaths: [{path: 'notes/**'}], globalPaths: [{path: 'notes/**'}],
		});
		const handler = await getHandler(makeDeps({configManager: makeConfigManager(config)}));

		const result = await handler({scope: 'other'}, makeExtra());

		expect(result.isError).toBeFalsy();
		const parsed = JSON.parse(firstText(result));
		// Only the non-active permitted note survives; active and filtered are both absent
		expect(parsed.notes).toHaveLength(1);
		expect(parsed.notes[0].path).toBe('notes/other.md');
		expect(parsed.notes[0].active).toBe(false);
		// Neither the active note path nor the ACL-filtered path should appear
		const paths = parsed.notes.map((n: OpenNoteDescriptor) => n.path);
		expect(paths).not.toContain('notes/active.md');
		expect(paths).not.toContain('private/secret.md');
	});
});

// ---------------------------------------------------------------------------
// INTERNAL_ERROR message redaction (security hardening)
//
// When a tool handler's catch branch fires on an UNEXPECTED exception (adapter
// throws a raw Error, not a structured CoreError), the response message must
// be a static string — NOT the raw exception text, which may include internal
// paths, Obsidian internals, or stack fragments.
// ---------------------------------------------------------------------------

describe('INTERNAL_ERROR message redaction', () => {
	const SENSITIVE_FRAGMENT = 'internal-vault-path-/etc/passwd';

	function throwingRouter() {
		return vi.fn(async () => {
			throw new Error(SENSITIVE_FRAGMENT);
		});
	}

	function getHandlerByName(deps: ToolDependencies, name: string) {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], deps);
		const reg = server.tools.find((t) => t.name === name);
		if (!reg) throw new Error(`tool ${name} not registered`);
		return reg.handler;
	}

	it('kado-read: static message on unexpected router throw, no exception text in response', async () => {
		const handler = getHandlerByName(makeDeps({router: throwingRouter()}), 'kado-read');
		const result = await handler({operation: 'note', path: 'notes/a.md'}, makeExtra());
		const parsed = JSON.parse(firstText(result));

		expect(result.isError).toBe(true);
		expect(parsed.code).toBe('INTERNAL_ERROR');
		expect(parsed.message).toBe('An unexpected error occurred');
		expect(firstText(result)).not.toContain(SENSITIVE_FRAGMENT);
	});

	it('kado-write: static message on unexpected router throw, no exception text in response', async () => {
		const handler = getHandlerByName(makeDeps({router: throwingRouter()}), 'kado-write');
		const result = await handler(
			{operation: 'note', path: 'notes/a.md', content: 'text'},
			makeExtra(),
		);
		const parsed = JSON.parse(firstText(result));

		expect(result.isError).toBe(true);
		expect(parsed.code).toBe('INTERNAL_ERROR');
		expect(parsed.message).toBe('An unexpected error occurred');
		expect(firstText(result)).not.toContain(SENSITIVE_FRAGMENT);
	});

	it('kado-delete: static message on unexpected router throw, no exception text in response', async () => {
		const handler = getHandlerByName(makeDeps({router: throwingRouter()}), 'kado-delete');
		const result = await handler(
			{operation: 'note', path: 'notes/a.md', expectedModified: 1},
			makeExtra(),
		);
		const parsed = JSON.parse(firstText(result));

		expect(result.isError).toBe(true);
		expect(parsed.code).toBe('INTERNAL_ERROR');
		expect(parsed.message).toBe('An unexpected error occurred');
		expect(firstText(result)).not.toContain(SENSITIVE_FRAGMENT);
	});

	it('kado-search: static message on unexpected router throw, no exception text in response', async () => {
		const handler = getHandlerByName(makeDeps({router: throwingRouter()}), 'kado-search');
		const result = await handler({operation: 'listTags'}, makeExtra());
		const parsed = JSON.parse(firstText(result));

		expect(result.isError).toBe(true);
		expect(parsed.code).toBe('INTERNAL_ERROR');
		expect(parsed.message).toBe('An unexpected error occurred');
		expect(firstText(result)).not.toContain(SENSITIVE_FRAGMENT);
	});
});

// ---------------------------------------------------------------------------
// kadoReadShape — partial note read params (T5.1)
// ---------------------------------------------------------------------------

describe('kadoReadShape — partial note read params', () => {
	const schema = z.object(kadoReadShape);

	// --- existing params regression ---

	it('accepts existing params: operation and path', () => {
		const result = schema.safeParse({operation: 'note', path: 'notes/a.md'});
		expect(result.success).toBe(true);
	});

	it('accepts all existing operations', () => {
		for (const op of ['note', 'frontmatter', 'file', 'dataview-inline-field', 'tags'] as const) {
			const result = schema.safeParse({operation: op, path: 'notes/a.md'});
			expect(result.success, `operation=${op} should be accepted`).toBe(true);
		}
	});

	// --- mode ---

	it('accepts mode=firstXChars', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'firstXChars'});
		expect(result.success).toBe(true);
	});

	it('accepts mode=firstXWords', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'firstXWords'});
		expect(result.success).toBe(true);
	});

	it('accepts mode=section', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'section'});
		expect(result.success).toBe(true);
	});

	it('accepts mode=range', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'range'});
		expect(result.success).toBe(true);
	});

	it('rejects unknown mode value', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'bogus'});
		expect(result.success).toBe(false);
	});

	it('mode is optional — absent does not fail parse', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md'});
		expect(result.success).toBe(true);
	});

	it('mode field has a non-empty description', () => {
		expect(kadoReadShape.mode.description).toBeTruthy();
	});

	// --- limit ---

	it('accepts positive integer limit', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'firstXChars', limit: 500});
		expect(result.success).toBe(true);
	});

	it('rejects limit=0 (must be positive)', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', limit: 0});
		expect(result.success).toBe(false);
	});

	it('rejects negative limit', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', limit: -1});
		expect(result.success).toBe(false);
	});

	it('limit is optional — absent does not fail parse', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md'});
		expect(result.success).toBe(true);
	});

	it('limit field has a non-empty description', () => {
		expect(kadoReadShape.limit.description).toBeTruthy();
	});

	// --- heading ---

	it('accepts string heading', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'section', heading: 'Introduction'});
		expect(result.success).toBe(true);
	});

	it('heading is optional', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md'});
		expect(result.success).toBe(true);
	});

	it('heading field has a non-empty description', () => {
		expect(kadoReadShape.heading.description).toBeTruthy();
	});

	// --- headingPath ---

	it('accepts string array headingPath', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'section', headingPath: ['Chapter 1', 'Section A']});
		expect(result.success).toBe(true);
	});

	it('rejects non-string element in headingPath', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', headingPath: [42 as unknown as string]});
		expect(result.success).toBe(false);
	});

	it('headingPath is optional', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md'});
		expect(result.success).toBe(true);
	});

	it('headingPath field has a non-empty description', () => {
		expect(kadoReadShape.headingPath.description).toBeTruthy();
	});

	// --- rangeBasis ---

	it('accepts rangeBasis=line', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'range', rangeBasis: 'line'});
		expect(result.success).toBe(true);
	});

	it('accepts rangeBasis=char', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'range', rangeBasis: 'char'});
		expect(result.success).toBe(true);
	});

	it('rejects unknown rangeBasis value', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', rangeBasis: 'byte'});
		expect(result.success).toBe(false);
	});

	it('rangeBasis is optional', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md'});
		expect(result.success).toBe(true);
	});

	it('rangeBasis field has a non-empty description', () => {
		expect(kadoReadShape.rangeBasis.description).toBeTruthy();
	});

	// --- start ---

	it('accepts start=0 (nonnegative)', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'range', rangeBasis: 'char', start: 0, end: 5});
		expect(result.success).toBe(true);
	});

	it('accepts positive start', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', start: 10});
		expect(result.success).toBe(true);
	});

	it('rejects negative start', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', start: -1});
		expect(result.success).toBe(false);
	});

	it('start is optional', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md'});
		expect(result.success).toBe(true);
	});

	it('start field has a non-empty description', () => {
		expect(kadoReadShape.start.description).toBeTruthy();
	});

	// --- end ---

	it('accepts end=0 (nonnegative)', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'range', rangeBasis: 'char', end: 0});
		expect(result.success).toBe(true);
	});

	it('rejects negative end', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', end: -1});
		expect(result.success).toBe(false);
	});

	it('end is optional', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md'});
		expect(result.success).toBe(true);
	});

	it('end field has a non-empty description', () => {
		expect(kadoReadShape.end.description).toBeTruthy();
	});

	// --- full combinations ---

	it('accepts full firstXChars combination', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'firstXChars', limit: 2000});
		expect(result.success).toBe(true);
	});

	it('accepts full firstXWords combination', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'firstXWords', limit: 1000});
		expect(result.success).toBe(true);
	});

	it('accepts full section-with-heading combination', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'section', heading: 'Overview'});
		expect(result.success).toBe(true);
	});

	it('accepts full section-with-headingPath combination', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'section', headingPath: ['H1', 'H2']});
		expect(result.success).toBe(true);
	});

	it('accepts full range-line combination', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'range', rangeBasis: 'line', start: 1, end: 20});
		expect(result.success).toBe(true);
	});

	it('accepts full range-char combination', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', mode: 'range', rangeBasis: 'char', start: 0, end: 500});
		expect(result.success).toBe(true);
	});
});

// ---------------------------------------------------------------------------
// kadoWriteShape — partial note write params (T5.1)
// ---------------------------------------------------------------------------

describe('kadoWriteShape — partial note write params', () => {
	const schema = z.object(kadoWriteShape);

	// --- existing params regression ---

	it('accepts existing required params: operation, path, content', () => {
		const result = schema.safeParse({operation: 'note', path: 'notes/a.md', content: 'body'});
		expect(result.success).toBe(true);
	});

	it('accepts all existing operations', () => {
		for (const op of ['note', 'frontmatter', 'file', 'dataview-inline-field'] as const) {
			const result = schema.safeParse({operation: op, path: 'notes/a.md', content: 'x'});
			expect(result.success, `operation=${op} should be accepted`).toBe(true);
		}
	});

	it('accepts existing frontmatter modes: merge and replace', () => {
		for (const m of ['merge', 'replace'] as const) {
			const result = schema.safeParse({operation: 'frontmatter', path: 'a.md', content: {}, mode: m});
			expect(result.success, `frontmatter mode=${m} should still be accepted`).toBe(true);
		}
	});

	it('accepts expectedModified (existing param)', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'x', expectedModified: 12345});
		expect(result.success).toBe(true);
	});

	// --- mode (widened) ---

	it('accepts mode=append', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'text', mode: 'append'});
		expect(result.success).toBe(true);
	});

	it('accepts mode=prepend', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'text', mode: 'prepend'});
		expect(result.success).toBe(true);
	});

	it('accepts mode=insertUnderHeading', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'text', mode: 'insertUnderHeading', heading: 'Notes'});
		expect(result.success).toBe(true);
	});

	it('accepts mode=replaceSection', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'text', mode: 'replaceSection', heading: 'Notes'});
		expect(result.success).toBe(true);
	});

	it('accepts mode=replaceRange', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'text', mode: 'replaceRange', rangeBasis: 'line', start: 1, end: 5});
		expect(result.success).toBe(true);
	});

	it('rejects unknown mode value on write', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'x', mode: 'overwrite'});
		expect(result.success).toBe(false);
	});

	it('mode is optional on write', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'body'});
		expect(result.success).toBe(true);
	});

	it('mode field has a non-empty description mentioning both frontmatter and note partial modes', () => {
		const desc = kadoWriteShape.mode.description ?? '';
		expect(desc).toBeTruthy();
		// Must document frontmatter semantics (existing)
		expect(desc).toContain('merge');
		expect(desc).toContain('replace');
		// Must document note partial-write modes (new)
		expect(desc).toContain('append');
		expect(desc).toContain('prepend');
	});

	// --- heading ---

	it('accepts heading on write', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'x', mode: 'insertUnderHeading', heading: 'Section'});
		expect(result.success).toBe(true);
	});

	it('heading is optional on write', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'x'});
		expect(result.success).toBe(true);
	});

	it('heading field has a non-empty description on write', () => {
		expect(kadoWriteShape.heading.description).toBeTruthy();
	});

	// --- headingPath ---

	it('accepts headingPath on write', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'x', mode: 'replaceSection', headingPath: ['H1', 'H2']});
		expect(result.success).toBe(true);
	});

	it('rejects non-string element in headingPath on write', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'x', headingPath: [1 as unknown as string]});
		expect(result.success).toBe(false);
	});

	it('headingPath is optional on write', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'x'});
		expect(result.success).toBe(true);
	});

	it('headingPath field has a non-empty description on write', () => {
		expect(kadoWriteShape.headingPath.description).toBeTruthy();
	});

	// --- rangeBasis ---

	it('accepts rangeBasis=line on write', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'x', mode: 'replaceRange', rangeBasis: 'line', start: 1, end: 3});
		expect(result.success).toBe(true);
	});

	it('accepts rangeBasis=char on write', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'x', mode: 'replaceRange', rangeBasis: 'char', start: 0, end: 100});
		expect(result.success).toBe(true);
	});

	it('rejects unknown rangeBasis on write', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'x', rangeBasis: 'byte'});
		expect(result.success).toBe(false);
	});

	it('rangeBasis is optional on write', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'x'});
		expect(result.success).toBe(true);
	});

	it('rangeBasis field has a non-empty description on write', () => {
		expect(kadoWriteShape.rangeBasis.description).toBeTruthy();
	});

	// --- start / end ---

	it('accepts start=0 (nonnegative) on write', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'x', mode: 'replaceRange', rangeBasis: 'char', start: 0});
		expect(result.success).toBe(true);
	});

	it('rejects negative start on write', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'x', start: -1});
		expect(result.success).toBe(false);
	});

	it('accepts end=0 (nonnegative) on write', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'x', mode: 'replaceRange', rangeBasis: 'char', end: 0});
		expect(result.success).toBe(true);
	});

	it('rejects negative end on write', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: 'x', end: -1});
		expect(result.success).toBe(false);
	});

	it('start field has a non-empty description on write', () => {
		expect(kadoWriteShape.start.description).toBeTruthy();
	});

	it('end field has a non-empty description on write', () => {
		expect(kadoWriteShape.end.description).toBeTruthy();
	});

	// --- full combinations ---

	it('accepts full append combination', () => {
		const result = schema.safeParse({operation: 'note', path: 'a.md', content: '\nNew paragraph', mode: 'append'});
		expect(result.success).toBe(true);
	});

	it('accepts full insertUnderHeading combination with headingPath', () => {
		const result = schema.safeParse({
			operation: 'note', path: 'a.md', content: '- item',
			mode: 'insertUnderHeading', headingPath: ['Chapter 1', 'Notes'],
			expectedModified: 99999,
		});
		expect(result.success).toBe(true);
	});

	it('accepts full replaceRange-line combination', () => {
		const result = schema.safeParse({
			operation: 'note', path: 'a.md', content: 'replacement',
			mode: 'replaceRange', rangeBasis: 'line', start: 5, end: 10,
			expectedModified: 88888,
		});
		expect(result.success).toBe(true);
	});
});

// ---------------------------------------------------------------------------
// kado-rename handler
// ---------------------------------------------------------------------------

describe('kado-rename handler', () => {
	function getRenameHandler(deps: ToolDependencies) {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], deps);
		return server.tools.find((t) => t.name === 'kado-rename')!.handler;
	}

	function makeRenameResult(overrides?: Partial<CoreRenameResult>): CoreRenameResult {
		return {source: 'notes/old.md', target: 'notes/new.md', modified: 2000, ...overrides};
	}

	it('routes the rename request and returns the mapped result', async () => {
		const router = vi.fn(async () => makeRenameResult({source: 'notes/a.md', target: 'notes/b.md'}));
		const handler = getRenameHandler(makeDeps({router, getFileMtime: vi.fn(() => 2000)}));

		const result = await handler(
			{operation: 'note', source: 'notes/a.md', target: 'notes/b.md', expectedModified: 2000},
			makeExtra(),
		);

		expect(result.isError).toBeFalsy();
		expect(firstText(result)).toContain('notes/b.md');
	});

	it('passes keyId and source/target through to the router', async () => {
		const router = vi.fn(async (req: CoreRequest) => {
			const r = req as CoreRenameRequest;
			expect(r.apiKeyId).toBe('kado_mover-key');
			expect(r.source).toBe('notes/a.md');
			expect(r.target).toBe('notes/b.md');
			return makeRenameResult();
		});
		const handler = getRenameHandler(makeDeps({router, getFileMtime: vi.fn(() => 2000)}));

		await handler(
			{operation: 'note', source: 'notes/a.md', target: 'notes/b.md', expectedModified: 2000},
			makeExtra('kado_mover-key'),
		);
		expect(router).toHaveBeenCalledOnce();
	});

	it('routes a folder rename without requiring expectedModified', async () => {
		const router = vi.fn(async (req: CoreRequest) => {
			expect(req).toMatchObject({kind: 'rename', operation: 'folder', source: 'Projects/alt', target: 'Projects/neu'});
			return {source: 'Projects/alt', target: 'Projects/neu', modified: 0};
		});
		// getFileMtime returns a real value → proves folder rename SKIPS optimistic
		// concurrency (expectedModified defaults to 0, which would otherwise CONFLICT).
		const handler = getRenameHandler(makeDeps({router, getFileMtime: vi.fn(() => 9999)}));

		const result = await handler(
			{operation: 'folder', source: 'Projects/alt', target: 'Projects/neu'},
			makeExtra(),
		);

		expect(result.isError).toBeFalsy();
		expect(router).toHaveBeenCalledOnce();
		expect(firstText(result)).toContain('Projects/neu');
	});

	it('denies a folder rename when the gate chain rejects (via folder-policy synthetic note update)', async () => {
		const router = vi.fn(async () => ({source: 'Projects/alt', target: 'Projects/neu', modified: 0}));
		const deps = makeDeps({router, gates: [makeDenyGate(makeCoreError({code: 'FORBIDDEN'}))]});
		const handler = getRenameHandler(deps);

		const result = await handler(
			{operation: 'folder', source: 'Projects/alt', target: 'Projects/neu'},
			makeExtra(),
		);

		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('FORBIDDEN');
		expect(router).not.toHaveBeenCalled();
	});

	// --- folder rename RBAC permission-neutral invariant (Phase 4) ---

	function allPerms() {
		return {
			note: {create: true, read: true, update: true, delete: true},
			frontmatter: {create: true, read: true, update: true, delete: true},
			file: {create: true, read: true, update: true, delete: true},
			dataviewInlineField: {create: true, read: true, update: true, delete: true},
		};
	}

	function appWithFolderTree(source: string): App {
		const root = new TFolder();
		root.path = source;
		const child = new TFile();
		child.path = `${source}/note.md`;
		root.children = [child];
		return {
			vault: {getAbstractFileByPath: vi.fn((p: string) => (p === source ? root : null))},
			workspace: {getLeavesOfType: vi.fn(() => [])},
		} as unknown as App;
	}

	it('blocks a folder rename that would cross a permission boundary (block-not-migrate)', async () => {
		// Whitelist only the SOURCE subtree → the target subtree matches nothing.
		const config = makeConfigManager({
			security: {listMode: 'whitelist', paths: [{path: 'Projects/alt/**', permissions: allPerms()}]},
			apiKeys: [{id: 'kado_test-key', listMode: 'blacklist', paths: []}],
		} as never);
		const router = vi.fn(async () => ({source: 'Projects/alt', target: 'Projects/neu', modified: 0}));
		const before = JSON.stringify(config.getConfig());
		const handler = getRenameHandler(makeDeps({router, configManager: config, app: appWithFolderTree('Projects/alt')}));

		const result = await handler({operation: 'folder', source: 'Projects/alt', target: 'Projects/neu'}, makeExtra());

		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('VALIDATION_ERROR');
		expect(router).not.toHaveBeenCalled();
		// The permission config must be untouched (never migrated).
		expect(JSON.stringify(config.getConfig())).toBe(before);
	});

	it('allows a folder rename that is permission-neutral (whole tree under one rule)', async () => {
		const config = makeConfigManager({
			security: {listMode: 'blacklist', paths: []}, // neutral everywhere
			apiKeys: [{id: 'kado_test-key', listMode: 'blacklist', paths: []}],
		} as never);
		const router = vi.fn(async () => ({source: 'Projects/alt', target: 'Projects/neu', modified: 0}));
		const handler = getRenameHandler(makeDeps({router, configManager: config, app: appWithFolderTree('Projects/alt')}));

		const result = await handler({operation: 'folder', source: 'Projects/alt', target: 'Projects/neu'}, makeExtra());

		expect(result.isError).toBeFalsy();
		expect(router).toHaveBeenCalledOnce();
	});

	it('returns VALIDATION_ERROR for a no-op rename (source === target)', async () => {
		const handler = getRenameHandler(makeDeps());
		const result = await handler(
			{operation: 'note', source: 'notes/a.md', target: 'notes/a.md', expectedModified: 1},
			makeExtra(),
		);
		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('VALIDATION_ERROR');
	});

	it('returns isError when permission is denied', async () => {
		const deps = makeDeps({gates: [makeDenyGate(makeCoreError({code: 'FORBIDDEN'}))], getFileMtime: vi.fn(() => 2000)});
		const handler = getRenameHandler(deps);

		const result = await handler(
			{operation: 'note', source: 'notes/a.md', target: 'notes/b.md', expectedModified: 2000},
			makeExtra(),
		);
		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('FORBIDDEN');
	});

	it('returns CONFLICT when the source mtime no longer matches expectedModified', async () => {
		const router = vi.fn(async () => makeRenameResult());
		const handler = getRenameHandler(makeDeps({router, getFileMtime: vi.fn(() => 9999)}));

		const result = await handler(
			{operation: 'note', source: 'notes/a.md', target: 'notes/b.md', expectedModified: 2000},
			makeExtra(),
		);
		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('CONFLICT');
		expect(router).not.toHaveBeenCalled();
	});

	it('propagates NOT_FOUND thrown by the adapter (missing source)', async () => {
		const router = vi.fn(async () => { throw {code: 'NOT_FOUND', message: 'File not found'}; });
		const handler = getRenameHandler(makeDeps({router, getFileMtime: vi.fn(() => 2000)}));

		const result = await handler(
			{operation: 'note', source: 'notes/missing.md', target: 'notes/b.md', expectedModified: 2000},
			makeExtra(),
		);
		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('NOT_FOUND');
	});

	it('returns TIMEOUT when the rename does not complete within renameTimeoutMs', async () => {
		// Router never settles — simulates renameFile blocking on Obsidian's confirm dialog.
		const router = vi.fn(() => new Promise<never>(() => { /* never resolves */ }));
		const deps = makeDeps({
			configManager: makeConfigManager({renameTimeoutMs: 20}),
			getFileMtime: vi.fn(() => 2000),
			router: router as unknown as ToolDependencies['router'],
		});
		const handler = getRenameHandler(deps);

		const result = await handler(
			{operation: 'note', source: 'notes/a.md', target: 'notes/b.md', expectedModified: 2000},
			makeExtra(),
		);
		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('TIMEOUT');
	});

	it('on timeout, returns success with linkUpdatePending when the file actually moved', async () => {
		// Obsidian moves the file immediately and only blocks on the link-update dialog,
		// so by timeout the source is gone and the target exists. Existence is probed via
		// the vault (getAbstractFileByPath), not getFileMtime.
		const router = vi.fn(() => new Promise<never>(() => { /* never resolves */ }));
		const app = {
			vault: {getAbstractFileByPath: vi.fn((p: string) => (p === 'notes/b.md' ? {path: 'notes/b.md'} : null))},
			workspace: {getLeavesOfType: vi.fn(() => [])},
		} as unknown as App;
		const deps = makeDeps({
			configManager: makeConfigManager({renameTimeoutMs: 20}),
			getFileMtime: vi.fn((p: string) => (p === 'notes/b.md' ? 3000 : undefined)),
			router: router as unknown as ToolDependencies['router'],
			app,
		});
		const handler = getRenameHandler(deps);

		const result = await handler(
			{operation: 'note', source: 'notes/a.md', target: 'notes/b.md', expectedModified: 2000},
			makeExtra(),
		);
		expect(result.isError).toBeFalsy();
		const body = JSON.parse(firstText(result)) as {target: string; modified: number; linkUpdatePending?: boolean; note?: string};
		expect(body.linkUpdatePending).toBe(true);
		expect(body.target).toBe('notes/b.md');
		expect(body.modified).toBe(3000);
		expect(body.note).toContain('Do NOT retry');
	});

	it('on timeout, a FOLDER rename that already moved returns linkUpdatePending (not TIMEOUT) despite having no mtime', async () => {
		// Regression for the folder timeout gap: getFileMtime is file-only → undefined for
		// a folder, so the "did it move?" check must use getAbstractFileByPath, else a
		// succeeded folder rename is misreported as TIMEOUT.
		const router = vi.fn(() => new Promise<never>(() => { /* never resolves */ }));
		const app = {
			vault: {getAbstractFileByPath: vi.fn((p: string) => (p === 'Projects/neu' ? {path: 'Projects/neu'} : null))},
			workspace: {getLeavesOfType: vi.fn(() => [])},
		} as unknown as App;
		const deps = makeDeps({
			configManager: makeConfigManager({renameTimeoutMs: 20}),
			getFileMtime: vi.fn(() => undefined), // folders have no mtime
			router: router as unknown as ToolDependencies['router'],
			app,
		});
		const handler = getRenameHandler(deps);

		const result = await handler(
			{operation: 'folder', source: 'Projects/alt', target: 'Projects/neu'},
			makeExtra(),
		);
		expect(result.isError).toBeFalsy();
		const body = JSON.parse(firstText(result)) as {target: string; modified: number; linkUpdatePending?: boolean};
		expect(body.linkUpdatePending).toBe(true);
		expect(body.target).toBe('Projects/neu');
		expect(body.modified).toBe(0); // folder → sentinel 0
	});
});

// ---------------------------------------------------------------------------
// kado-rename permission policy (real gate chain)
//   rename (same folder) → note/file UPDATE
//   move (cross folder)   → DELETE on source + CREATE on target
// ---------------------------------------------------------------------------

describe('kado-rename permission policy', () => {
	function crud(o: Partial<CrudFlags>): CrudFlags {
		return {create: false, read: false, update: false, delete: false, ...o};
	}
	function allCrud(): CrudFlags {
		return {create: true, read: true, update: true, delete: true};
	}
	function perms(note: CrudFlags): DataTypePermissions {
		return {note, frontmatter: crud({}), file: crud({}), dataviewInlineField: crud({})};
	}
	function allPerms(): DataTypePermissions {
		return {note: allCrud(), frontmatter: allCrud(), file: allCrud(), dataviewInlineField: allCrud()};
	}

	/** Global whitelists both folders fully; the key carries the path-scoped perms under test. */
	function makePolicyDeps(keyPaths: PathPermission[], router?: ToolDependencies['router']): ToolDependencies {
		const security = makeSecurityConfig({
			paths: [
				{path: 'projects/**', permissions: allPerms()},
				{path: 'archive/**', permissions: allPerms()},
			],
		});
		const key = makeApiKey('kado_test-key', {paths: keyPaths});
		return makeDeps({
			configManager: makeConfigManager({security, apiKeys: [key]}),
			gates: createDefaultGateChain(),
			getFileMtime: vi.fn(() => 2000),
			router: router ?? vi.fn(async () => ({source: 'x', target: 'y', modified: 2000})),
		});
	}

	function getRenameHandler(deps: ToolDependencies) {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], deps);
		return server.tools.find((t) => t.name === 'kado-rename')!.handler;
	}

	it('allows an in-folder rename with only note.update', async () => {
		const deps = makePolicyDeps([{path: 'projects/**', permissions: perms(crud({update: true}))}]);
		const handler = getRenameHandler(deps);

		const result = await handler(
			{operation: 'note', source: 'projects/a.md', target: 'projects/b.md', expectedModified: 2000},
			makeExtra(),
		);
		expect(result.isError).toBeFalsy();
	});

	it('denies an in-folder rename when note.update is missing', async () => {
		const deps = makePolicyDeps([{path: 'projects/**', permissions: perms(crud({read: true}))}]);
		const handler = getRenameHandler(deps);

		const result = await handler(
			{operation: 'note', source: 'projects/a.md', target: 'projects/b.md', expectedModified: 2000},
			makeExtra(),
		);
		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('FORBIDDEN');
	});

	it('allows a cross-folder move with delete on source AND create on target', async () => {
		const deps = makePolicyDeps([
			{path: 'projects/**', permissions: perms(crud({delete: true}))},
			{path: 'archive/**', permissions: perms(crud({create: true}))},
		]);
		const handler = getRenameHandler(deps);

		const result = await handler(
			{operation: 'note', source: 'projects/a.md', target: 'archive/a.md', expectedModified: 2000},
			makeExtra(),
		);
		expect(result.isError).toBeFalsy();
	});

	it('denies a move when create on the target folder is missing', async () => {
		const deps = makePolicyDeps([
			{path: 'projects/**', permissions: perms(crud({delete: true}))},
			{path: 'archive/**', permissions: perms(crud({read: true}))},
		]);
		const handler = getRenameHandler(deps);

		const result = await handler(
			{operation: 'note', source: 'projects/a.md', target: 'archive/a.md', expectedModified: 2000},
			makeExtra(),
		);
		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('FORBIDDEN');
	});

	it('denies a move when delete on the source folder is missing (update alone is not enough)', async () => {
		const deps = makePolicyDeps([
			{path: 'projects/**', permissions: perms(crud({update: true}))},
			{path: 'archive/**', permissions: perms(crud({create: true}))},
		]);
		const handler = getRenameHandler(deps);

		const result = await handler(
			{operation: 'note', source: 'projects/a.md', target: 'archive/a.md', expectedModified: 2000},
			makeExtra(),
		);
		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('FORBIDDEN');
	});

	// Root-level files: parentDir('a.md') === '' — exercise the rename-vs-move
	// inference at the vault root.
	function makeRootDeps(keyNote: CrudFlags, router?: ToolDependencies['router']): ToolDependencies {
		const security = makeSecurityConfig({paths: [{path: '**', permissions: allPerms()}]});
		const key = makeApiKey('kado_test-key', {paths: [{path: '**', permissions: perms(keyNote)}]});
		return makeDeps({
			configManager: makeConfigManager({security, apiKeys: [key]}),
			gates: createDefaultGateChain(),
			getFileMtime: vi.fn(() => 2000),
			router: router ?? vi.fn(async () => ({source: 'x', target: 'y', modified: 2000})),
		});
	}

	it('allows a root→root rename with note.update', async () => {
		const handler = getRenameHandler(makeRootDeps(crud({update: true})));
		const result = await handler(
			{operation: 'note', source: 'a.md', target: 'b.md', expectedModified: 2000},
			makeExtra(),
		);
		expect(result.isError).toBeFalsy();
	});

	it('allows a root→subfolder move with delete+create', async () => {
		const handler = getRenameHandler(makeRootDeps(crud({delete: true, create: true})));
		const result = await handler(
			{operation: 'note', source: 'a.md', target: 'sub/a.md', expectedModified: 2000},
			makeExtra(),
		);
		expect(result.isError).toBeFalsy();
	});

	it('denies a root→subfolder move when only update is granted', async () => {
		const handler = getRenameHandler(makeRootDeps(crud({update: true})));
		const result = await handler(
			{operation: 'note', source: 'a.md', target: 'sub/a.md', expectedModified: 2000},
			makeExtra(),
		);
		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('FORBIDDEN');
	});
});

// ---------------------------------------------------------------------------
// Response hints (end-to-end through the real handlers)
// ---------------------------------------------------------------------------

describe('response hints (_hints)', () => {
	function getHandler(name: string, deps: ToolDependencies) {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], deps);
		return server.tools.find((t) => t.name === name)!.handler;
	}

	function parseHints(result: {content: {type: string; text?: string}[]}): Array<{do?: string; with?: Record<string, unknown>; why: string}> | undefined {
		return (JSON.parse(firstText(result)) as {_hints?: Array<{do?: string; with?: Record<string, unknown>; why: string}>})._hints;
	}

	it('write CONFLICT carries a re-read hint', async () => {
		const router = vi.fn(async () => ({code: 'CONFLICT', reason: 'modified-mismatch', message: 'changed'} as CoreError));
		const handler = getHandler('kado-write', makeDeps({router}));

		const result = await handler({operation: 'note', path: 'notes/a.md', content: 'x'}, makeExtra());

		expect(result.isError).toBe(true);
		const hints = parseHints(result);
		expect(hints?.[0]?.do).toBe('kado-read');
		expect(hints?.[0]?.with).toMatchObject({operation: 'note', path: 'notes/a.md'});
	});

	it('paginated search carries a next-page hint', async () => {
		const router = vi.fn(async () => makeSearchResult({cursor: 'NTA=', total: 100}));
		const handler = getHandler('kado-search', makeDeps({router}));

		const result = await handler({operation: 'byContent', query: 'alpha'}, makeExtra());

		const hints = parseHints(result);
		expect(hints?.some((h) => h.do === 'kado-search' && h.with?.cursor === 'NTA=')).toBe(true);
	});

	it('a complete read carries no hints', async () => {
		const router = vi.fn(async () => makeFileResult({path: 'notes/a.md', content: 'full'}));
		const handler = getHandler('kado-read', makeDeps({router}));

		const result = await handler({operation: 'note', path: 'notes/a.md'}, makeExtra());

		expect(parseHints(result)).toBeUndefined();
	});
});

// ---------------------------------------------------------------------------
// kado-graph handler
// ---------------------------------------------------------------------------

describe('kado-graph handler', () => {
	function getGraphHandler(deps: ToolDependencies) {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], deps);
		return server.tools.find((t) => t.name === 'kado-graph')!.handler;
	}

	function scopedConfig(): Partial<KadoConfig> {
		const paths = [{path: 'allowed/**', permissions: makeReadPermissions()}];
		return {
			security: makeSecurityConfig({listMode: 'whitelist', paths}),
			apiKeys: [makeApiKey('kado_test-key', {paths})],
		};
	}

	function parseGraph(result: {content: {type: string; text?: string}[]}) {
		return JSON.parse(firstText(result)) as {source: string; operation: string; nodes: Array<{path: string; relation: string}>};
	}

	it('returns mapped graph nodes for an allowed source', async () => {
		const router = vi.fn(async () => ({source: 'allowed/a.md', operation: 'backlinks' as const, nodes: [{path: 'allowed/b.md', relation: 'backlink' as const}]}));
		const handler = getGraphHandler(makeDeps({router, configManager: makeConfigManager(scopedConfig())}));

		const result = await handler({operation: 'backlinks', path: 'allowed/a.md'}, makeExtra());

		expect(result.isError).toBeFalsy();
		expect(parseGraph(result).nodes.map((n) => n.path)).toEqual(['allowed/b.md']);
	});

	it('omits resolved nodes outside the key scope (disclosure guard)', async () => {
		const router = vi.fn(async () => ({
			source: 'allowed/a.md',
			operation: 'backlinks' as const,
			nodes: [
				{path: 'allowed/b.md', relation: 'backlink' as const},
				{path: 'secret/x.md', relation: 'backlink' as const},
			],
		}));
		const handler = getGraphHandler(makeDeps({router, configManager: makeConfigManager(scopedConfig())}));

		const result = await handler({operation: 'backlinks', path: 'allowed/a.md'}, makeExtra());

		const paths = parseGraph(result).nodes.map((n) => n.path);
		expect(paths).toContain('allowed/b.md');
		expect(paths).not.toContain('secret/x.md');
	});

	it('does not path-filter dangling targets (source-note content)', async () => {
		const router = vi.fn(async () => ({source: 'allowed/a.md', operation: 'dangling' as const, nodes: [{path: 'Some Missing Note', relation: 'dangling' as const, count: 1}]}));
		const handler = getGraphHandler(makeDeps({router, configManager: makeConfigManager(scopedConfig())}));

		const result = await handler({operation: 'dangling', path: 'allowed/a.md'}, makeExtra());

		expect(parseGraph(result).nodes.map((n) => n.path)).toEqual(['Some Missing Note']);
	});

	it('returns FORBIDDEN when the source path is denied', async () => {
		const deps = makeDeps({gates: [makeDenyGate(makeCoreError({code: 'FORBIDDEN'}))]});
		const handler = getGraphHandler(deps);

		const result = await handler({operation: 'backlinks', path: 'notes/a.md'}, makeExtra());

		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('FORBIDDEN');
	});

	it('returns VALIDATION_ERROR for a non-.md source path', async () => {
		const handler = getGraphHandler(makeDeps());

		const result = await handler({operation: 'backlinks', path: 'notes/a.png'}, makeExtra());

		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('VALIDATION_ERROR');
	});
});

// ---------------------------------------------------------------------------
// kado-graph-audit handler
// ---------------------------------------------------------------------------

describe('kado-graph-audit handler', () => {
	function getAuditHandler(deps: ToolDependencies) {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], deps);
		return server.tools.find((t) => t.name === 'kado-graph-audit')!.handler;
	}

	function scopedConfig(): Partial<KadoConfig> {
		const paths = [{path: 'allowed/**', permissions: makeReadPermissions()}];
		return {
			security: makeSecurityConfig({listMode: 'whitelist', paths}),
			apiKeys: [makeApiKey('kado_test-key', {paths})],
		};
	}

	function parseAudit(result: {content: {type: string; text?: string}[]}) {
		return JSON.parse(firstText(result)) as {
			operation: string;
			orphans: Array<{path: string}>;
			deadLinks: Array<{source: string; target: string; count: number}>;
			total: {orphans: number; deadLinks: number};
			cursor: string | null;
			truncated: boolean;
		};
	}

	function auditDeps(router: ToolDependencies['router']) {
		return makeDeps({router, configManager: makeConfigManager(scopedConfig())});
	}

	it('registers a tool named kado-graph-audit', () => {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], makeDeps());
		expect(server.tools.map((t) => t.name)).toContain('kado-graph-audit');
	});

	it('returns orphans + deadLinks with post-ACL totals', async () => {
		const router = vi.fn(async () => ({
			orphans: [{path: 'allowed/o.md'}, {path: 'secret/x.md'}],
			deadLinks: [
				{source: 'allowed/a.md', target: 'Missing', count: 2},
				{source: 'secret/y.md', target: 'Ghost', count: 1},
			],
		}));
		const handler = getAuditHandler(auditDeps(router));

		const result = await handler({}, makeExtra());
		const body = parseAudit(result);

		expect(result.isError).toBeFalsy();
		expect(body.operation).toBe('audit-graph');
		// secret/* dropped: orphan by its own path, dead link by its source path.
		expect(body.orphans).toEqual([{path: 'allowed/o.md'}]);
		expect(body.deadLinks).toEqual([{source: 'allowed/a.md', target: 'Missing', count: 2}]);
		expect(body.total).toEqual({orphans: 1, deadLinks: 1});
		expect(body.cursor).toBeNull();
		expect(body.truncated).toBe(false);
	});

	it('paginates the combined stream (orphans first) with limit + cursor', async () => {
		const router = vi.fn(async () => ({
			orphans: [{path: 'allowed/a.md'}, {path: 'allowed/b.md'}],
			deadLinks: [{source: 'allowed/c.md', target: 'X', count: 1}],
		}));
		const handler = getAuditHandler(auditDeps(router));

		const page1 = parseAudit(await handler({limit: 2}, makeExtra()));
		expect(page1.orphans).toEqual([{path: 'allowed/a.md'}, {path: 'allowed/b.md'}]);
		expect(page1.deadLinks).toEqual([]);
		expect(page1.total).toEqual({orphans: 2, deadLinks: 1});
		expect(page1.truncated).toBe(true);
		expect(page1.cursor).not.toBeNull();

		const page2 = parseAudit(await handler({limit: 2, cursor: page1.cursor!}, makeExtra()));
		expect(page2.orphans).toEqual([]);
		expect(page2.deadLinks).toEqual([{source: 'allowed/c.md', target: 'X', count: 1}]);
		expect(page2.cursor).toBeNull();
		expect(page2.truncated).toBe(false);
	});

	it('passes include through to the router request', async () => {
		const router = vi.fn(async () => ({orphans: [], deadLinks: []}));
		const handler = getAuditHandler(auditDeps(router));

		await handler({include: ['deadLinks']}, makeExtra());

		expect(router).toHaveBeenCalledWith(expect.objectContaining({kind: 'graph-audit', include: ['deadLinks']}));
	});

	it('returns isError when auth is absent', async () => {
		const handler = getAuditHandler(auditDeps(vi.fn(async () => ({orphans: [], deadLinks: []}))));
		const extraWithoutAuth = {...makeExtra(), authInfo: undefined};

		const result = await handler({}, extraWithoutAuth);

		expect(result.isError).toBe(true);
	});

	it('denies an unknown key (authenticate gate)', async () => {
		// Default config has no kado_test-key, so the authenticate gate rejects.
		const handler = getAuditHandler(makeDeps({router: vi.fn(async () => ({orphans: [], deadLinks: []}))}));

		const result = await handler({}, makeExtra());

		expect(result.isError).toBe(true);
	});

	it('returns VALIDATION_ERROR for an unknown include axis', async () => {
		const handler = getAuditHandler(auditDeps(vi.fn(async () => ({orphans: [], deadLinks: []}))));

		const result = await handler({include: ['unparented']}, makeExtra());

		expect(result.isError).toBe(true);
		expect(firstText(result)).toContain('VALIDATION_ERROR');
	});
});

// ---------------------------------------------------------------------------
// kado-read operation=tags return scope (real gate chain)
//   note.read        → 'all' (frontmatter + inline)
//   frontmatter.read → 'frontmatter-only' (the scope must reach the router)
// ---------------------------------------------------------------------------

describe('kado-read tags return scope', () => {
	function crud(o: Partial<CrudFlags>): CrudFlags {
		return {create: false, read: false, update: false, delete: false, ...o};
	}

	function makeTagsDeps(note: CrudFlags, frontmatter: CrudFlags, router: ToolDependencies['router']): ToolDependencies {
		const all = {create: true, read: true, update: true, delete: true};
		const security = makeSecurityConfig({
			paths: [{path: 'notes/**', permissions: {note: all, frontmatter: all, file: all, dataviewInlineField: all}}],
		});
		const key = makeApiKey('kado_test-key', {
			paths: [{path: 'notes/**', permissions: {note, frontmatter, file: crud({}), dataviewInlineField: crud({})}}],
		});
		return makeDeps({configManager: makeConfigManager({security, apiKeys: [key]}), gates: createDefaultGateChain(), router});
	}

	function getReadHandler(deps: ToolDependencies) {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], deps);
		return server.tools.find((t) => t.name === 'kado-read')!.handler;
	}

	it('routes a frontmatter-only scope when the key has frontmatter.read but not note.read', async () => {
		const router = vi.fn(async () => makeFileResult({path: 'notes/a.md'}));
		const handler = getReadHandler(makeTagsDeps(crud({}), crud({read: true}), router));

		await handler({operation: 'tags', path: 'notes/a.md'}, makeExtra());

		expect(router).toHaveBeenCalledWith(expect.objectContaining({tagsReturnScope: 'frontmatter-only'}));
	});

	it('routes the full scope when the key has note.read', async () => {
		const router = vi.fn(async () => makeFileResult({path: 'notes/a.md'}));
		const handler = getReadHandler(makeTagsDeps(crud({read: true}), crud({}), router));

		await handler({operation: 'tags', path: 'notes/a.md'}, makeExtra());

		expect(router).toHaveBeenCalledWith(expect.objectContaining({tagsReturnScope: 'all'}));
	});
});

// ---------------------------------------------------------------------------
// Result disclosure follows READ permission, not glob membership
//   key: `**` (read) + `Private/**` (read disabled) — the narrower entry wins,
//   so nothing under Private/ may surface through search, graph or audit.
// ---------------------------------------------------------------------------

describe('result disclosure requires read permission', () => {
	function deniedSubtreeConfig(): Partial<KadoConfig> {
		return {
			security: makeSecurityConfig({paths: [{path: '**', permissions: makeReadPermissions()}]}),
			apiKeys: [makeApiKey('kado_test-key', {
				paths: [
					{path: '**', permissions: makeReadPermissions()},
					{path: 'Private/**', permissions: makeNoPermissions()},
				],
			})],
		};
	}

	function getHandler(name: string, deps: ToolDependencies) {
		const server = makeMockServer();
		registerTools(server as unknown as Parameters<typeof registerTools>[0], deps);
		return server.tools.find((t) => t.name === name)!.handler;
	}

	function realDeps(router: ToolDependencies['router'], config: Partial<KadoConfig> = deniedSubtreeConfig()): ToolDependencies {
		return makeDeps({router, configManager: makeConfigManager(config), gates: createDefaultGateChain()});
	}

	it('kado-search hands the adapter a readablePath predicate that rejects denied paths', async () => {
		const router = vi.fn(async () => ({items: [], total: 0}));
		const handler = getHandler('kado-search', realDeps(router));

		await handler({operation: 'byContent', query: 'secret'}, makeExtra());

		const routed = (router.mock.calls as unknown as [CoreSearchRequest][])[0]![0];
		expect(routed.readablePath).toBeTypeOf('function');
		expect(routed.readablePath!('Private/test.md')).toBe(false);
		expect(routed.readablePath!('Public/a.md')).toBe(true);
	});

	it('kado-graph drops denied resolved nodes and strips denied paths from via', async () => {
		const router = vi.fn(async () => ({
			source: 'Public/a.md',
			operation: 'related' as const,
			nodes: [
				{path: 'Public/c.md', relation: 'related' as const, via: ['Private/p.md', 'Public/b.md']},
				{path: 'Public/d.md', relation: 'related' as const, via: ['Private/p.md']},
				{path: 'Private/q.md', relation: 'related' as const, via: ['Public/b.md']},
			],
		}));
		const handler = getHandler('kado-graph', realDeps(router));

		const result = await handler({operation: 'related', path: 'Public/a.md'}, makeExtra());
		const body = JSON.parse(firstText(result)) as {nodes: Array<{path: string; via?: string[]}>};

		expect(body.nodes).toEqual([{path: 'Public/c.md', relation: 'related', via: ['Public/b.md']}]);
		expect(firstText(result)).not.toContain('Private/');
	});

	it('kado-graph-audit omits orphans and dead links from denied notes', async () => {
		const router = vi.fn(async () => ({
			orphans: [{path: 'Public/o.md'}, {path: 'Private/o.md'}],
			deadLinks: [
				{source: 'Public/a.md', target: 'Missing', count: 1},
				{source: 'Private/a.md', target: 'Secret Target', count: 1},
			],
		}));
		const handler = getHandler('kado-graph-audit', realDeps(router));

		const result = await handler({}, makeExtra());

		expect(firstText(result)).not.toContain('Private/');
		expect(firstText(result)).not.toContain('Secret Target');
	});

	it('kado-graph-audit returns nothing to a key whose scope disables every CRUD flag', async () => {
		const router = vi.fn(async () => ({
			orphans: [{path: 'Notes/o.md'}],
			deadLinks: [{source: 'Notes/a.md', target: 'Missing', count: 1}],
		}));
		const config: Partial<KadoConfig> = {
			security: makeSecurityConfig({paths: [{path: '**', permissions: makeReadPermissions()}]}),
			apiKeys: [makeApiKey('kado_test-key', {paths: [{path: '**', permissions: makeNoPermissions()}]})],
		};
		const handler = getHandler('kado-graph-audit', realDeps(router, config));

		const body = JSON.parse(firstText(await handler({}, makeExtra()))) as {orphans: unknown[]; deadLinks: unknown[]};

		expect(body.orphans).toEqual([]);
		expect(body.deadLinks).toEqual([]);
	});
});
