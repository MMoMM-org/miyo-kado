/**
 * Behavioral tests for audit logging integration in tool handlers.
 *
 * Tests cover: allowed tool calls produce audit entries with correct fields,
 * denied tool calls produce denied audit entries with gate name, disabled
 * audit is a no-op, durationMs is recorded, multiple calls produce multiple
 * entries.
 */

import {describe, it, expect, vi} from 'vitest';
import {TFile} from 'obsidian';
import {registerTools} from '../../src/mcp/tools';
import type {ToolDependencies} from '../../src/mcp/tools';
import {AuditLogger} from '../../src/core/audit-logger';
import type {AuditEntry} from '../../src/core/audit-logger';
import type {
	CoreFileResult,
	CoreWriteResult,
	CoreSearchResult,
	CoreError,
	PermissionGate,
	KadoConfig,
} from '../../src/types/canonical';
import {createDefaultConfig} from '../../src/types/canonical';
import type {ConfigManager} from '../../src/core/config-manager';
import type {CallToolResult} from '@modelcontextprotocol/sdk/types.js';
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
	return {path: 'notes/a.md', created: 1000, modified: 2000, ...overrides};
}

function makeSearchResult(overrides?: Partial<CoreSearchResult>): CoreSearchResult {
	return {
		items: [{path: 'notes/a.md', name: 'a.md', created: 1000, modified: 2000, size: 11}],
		...overrides,
	};
}

function makeConfigManager(config?: Partial<KadoConfig>): ConfigManager {
	const merged = {...createDefaultConfig(), ...config};
	return {getConfig: () => merged} as unknown as ConfigManager;
}

function makeAllowGate(): PermissionGate {
	return {name: 'allow-all', evaluate: () => ({allowed: true})};
}

function makeDenyGate(error: CoreError): PermissionGate {
	return {name: 'deny-all', evaluate: () => ({allowed: false, error})};
}

function makeAuditLogger(): {logger: AuditLogger; entries: AuditEntry[]; drain: () => Promise<void>} {
	const entries: AuditEntry[] = [];
	const deps = {
		// Batched writes (H5): one call may contain multiple NDJSON lines.
		write: vi.fn(async (batched: string) => {
			for (const line of batched.split('\n')) {
				if (line.trim()) entries.push(JSON.parse(line) as AuditEntry);
			}
		}),
		getSize: vi.fn(async () => 0),
		exists: vi.fn(async () => false),
		rename: vi.fn(async () => undefined),
		remove: vi.fn(async () => undefined),
		getLogPath: vi.fn(() => 'logs/kado-audit.log'),
	};
	const logger = new AuditLogger(
		{enabled: true, logDirectory: 'logs', logFileName: 'kado-audit.log', maxSizeBytes: 10 * 1024 * 1024, maxRetainedLogs: 3},
		deps,
	);
	const drain = (): Promise<void> => logger.flush();
	return {logger, entries, drain};
}

/**
 * Variant of makeAuditLogger that also exposes the raw NDJSON lines as written
 * to disk (before parsing). Used by M11/L4 tests to assert serialization.
 */
function makeAuditLoggerWithRaw(): {
	logger: AuditLogger;
	entries: AuditEntry[];
	rawLines: string[];
	drain: () => Promise<void>;
} {
	const entries: AuditEntry[] = [];
	const rawLines: string[] = [];
	const deps = {
		write: vi.fn(async (batched: string) => {
			for (const line of batched.split('\n')) {
				if (line.trim()) {
					rawLines.push(line.trim());
					entries.push(JSON.parse(line) as AuditEntry);
				}
			}
		}),
		getSize: vi.fn(async () => 0),
		exists: vi.fn(async () => false),
		rename: vi.fn(async () => undefined),
		remove: vi.fn(async () => undefined),
		getLogPath: vi.fn(() => 'logs/kado-audit.log'),
	};
	const logger = new AuditLogger(
		{enabled: true, logDirectory: 'logs', logFileName: 'kado-audit.log', maxSizeBytes: 10 * 1024 * 1024, maxRetainedLogs: 3},
		deps,
	);
	const drain = (): Promise<void> => logger.flush();
	return {logger, entries, rawLines, drain};
}

/**
 * Creates a mock Obsidian App whose workspace returns the given leaves from
 * getLeavesOfType('markdown'). Used to exercise the enumerateOpenNotes path
 * with non-empty open note data in audit tests.
 */
