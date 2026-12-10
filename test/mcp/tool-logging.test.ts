/**
 * Unit tests for the audit entries written by tool-logging.ts — focused on
 * logFailed (spec 010, ADR-3): requests that pass the permission checks and
 * then fail are audited as decision 'failed' with the error code (and the
 * conflict reason), without content, without a status-bar activity event,
 * and without ever throwing into the tool call.
 */

import {describe, it, expect, vi} from 'vitest';
import {AuditLogger} from '../../src/core/audit-logger';
import type {AuditEntry} from '../../src/core/audit-logger';
import {logAllowed, logDenied, logFailed} from '../../src/mcp/tool-logging';
import type {ToolDependencies} from '../../src/mcp/tool-deps';
import type {CoreReadRequest, CoreRenameRequest, CoreWriteRequest} from '../../src/types/canonical';
import {createDefaultConfig} from '../../src/types/canonical';
import type {ConfigManager} from '../../src/core/config-manager';
import type {App} from 'obsidian';

const KEY = 'kado_test-key-1234567890';

function makeAuditLogger(): {logger: AuditLogger; entries: AuditEntry[]; drain: () => Promise<void>} {
	const entries: AuditEntry[] = [];
	const logger = new AuditLogger(
		{enabled: true, logDirectory: 'logs', logFileName: 'kado-audit.log', maxSizeBytes: 10 * 1024 * 1024, maxRetainedLogs: 3},
		{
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
		},
	);
	return {logger, entries, drain: () => logger.flush()};
}

function makeDeps(overrides?: Partial<ToolDependencies>): ToolDependencies {
	const config = createDefaultConfig();
	return {
		configManager: {getConfig: () => config} as unknown as ConfigManager,
		gates: [],
		router: vi.fn(),
		getFileMtime: vi.fn(() => undefined),
		app: {} as App,
		...overrides,
	};
}

function writeRequest(): CoreWriteRequest {
	return {apiKeyId: KEY, operation: 'note', path: 'notes/a.md', content: 'SECRET BODY', expectedModified: 1000};
}

function readRequest(): CoreReadRequest {
	return {apiKeyId: KEY, operation: 'note', path: 'notes/a.md'};
}

function renameRequest(): CoreRenameRequest {
	return {kind: 'rename', apiKeyId: KEY, operation: 'note', source: 'notes/a.md', target: 'archive/a.md', expectedModified: 1000};
}

function onlyEntry(entries: AuditEntry[]): AuditEntry {
	expect(entries).toHaveLength(1);
	const entry = entries[0];
	if (!entry) throw new Error('expected one audit entry');
	return entry;
}

describe('logFailed — audit entry', () => {
	it('records decision failed with code, path, operation and dataType for a path request', async () => {
		const {logger, entries, drain} = makeAuditLogger();

		await logFailed('kado-read', makeDeps({auditLogger: logger}), KEY, readRequest(), {code: 'NOT_FOUND', message: 'File not found'});
		await drain();

		expect(onlyEntry(entries)).toMatchObject({
			apiKeyId: 'kado_test-ke...',
			decision: 'failed',
			code: 'NOT_FOUND',
			path: 'notes/a.md',
			operation: 'note',
			dataType: 'note',
		});
	});

	it('never records content, durationMs or gate', async () => {
		const {logger, entries, drain} = makeAuditLogger();

		await logFailed('kado-write', makeDeps({auditLogger: logger}), KEY, writeRequest(), {code: 'VALIDATION_ERROR', message: 'bad'});
		await drain();

		const entry = onlyEntry(entries);
		expect(JSON.stringify(entry)).not.toContain('SECRET BODY');
		expect(entry).not.toHaveProperty('content');
		expect(entry).not.toHaveProperty('durationMs');
		expect(entry).not.toHaveProperty('gate');
	});

	it('adds the reason on a CONFLICT', async () => {
		const {logger, entries, drain} = makeAuditLogger();

		await logFailed('kado-write', makeDeps({auditLogger: logger}), KEY, writeRequest(), {code: 'CONFLICT', reason: 'editor-unsaved', message: 'open'});
		await drain();

		expect(onlyEntry(entries)).toMatchObject({decision: 'failed', code: 'CONFLICT', reason: 'editor-unsaved'});
	});

	it('has no reason key on a non-CONFLICT failure', async () => {
		const {logger, entries, drain} = makeAuditLogger();

		await logFailed('kado-read', makeDeps({auditLogger: logger}), KEY, readRequest(), {code: 'INTERNAL_ERROR', message: 'An unexpected error occurred'});
		await drain();

		const entry = onlyEntry(entries);
		expect(entry.code).toBe('INTERNAL_ERROR');
		expect(entry).not.toHaveProperty('reason');
	});

	it('uses path = source and query = target for a rename', async () => {
		const {logger, entries, drain} = makeAuditLogger();

		await logFailed('kado-rename', makeDeps({auditLogger: logger}), KEY, renameRequest(), {code: 'CONFLICT', reason: 'already-exists', message: 'exists'});
		await drain();

		expect(onlyEntry(entries)).toMatchObject({
			decision: 'failed',
			operation: 'note',
			dataType: 'note',
			path: 'notes/a.md',
			query: 'archive/a.md',
			code: 'CONFLICT',
			reason: 'already-exists',
		});
	});
});