function makeNotesApp(markdownLeaves: Array<{path: string; basename: string; active?: boolean}>): App {
	// Build leaf objects matching the WorkspaceLeaf shape expected by enumerateOpenNotes
	const leaves = markdownLeaves.map((n) => {
		const file = new TFile();
		file.path = n.path;
		file.basename = n.basename;
		return {
			view: {
				file,
				getViewType: () => 'markdown',
			},
		};
	});
	// activeLeaf: point to the first note that has active: true, if any
	const activeIndex = markdownLeaves.findIndex((n) => n.active);
	const activeLeaf = activeIndex >= 0 ? leaves[activeIndex] : null;

	return {
		workspace: {
			activeLeaf,
			getLeavesOfType: vi.fn((type: string) => (type === 'markdown' ? leaves : [])),
		},
	} as unknown as App;
}

function makeDeps(overrides?: Partial<ToolDependencies>): ToolDependencies {
	return {
		configManager: makeConfigManager(),
		gates: [makeAllowGate()],
		router: vi.fn(async () => makeFileResult()),
		getFileMtime: vi.fn(() => undefined),
		app: {workspace: {activeLeaf: null, getLeavesOfType: () => []}} as unknown as import('obsidian').App,
		...overrides,
	};
}

function getHandler(toolName: string, deps: ToolDependencies) {
	const server = makeMockServer();
	registerTools(server as unknown as Parameters<typeof registerTools>[0], deps);
	return server.tools.find((t) => t.name === toolName)!.handler;
}

function firstEntry(entries: AuditEntry[]): AuditEntry {
	const entry = entries[0];
	if (!entry) throw new Error('expected at least one audit entry');
	return entry;
}

// ---------------------------------------------------------------------------
// Allowed tool call — audit entry logged
// ---------------------------------------------------------------------------

describe('audit integration — allowed kado-read call', () => {
	it('logs an audit entry with decision "allowed", correct apiKeyId, operation, and path', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const router = vi.fn(async () => makeFileResult({path: 'notes/test.md'}));
		const handler = getHandler('kado-read', makeDeps({router, auditLogger: logger}));

		await handler({operation: 'note', path: 'notes/test.md'}, makeExtra('kado_test-key'));
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.decision).toBe('allowed');
		expect(entries[0]!.apiKeyId).toBe('kado_test-ke...');
		expect(entries[0]!.operation).toBe('note');
		expect(entries[0]!.path).toBe('notes/test.md');
	});

	it('records durationMs greater than zero on allowed read', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const handler = getHandler('kado-read', makeDeps({auditLogger: logger}));

		await handler({operation: 'note', path: 'notes/a.md'}, makeExtra());
		await drain();

		expect(entries[0]!.durationMs).toBeGreaterThan(0);
	});
});

describe('audit integration — allowed kado-write call', () => {
	it('logs an audit entry with decision "allowed" and correct path', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const router = vi.fn(async () => makeWriteResult({path: 'notes/w.md'}));
		const handler = getHandler('kado-write', makeDeps({router, auditLogger: logger}));

		await handler(
			{operation: 'note', path: 'notes/w.md', content: 'text'},
			makeExtra('kado_writer'),
		);
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.decision).toBe('allowed');
		expect(entries[0]!.apiKeyId).toBe('kado_writer...');
		expect(entries[0]!.path).toBe('notes/w.md');
	});

	it('records durationMs greater than zero on allowed write', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const router = vi.fn(async () => makeWriteResult());
		const handler = getHandler('kado-write', makeDeps({router, auditLogger: logger}));

		await handler({operation: 'note', path: 'notes/a.md', content: 'text'}, makeExtra());
		await drain();

		expect(entries[0]!.durationMs).toBeGreaterThan(0);
	});

	it('marks bodyTouched=false on allowed frontmatter write', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const router = vi.fn(async () => makeWriteResult({path: 'notes/w.md'}));
		const handler = getHandler('kado-write', makeDeps({router, auditLogger: logger}));

		await handler(
			{operation: 'frontmatter', path: 'notes/w.md', content: {state: 'done'}},
			makeExtra('kado_writer'),
		);
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.bodyTouched).toBe(false);
	});

	it('omits bodyTouched on note writes (body is touched — no marker)', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const router = vi.fn(async () => makeWriteResult({path: 'notes/n.md'}));
		const handler = getHandler('kado-write', makeDeps({router, auditLogger: logger}));

		await handler(
			{operation: 'note', path: 'notes/n.md', content: 'body'},
			makeExtra('kado_writer'),
		);
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.bodyTouched).toBeUndefined();
	});

	it('sets bodyTouched:true and mode on partial note write (append)', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const router = vi.fn(async () => makeWriteResult({path: 'notes/p.md'}));
		const handler = getHandler('kado-write', makeDeps({router, auditLogger: logger}));

		// args are flat MCP tool args — mapWriteRequest reads 'mode' directly
		await handler(
			{operation: 'note', path: 'notes/p.md', content: 'appended text', mode: 'append'},
			makeExtra('kado_writer'),
		);
		await drain();

		expect(entries).toHaveLength(1);
		expect(firstEntry(entries).bodyTouched).toBe(true);
		expect(firstEntry(entries).mode).toBe('append');
	});

	it('sets bodyTouched:true and mode on partial note write (replaceSection)', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const router = vi.fn(async () => makeWriteResult({path: 'notes/p.md'}));
		// replaceSection requires expectedModified to match the file's current mtime
		const handler = getHandler('kado-write', makeDeps({router, auditLogger: logger, getFileMtime: () => 1000}));

		// ADR-5: replaceSection requires expectedModified + a headingPath
		await handler(
			{
				operation: 'note',
				path: 'notes/p.md',
				content: 'new section',
				mode: 'replaceSection',
				headingPath: ['## Heading'],
				expectedModified: 1000,
			},
			makeExtra('kado_writer'),
		);
		await drain();

		expect(entries).toHaveLength(1);
		expect(firstEntry(entries).bodyTouched).toBe(true);
		expect(firstEntry(entries).mode).toBe('replaceSection');
	});

	it('omits mode on full note write (no notePartial)', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const router = vi.fn(async () => makeWriteResult({path: 'notes/n.md'}));
		const handler = getHandler('kado-write', makeDeps({router, auditLogger: logger}));

		await handler(
			{operation: 'note', path: 'notes/n.md', content: 'body'},
			makeExtra('kado_writer'),
		);
		await drain();

		expect(entries).toHaveLength(1);
		expect(firstEntry(entries).mode).toBeUndefined();
	});

	it('omits mode on frontmatter write', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const router = vi.fn(async () => makeWriteResult({path: 'notes/f.md'}));
		const handler = getHandler('kado-write', makeDeps({router, auditLogger: logger}));

		await handler(
			{operation: 'frontmatter', path: 'notes/f.md', content: {key: 'value'}},
			makeExtra('kado_writer'),
		);
		await drain();

		expect(entries).toHaveLength(1);
		expect(firstEntry(entries).mode).toBeUndefined();
	});
});

describe('audit integration — allowed kado-search call', () => {
	it('logs an audit entry with decision "allowed"', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const router = vi.fn(async () => makeSearchResult());
		const handler = getHandler('kado-search', makeDeps({router, auditLogger: logger}));

		await handler({operation: 'byTag', query: 'project'}, makeExtra('kado_searcher'));
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.decision).toBe('allowed');
		expect(entries[0]!.apiKeyId).toBe('kado_searche...');
	});

	it('logs the query field for search operations', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const router = vi.fn(async () => makeSearchResult());
		const handler = getHandler('kado-search', makeDeps({router, auditLogger: logger}));

		await handler({operation: 'byTag', query: '#MiYo-Tomo/proposed'}, makeExtra('kado_searcher'));
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.query).toBe('#MiYo-Tomo/proposed');
	});
});

// ---------------------------------------------------------------------------
// Denied tool call — audit entry logged with gate
// ---------------------------------------------------------------------------

describe('audit integration — denied kado-read call', () => {
	it('logs an audit entry with decision "denied" and the gate name', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const denyError: CoreError = {code: 'FORBIDDEN', message: 'No access', gate: 'key-scope'};
		const handler = getHandler(
			'kado-read',
			makeDeps({gates: [makeDenyGate(denyError)], auditLogger: logger}),
		);

		await handler({operation: 'note', path: 'notes/secret.md'}, makeExtra('kado_test-key'));
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.decision).toBe('denied');
		expect(entries[0]!.gate).toBe('key-scope');
		expect(entries[0]!.apiKeyId).toBe('kado_test-ke...');
	});
});

describe('audit integration — denied kado-write call', () => {
	it('logs an audit entry with decision "denied" and the gate name', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const denyError: CoreError = {code: 'FORBIDDEN', message: 'Denied', gate: 'global-scope'};
		const handler = getHandler(
			'kado-write',
			makeDeps({gates: [makeDenyGate(denyError)], auditLogger: logger}),
		);

		await handler({operation: 'note', path: 'notes/a.md', content: 'x'}, makeExtra());
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.decision).toBe('denied');
		expect(entries[0]!.gate).toBe('global-scope');
	});
});