describe('logFailed — robustness and side effects', () => {
	it('does not throw when no audit logger is configured', async () => {
		await expect(
			logFailed('kado-read', makeDeps(), KEY, readRequest(), {code: 'NOT_FOUND', message: 'x'}),
		).resolves.toBeUndefined();
	});

	it('does not throw when the audit logger throws', async () => {
		const logger = {log: vi.fn(() => { throw new Error('disk full'); })} as unknown as AuditLogger;

		await expect(
			logFailed('kado-read', makeDeps({auditLogger: logger}), KEY, readRequest(), {code: 'NOT_FOUND', message: 'x'}),
		).resolves.toBeUndefined();
	});

	it('still writes the entry when the raw cause cannot be stringified', async () => {
		const {logger, entries, drain} = makeAuditLogger();
		const cause = {toString: () => { throw new Error('boom'); }};

		await expect(
			logFailed('kado-read', makeDeps({auditLogger: logger}), KEY, readRequest(), {code: 'INTERNAL_ERROR', message: 'x'}, cause),
		).resolves.toBeUndefined();
		await drain();

		expect(onlyEntry(entries)).toMatchObject({decision: 'failed', code: 'INTERNAL_ERROR'});
	});

	it('does not emit a status-bar activity event', async () => {
		const onActivity = vi.fn();

		await logFailed('kado-write', makeDeps({onActivity}), KEY, writeRequest(), {code: 'CONFLICT', reason: 'modified-mismatch', message: 'stale'});

		expect(onActivity).not.toHaveBeenCalled();
	});
});

describe('logAllowed / logDenied — entries unchanged', () => {
	it('allowed entries carry no code or reason key', async () => {
		const {logger, entries, drain} = makeAuditLogger();

		await logAllowed('kado-read', makeDeps({auditLogger: logger}), KEY, readRequest(), performance.now());
		await drain();

		const entry = onlyEntry(entries);
		expect(entry.decision).toBe('allowed');
		expect(entry).not.toHaveProperty('code');
		expect(entry).not.toHaveProperty('reason');
	});

	it('denied entries carry no code or reason key', async () => {
		const {logger, entries, drain} = makeAuditLogger();

		await logDenied('kado-rename', makeDeps({auditLogger: logger}), KEY, renameRequest(), 'path-access');
		await drain();

		expect(onlyEntry(entries)).toEqual({
			timestamp: expect.any(String),
			apiKeyId: 'kado_test-ke...',
			operation: 'note',
			dataType: 'note',
			path: 'notes/a.md',
			query: 'archive/a.md',
			decision: 'denied',
			gate: 'path-access',
		});
	});
});