describe('audit integration — denied kado-search call', () => {
	it('logs an audit entry with decision "denied" and the gate name', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const denyError: CoreError = {code: 'UNAUTHORIZED', message: 'Bad key', gate: 'authenticate'};
		const handler = getHandler(
			'kado-search',
			makeDeps({gates: [makeDenyGate(denyError)], auditLogger: logger}),
		);

		await handler({operation: 'byTag', query: 'x'}, makeExtra());
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.decision).toBe('denied');
		expect(entries[0]!.gate).toBe('authenticate');
	});

	it('logs the query field on denied search', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const denyError: CoreError = {code: 'UNAUTHORIZED', message: 'Bad key', gate: 'authenticate'};
		const handler = getHandler(
			'kado-search',
			makeDeps({gates: [makeDenyGate(denyError)], auditLogger: logger}),
		);

		await handler({operation: 'byTag', query: '#secret-tag'}, makeExtra());
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.query).toBe('#secret-tag');
	});
});

// ---------------------------------------------------------------------------
// Audit disabled — no entries written
// ---------------------------------------------------------------------------

describe('audit integration — disabled audit logger', () => {
	it('writes no audit entries when audit is disabled', async () => {
		const deps = {
			write: vi.fn(async () => undefined),
			getSize: vi.fn(async () => 0),
			exists: vi.fn(async () => false),
			rename: vi.fn(async () => undefined),
			remove: vi.fn(async () => undefined),
			getLogPath: vi.fn(() => 'logs/kado-audit.log'),
		};
		const logger = new AuditLogger(
			{enabled: false, logDirectory: 'logs', logFileName: 'kado-audit.log', maxSizeBytes: 10 * 1024 * 1024, maxRetainedLogs: 3},
			deps,
		);
		const handler = getHandler('kado-read', makeDeps({auditLogger: logger}));

		await handler({operation: 'note', path: 'notes/a.md'}, makeExtra());

		expect(deps.write).not.toHaveBeenCalled();
	});
});

// ---------------------------------------------------------------------------
// No auditLogger — existing tests remain unaffected
// ---------------------------------------------------------------------------

describe('audit integration — no auditLogger in deps', () => {
	it('does not throw when auditLogger is absent and call succeeds', async () => {
		const handler = getHandler('kado-read', makeDeps());

		await expect(
			handler({operation: 'note', path: 'notes/a.md'}, makeExtra()),
		).resolves.not.toThrow();
	});

	it('does not throw when auditLogger is absent and call is denied', async () => {
		const denyError: CoreError = {code: 'FORBIDDEN', message: 'Denied'};
		const handler = getHandler(
			'kado-read',
			makeDeps({gates: [makeDenyGate(denyError)]}),
		);

		await expect(
			handler({operation: 'note', path: 'notes/a.md'}, makeExtra()),
		).resolves.not.toThrow();
	});
});

// ---------------------------------------------------------------------------
// Multiple tool calls — multiple audit entries
// ---------------------------------------------------------------------------

describe('audit integration — multiple tool calls produce multiple entries', () => {
	it('produces one entry per successful call', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const handler = getHandler('kado-read', makeDeps({auditLogger: logger}));
		const extra = makeExtra();

		await handler({operation: 'note', path: 'notes/a.md'}, extra);
		await handler({operation: 'note', path: 'notes/b.md'}, extra);
		await handler({operation: 'note', path: 'notes/c.md'}, extra);
		await drain();

		expect(entries).toHaveLength(3);
	});
});

// ---------------------------------------------------------------------------
// T2.3 — kado-open-notes audit log integration
// ---------------------------------------------------------------------------

/**
 * Returns a KadoConfig that permits the given key to use the open-notes tool
 * for the specified scope flags.
 */
function makeOpenNotesConfig(opts: {
	allowActiveNote: boolean;
	allowOtherNotes: boolean;
}): KadoConfig {
	const base = createDefaultConfig();
	return {
		...base,
		security: {
			...base.security,
			allowActiveNote: opts.allowActiveNote,
			allowOtherNotes: opts.allowOtherNotes,
		},
		apiKeys: [
			{
				id: 'kado_test-key',
				ref: TEST_KEY_REF,
				label: 'Test Key',
				enabled: true,
				createdAt: 0,
				listMode: 'whitelist' as const,
				paths: [{path: '**', permissions: {note: {create: true, read: true, update: true, delete: true}, frontmatter: {create: true, read: true, update: true, delete: true}, file: {create: true, read: true, update: true, delete: true}, dataviewInlineField: {create: true, read: true, update: true, delete: true}}}],
				tags: [],
				tagAllow: [],
				tagDeny: [],
				allowActiveNote: opts.allowActiveNote,
				allowOtherNotes: opts.allowOtherNotes,
			},
		],
	};
}

describe('audit integration — kado-open-notes allowed call', () => {
	it('emits exactly one audit entry with operation=openNotes and decision=allowed on success', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const config = makeOpenNotesConfig({allowActiveNote: true, allowOtherNotes: true});
		const deps = makeDeps({
			auditLogger: logger,
			configManager: makeConfigManager(config),
		});
		const handler = getHandler('kado-open-notes', deps);

		await handler({scope: 'all'}, makeExtra('kado_test-key'));
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.decision).toBe('allowed');
		expect(entries[0]!.operation).toBe('openNotes');
	});

	it('includes scope in the audit entry query field', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const config = makeOpenNotesConfig({allowActiveNote: true, allowOtherNotes: false});
		const deps = makeDeps({
			auditLogger: logger,
			configManager: makeConfigManager(config),
		});
		const handler = getHandler('kado-open-notes', deps);

		await handler({scope: 'active'}, makeExtra('kado_test-key'));
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.query).toBe('active');
	});

	it('includes permittedCount in the audit entry', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const config = makeOpenNotesConfig({allowActiveNote: true, allowOtherNotes: true});
		const deps = makeDeps({
			auditLogger: logger,
			configManager: makeConfigManager(config),
		});
		const handler = getHandler('kado-open-notes', deps);

		// The mock app returns zero open notes — permittedCount must be 0
		await handler({scope: 'all'}, makeExtra('kado_test-key'));
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.permittedCount).toBe(0);
	});

	it('does NOT include any note paths in the audit entry', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const config = makeOpenNotesConfig({allowActiveNote: true, allowOtherNotes: true});
		const deps = makeDeps({
			auditLogger: logger,
			configManager: makeConfigManager(config),
		});
		const handler = getHandler('kado-open-notes', deps);

		await handler({scope: 'all'}, makeExtra('kado_test-key'));
		await drain();

		expect(entries).toHaveLength(1);
		// path field must be absent — privacy invariant
		expect(entries[0]!.path).toBeUndefined();
	});
});

describe('audit integration — kado-open-notes feature-gate denial', () => {
	it('emits exactly one audit entry with decision=denied when the feature gate blocks the call', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		// Both flags off → gate denies
		const config = makeOpenNotesConfig({allowActiveNote: false, allowOtherNotes: false});
		const deps = makeDeps({
			auditLogger: logger,
			configManager: makeConfigManager(config),
		});
		const handler = getHandler('kado-open-notes', deps);

		await handler({scope: 'active'}, makeExtra('kado_test-key'));
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.decision).toBe('denied');
		expect(entries[0]!.operation).toBe('openNotes');
	});

	it('includes scope and gate=feature-gate in the denial entry', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const config = makeOpenNotesConfig({allowActiveNote: false, allowOtherNotes: false});
		const deps = makeDeps({
			auditLogger: logger,
			configManager: makeConfigManager(config),
		});
		const handler = getHandler('kado-open-notes', deps);

		await handler({scope: 'other'}, makeExtra('kado_test-key'));
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.query).toBe('other');
		expect(entries[0]!.gate).toBe('feature-gate');
	});

	it('does not include permittedCount in the denial entry', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const config = makeOpenNotesConfig({allowActiveNote: false, allowOtherNotes: false});
		const deps = makeDeps({
			auditLogger: logger,
			configManager: makeConfigManager(config),
		});
		const handler = getHandler('kado-open-notes', deps);

		await handler({scope: 'all'}, makeExtra('kado_test-key'));
		await drain();

		expect(entries).toHaveLength(1);
		expect(entries[0]!.permittedCount).toBeUndefined();
	});

	it('emits exactly one entry per denied call (no duplicate logging)', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const config = makeOpenNotesConfig({allowActiveNote: false, allowOtherNotes: false});
		const deps = makeDeps({
			auditLogger: logger,
			configManager: makeConfigManager(config),
		});
		const handler = getHandler('kado-open-notes', deps);

		await handler({scope: 'active'}, makeExtra('kado_test-key'));
		await drain();

		expect(entries).toHaveLength(1);
	});
});

// ---------------------------------------------------------------------------
// M11 — permittedCount written to NDJSON (not just in-memory)
// ---------------------------------------------------------------------------

describe('audit integration — permittedCount serialized to NDJSON line', () => {
	it('serializes permittedCount into the raw NDJSON line on an allowed open-notes call with non-empty response', async () => {
		const {logger, entries, rawLines, drain} = makeAuditLoggerWithRaw();
		// Config: both global AND key allow access to notes/** (both layers required for ACL to pass)
		const base = createDefaultConfig();
		const fullPermissions = {note: {create: true, read: true, update: true, delete: true}, frontmatter: {create: true, read: true, update: true, delete: true}, file: {create: true, read: true, update: true, delete: true}, dataviewInlineField: {create: true, read: true, update: true, delete: true}};
		const config: KadoConfig = {
			...base,
			security: {
				...base.security,
				allowActiveNote: true,
				allowOtherNotes: true,
				listMode: 'whitelist' as const,
				paths: [{path: 'notes/**', permissions: fullPermissions}],
			},
			apiKeys: [{
				id: 'kado_test-key',
				ref: TEST_KEY_REF,
				label: 'Test Key',
				enabled: true,
				createdAt: 0,
				listMode: 'whitelist' as const,
				paths: [{path: 'notes/**', permissions: fullPermissions}],
				tags: [],
				tagAllow: [],
				tagDeny: [],
				allowActiveNote: true,
				allowOtherNotes: true,
			}],
		};
		// App has one open note in the permitted scope so permittedCount will be 1, not 0
		const app = makeNotesApp([{path: 'notes/active.md', basename: 'active', active: true}]);
		const deps = makeDeps({
			auditLogger: logger,
			configManager: makeConfigManager(config),
			app,
		});
		const handler = getHandler('kado-open-notes', deps);

		await handler({scope: 'all'}, makeExtra('kado_test-key'));
		await drain();

		expect(entries).toHaveLength(1);
		const entry = entries[0] as AuditEntry;
		expect(entry.permittedCount).toBe(1);

		// Verify the field is actually serialized in the raw NDJSON line — not just
		// present on the parsed JS object. This proves the write path is correct.
		expect(rawLines).toHaveLength(1);
		const parsed = JSON.parse(rawLines[0]!) as AuditEntry;
		expect(parsed.permittedCount).toBe(1);
	});

	it('does NOT serialize permittedCount in the raw NDJSON line on a denied open-notes call', async () => {
		const {logger, rawLines, drain} = makeAuditLoggerWithRaw();
		const config = makeOpenNotesConfig({allowActiveNote: false, allowOtherNotes: false});
		const deps = makeDeps({
			auditLogger: logger,
			configManager: makeConfigManager(config),
		});
		const handler = getHandler('kado-open-notes', deps);

		await handler({scope: 'all'}, makeExtra('kado_test-key'));
		await drain();

		expect(rawLines).toHaveLength(1);
		const parsed = JSON.parse(rawLines[0]!) as AuditEntry;
		// gate=feature-gate must be present; permittedCount must be absent
		expect(parsed.gate).toBe('feature-gate');
		expect(Object.prototype.hasOwnProperty.call(parsed, 'permittedCount')).toBe(false);
	});
});

// ---------------------------------------------------------------------------
// L4 — privacy invariant with non-empty workspace (permitted + filtered paths)
// ---------------------------------------------------------------------------

describe('audit integration — privacy invariant: no note path in serialized entry (non-trivial workspace)', () => {
	it('does not include any note path string in the serialized NDJSON entry even when notes are open', async () => {
		const {logger, rawLines, drain} = makeAuditLoggerWithRaw();
		const base = createDefaultConfig();
		// Config: key has whitelist access to notes/** only — private/ is filtered out
		const config: KadoConfig = {
			...base,
			security: {
				...base.security,
				allowActiveNote: true,
				allowOtherNotes: true,
				listMode: 'whitelist' as const,
				paths: [{path: 'notes/**', permissions: {note: {create: true, read: true, update: true, delete: true}, frontmatter: {create: true, read: true, update: true, delete: true}, file: {create: true, read: true, update: true, delete: true}, dataviewInlineField: {create: true, read: true, update: true, delete: true}}}],
				tags: [],
			},
			apiKeys: [{
				id: 'kado_test-key',
				ref: TEST_KEY_REF,
				label: 'Test Key',
				enabled: true,
				createdAt: 0,
				listMode: 'whitelist' as const,
				paths: [{path: 'notes/**', permissions: {note: {create: true, read: true, update: true, delete: true}, frontmatter: {create: true, read: true, update: true, delete: true}, file: {create: true, read: true, update: true, delete: true}, dataviewInlineField: {create: true, read: true, update: true, delete: true}}}],
				tags: [],
				tagAllow: [],
				tagDeny: [],
				allowActiveNote: true,
				allowOtherNotes: true,
			}],
		};
		// App: one permitted note (notes/permitted.md) + one ACL-filtered note (private/filtered-path.md)
		const app = makeNotesApp([
			{path: 'notes/permitted.md', basename: 'permitted', active: false},
			{path: 'private/filtered-path.md', basename: 'filtered-path', active: false},
		]);
		const deps = makeDeps({
			auditLogger: logger,
			configManager: makeConfigManager(config),
			app,
		});
		const handler = getHandler('kado-open-notes', deps);

		await handler({scope: 'all'}, makeExtra('kado_test-key'));
		await drain();

		expect(rawLines).toHaveLength(1);
		const rawEntry = rawLines[0]!;
		const parsed = JSON.parse(rawEntry) as AuditEntry;

		// permittedCount should be 1 (only notes/permitted.md passed ACL) — confirms
		// the workspace was non-trivially exercised.
		expect(parsed.permittedCount).toBe(1);

		// The serialized audit entry must not contain either path string — privacy invariant.
		expect(rawEntry.includes('notes/permitted.md')).toBe(false);
		expect(rawEntry.includes('private/filtered-path.md')).toBe(false);
		// Also verify the JS object has no path field
		expect(parsed.path).toBeUndefined();
	});
});

// ---------------------------------------------------------------------------
// Failed after the permission checks — decision 'failed' (spec 010, ADR-3)
// ---------------------------------------------------------------------------

type FailureCase = {
	tool: string;
	args: Record<string, unknown>;
	path: string;
};

const WRITE_CASE: FailureCase = {tool: 'kado-write', args: {operation: 'note', path: 'notes/a.md', content: 'body', expectedModified: 1000}, path: 'notes/a.md'};
const DELETE_CASE: FailureCase = {tool: 'kado-delete', args: {operation: 'note', path: 'notes/a.md', expectedModified: 1000}, path: 'notes/a.md'};
const RENAME_CASE: FailureCase = {tool: 'kado-rename', args: {operation: 'note', source: 'notes/a.md', target: 'notes/b.md', expectedModified: 1000}, path: 'notes/a.md'};
const READ_CASE: FailureCase = {tool: 'kado-read', args: {operation: 'note', path: 'notes/a.md'}, path: 'notes/a.md'};

/** Runs one call with the given deps and returns the drained audit entries. */
async function auditedCall(c: FailureCase, overrides: Partial<ToolDependencies>): Promise<{result: CallToolResult; entries: AuditEntry[]}> {
	const {logger, entries, drain} = makeAuditLogger();
	const handler = getHandler(c.tool, makeDeps({auditLogger: logger, ...overrides}));
	const result = await handler(c.args, makeExtra());
	await drain();
	return {result, entries};
}

describe('audit integration — concurrency guard refusal is audited as failed', () => {
	it.each([WRITE_CASE, DELETE_CASE, RENAME_CASE])('$tool: stale expectedModified → one failed CONFLICT modified-mismatch entry', async (c) => {
		const router = vi.fn(async () => makeWriteResult());
		const {result, entries} = await auditedCall(c, {router, getFileMtime: () => 2000});

		expect(result.isError).toBe(true);
		expect(router).not.toHaveBeenCalled();
		expect(entries).toHaveLength(1);
		expect(firstEntry(entries)).toMatchObject({decision: 'failed', code: 'CONFLICT', reason: 'modified-mismatch', path: c.path});
	});

	it('kado-write: update of an existing file without expectedModified → one failed CONFLICT modified-required entry', async () => {
		const c: FailureCase = {tool: 'kado-write', args: {operation: 'note', path: 'notes/a.md', content: 'x'}, path: 'notes/a.md'};
		const {entries} = await auditedCall(c, {getFileMtime: () => 2000});

		expect(entries).toHaveLength(1);
		expect(firstEntry(entries)).toMatchObject({decision: 'failed', code: 'CONFLICT', reason: 'modified-required'});
	});
});

describe('audit integration — router CoreError is audited as failed', () => {
	it.each([READ_CASE, WRITE_CASE, DELETE_CASE, RENAME_CASE])('$tool: router returns NOT_FOUND → one failed NOT_FOUND entry', async (c) => {
		const router = vi.fn(async () => ({code: 'NOT_FOUND', message: 'File not found'}) as CoreError);
		const {result, entries} = await auditedCall(c, {router, getFileMtime: () => 1000});

		expect(result.isError).toBe(true);
		expect(entries).toHaveLength(1);
		expect(firstEntry(entries)).toMatchObject({decision: 'failed', code: 'NOT_FOUND', path: c.path});
		expect(firstEntry(entries)).not.toHaveProperty('reason');
	});
});

describe('audit integration — adapter throw is audited as failed', () => {
	it.each([
		{c: WRITE_CASE, thrown: {code: 'CONFLICT', reason: 'editor-unsaved', message: 'open in editor'}, code: 'CONFLICT', reason: 'editor-unsaved'},
		{c: RENAME_CASE, thrown: {code: 'CONFLICT', reason: 'already-exists', message: 'target exists'}, code: 'CONFLICT', reason: 'already-exists'},
		{c: DELETE_CASE, thrown: {code: 'NOT_FOUND', message: 'gone'}, code: 'NOT_FOUND', reason: undefined},
		{c: READ_CASE, thrown: new Error('disk exploded'), code: 'INTERNAL_ERROR', reason: undefined},
	])('$c.tool: throws → one failed $code entry', async ({c, thrown, code, reason}) => {
		const router = vi.fn(async () => { throw thrown; });
		const {result, entries} = await auditedCall(c, {router, getFileMtime: () => 1000});

		expect(result.isError).toBe(true);
		expect(entries).toHaveLength(1);
		const entry = firstEntry(entries);
		expect(entry).toMatchObject({decision: 'failed', code, path: c.path});
		if (reason) expect(entry.reason).toBe(reason);
		else expect(entry).not.toHaveProperty('reason');
	});

	it('a CONFLICT thrown without a reason is audited as INTERNAL_ERROR and the client gets the generic message without hints', async () => {
		const router = vi.fn(async () => { throw {code: 'CONFLICT', message: 'internal detail'}; });
		const {result, entries} = await auditedCall(WRITE_CASE, {router, getFileMtime: () => 1000});

		expect(firstEntry(entries)).toMatchObject({decision: 'failed', code: 'INTERNAL_ERROR'});
		const body = JSON.parse((result.content[0] as {text: string}).text) as Record<string, unknown>;
		expect(body).toEqual({code: 'INTERNAL_ERROR', message: 'An unexpected error occurred'});
	});

	it('the failed entry is the only entry — no allowed entry is written for a failed call', async () => {
		const router = vi.fn(async () => { throw {code: 'NOT_FOUND', message: 'gone'}; });
		const {entries} = await auditedCall(READ_CASE, {router});

		expect(entries.map((e) => e.decision)).toEqual(['failed']);
	});
});

describe('audit integration — failures outside the post-gate window are unchanged', () => {
	it('a permission denial produces one denied entry and no failed entry', async () => {
		const denyError: CoreError = {code: 'FORBIDDEN', message: 'No access', gate: 'key-scope'};
		const {entries} = await auditedCall(WRITE_CASE, {gates: [makeDenyGate(denyError)], getFileMtime: () => 2000});

		expect(entries.map((e) => e.decision)).toEqual(['denied']);
		expect(firstEntry(entries)).not.toHaveProperty('code');
	});

	it('a missing key produces no entry', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const handler = getHandler('kado-write', makeDeps({auditLogger: logger}));

		await handler(WRITE_CASE.args, {...makeExtra(), authInfo: undefined});
		await drain();

		expect(entries).toHaveLength(0);
	});

	it('invalid write arguments produce no entry', async () => {
		const c: FailureCase = {...WRITE_CASE, args: {...WRITE_CASE.args, expectedModified: 'yesterday'}};
		const {result, entries} = await auditedCall(c, {});

		expect(result.isError).toBe(true);
		expect(entries).toHaveLength(0);
	});

	it('a failure with audit disabled writes nothing', async () => {
		const write = vi.fn(async () => undefined);
		const logger = new AuditLogger(
			{enabled: false, logDirectory: 'logs', logFileName: 'kado-audit.log', maxSizeBytes: 1024, maxRetainedLogs: 3},
			{write, getSize: vi.fn(async () => 0), exists: vi.fn(async () => false), rename: vi.fn(async () => undefined), remove: vi.fn(async () => undefined), getLogPath: vi.fn(() => 'logs/kado-audit.log')},
		);
		const router = vi.fn(async () => { throw {code: 'NOT_FOUND', message: 'gone'}; });
		const handler = getHandler('kado-read', makeDeps({auditLogger: logger, router}));

		await handler(READ_CASE.args, makeExtra());
		await logger.flush();

		expect(write).not.toHaveBeenCalled();
	});

	it('a rename TIMEOUT stays audited as denied with gate timeout', async () => {
		const router = vi.fn(() => new Promise<never>(() => { /* never settles */ }));
		const app = {
			vault: {getAbstractFileByPath: vi.fn((p: string) => (p === 'notes/a.md' ? {path: p} : null))},
			workspace: {activeLeaf: null, getLeavesOfType: () => []},
		} as unknown as App;
		const {result, entries} = await auditedCall(RENAME_CASE, {
			router: router as unknown as ToolDependencies['router'],
			configManager: makeConfigManager({renameTimeoutMs: 20}),
			getFileMtime: () => 1000,
			app,
		});

		expect(result.isError).toBe(true);
		expect(entries).toHaveLength(1);
		expect(firstEntry(entries)).toMatchObject({decision: 'denied', gate: 'timeout'});
		expect(firstEntry(entries)).not.toHaveProperty('code');
	});
});
