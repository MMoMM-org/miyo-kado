/**
 * Behavioral tests for ResponseMapper.
 *
 * The mapper is the outbound ACL boundary for the MCP layer — it translates
 * canonical Core result objects into the CallToolResult shape expected by
 * the MCP SDK. All cases are exercised through the public exported functions.
 */

import {describe, it, expect} from 'vitest';
import {
	mapFileResult,
	mapWriteResult,
	mapSearchResult,
	mapDeleteResult,
	mapRenameResult,
	mapGraphResult,
	mapGraphAuditResult,
	mapError,
	mapOpenNotesResult,
} from '../../src/mcp/response-mapper';
import type {
	CoreFileResult,
	CoreWriteResult,
	CoreSearchResult,
	CoreSearchItem,
	CoreDeleteResult,
	CoreRenameResult,
	CoreError,
	CoreOpenNotesResult,
	OpenNoteDescriptor,
} from '../../src/types/canonical';
import type {CallToolResult} from '@modelcontextprotocol/sdk/types.js';
import {firstText} from '../helpers/mcp-result';

// ---------------------------------------------------------------------------
// Factories
// ---------------------------------------------------------------------------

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

function makeSearchItem(overrides?: Partial<CoreSearchItem>): CoreSearchItem {
	return {
		path: 'notes/a.md',
		name: 'a.md',
		created: 1000,
		modified: 2000,
		size: 11,
		...overrides,
	};
}

function makeSearchResult(overrides?: Partial<CoreSearchResult>): CoreSearchResult {
	return {
		items: [makeSearchItem()],
		...overrides,
	};
}

function makeCoreError(overrides?: Partial<CoreError>): CoreError {
	// Partial of the CoreError union widens `code`; the caller pairs CONFLICT with a reason.
	return {
		code: 'NOT_FOUND',
		message: 'Note not found',
		...overrides,
	} as CoreError;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function readText(result: CallToolResult): string {
	const first = result.content[0];
	if (!first || first.type !== 'text') throw new Error('expected a text content block');
	return first.text;
}

// ---------------------------------------------------------------------------
// mapFileResult
// ---------------------------------------------------------------------------

describe('mapFileResult()', () => {
	it('returns a CallToolResult with a single text content entry', () => {
		const result = mapFileResult(makeFileResult());

		expect(result.content).toHaveLength(1);
		expect(result.content[0]!.type).toBe('text');
	});

	it('includes path in the text content', () => {
		const result = mapFileResult(makeFileResult({path: 'notes/important.md'}));
		const text = firstText(result);

		expect(text).toContain('notes/important.md');
	});

	it('includes file content in the text output', () => {
		const result = mapFileResult(makeFileResult({content: 'Hello world'}));
		const text = firstText(result);

		expect(text).toContain('Hello world');
	});

	it('includes created timestamp in the text output', () => {
		const result = mapFileResult(makeFileResult({created: 1000}));
		const text = firstText(result);

		expect(text).toContain('1000');
	});

	it('includes modified timestamp in the text output', () => {
		const result = mapFileResult(makeFileResult({modified: 2000}));
		const text = firstText(result);

		expect(text).toContain('2000');
	});

	it('does not set isError', () => {
		const result = mapFileResult(makeFileResult());

		expect(result.isError).toBeFalsy();
	});

	it('passes binary (base64 string) content through as-is', () => {
		const base64 = 'SGVsbG8gV29ybGQ=';
		const result = mapFileResult(makeFileResult({content: base64}));
		const text = firstText(result);

		expect(text).toContain(base64);
	});

	it('includes truncated:true in JSON when result is truncated', () => {
		const result = mapFileResult(makeFileResult({truncated: true}));
		const body = JSON.parse(readText(result)) as Record<string, unknown>;

		expect(body['truncated']).toBe(true);
	});

	it('omits truncated key in JSON when result is not truncated (full read)', () => {
		const result = mapFileResult(makeFileResult());
		const body = JSON.parse(readText(result)) as Record<string, unknown>;

		expect('truncated' in body).toBe(false);
	});

	it('omits truncated key in JSON when truncated is explicitly undefined', () => {
		const result = mapFileResult(makeFileResult({truncated: undefined}));
		const body = JSON.parse(readText(result)) as Record<string, unknown>;

		expect('truncated' in body).toBe(false);
	});

	it('includes truncated:false in JSON when result is explicitly not truncated', () => {
		const result = mapFileResult(makeFileResult({truncated: false}));
		const body = JSON.parse(readText(result)) as Record<string, unknown>;

		expect('truncated' in body).toBe(true);
		expect(body['truncated']).toBe(false);
	});
});

// ---------------------------------------------------------------------------
// mapWriteResult
// ---------------------------------------------------------------------------

describe('mapWriteResult()', () => {
	it('returns a CallToolResult with a single text content entry', () => {
		const result = mapWriteResult(makeWriteResult());

		expect(result.content).toHaveLength(1);
		expect(result.content[0]!.type).toBe('text');
	});

	it('includes path in the text output', () => {
		const result = mapWriteResult(makeWriteResult({path: 'notes/saved.md'}));
		const text = firstText(result);

		expect(text).toContain('notes/saved.md');
	});

	it('includes modified timestamp in the text output', () => {
		const result = mapWriteResult(makeWriteResult({modified: 3000}));
		const text = firstText(result);

		expect(text).toContain('3000');
	});

	it('does not set isError', () => {
		const result = mapWriteResult(makeWriteResult());

		expect(result.isError).toBeFalsy();
	});
});

// ---------------------------------------------------------------------------
// mapSearchResult
// ---------------------------------------------------------------------------

describe('mapSearchResult()', () => {
	it('returns a CallToolResult with a single text content entry', () => {
		const result = mapSearchResult(makeSearchResult());

		expect(result.content).toHaveLength(1);
		expect(result.content[0]!.type).toBe('text');
	});

	it('includes JSON-stringified items in the text output', () => {
		const item = makeSearchItem({path: 'notes/b.md', name: 'b.md'});
		const result = mapSearchResult(makeSearchResult({items: [item]}));
		const text = firstText(result);

		expect(text).toContain('notes/b.md');
		expect(text).toContain('b.md');
	});

	it('includes cursor when present', () => {
		const result = mapSearchResult(makeSearchResult({cursor: 'tok_next'}));
		const text = firstText(result);

		expect(text).toContain('tok_next');
	});

	it('handles empty items array', () => {
		const result = mapSearchResult(makeSearchResult({items: []}));

		expect(firstText(result)).toBeDefined();
		expect(result.isError).toBeFalsy();
	});

	it('does not set isError', () => {
		const result = mapSearchResult(makeSearchResult());

		expect(result.isError).toBeFalsy();
	});
});

// ---------------------------------------------------------------------------
// mapError
// ---------------------------------------------------------------------------

describe('mapError()', () => {
	it('returns a CallToolResult with isError set to true', () => {
		const result = mapError(makeCoreError());

		expect(result.isError).toBe(true);
	});

	it('returns a single text content entry', () => {
		const result = mapError(makeCoreError());

		expect(result.content).toHaveLength(1);
		expect(result.content[0]!.type).toBe('text');
	});

	it('includes the error message in the text output', () => {
		const result = mapError(makeCoreError({message: 'Note not found'}));
		const text = firstText(result);

		expect(text).toContain('Note not found');
	});

	it('includes the error code in the text output', () => {
		const result = mapError(makeCoreError({code: 'FORBIDDEN'}));
		const text = firstText(result);

		expect(text).toContain('FORBIDDEN');
	});

	it('does not leak gate name in error output (SEC-014)', () => {
		const result = mapError(makeCoreError({gate: 'authenticate'}));
		const text = firstText(result);

		expect(text).not.toContain('authenticate');
		expect(text).not.toContain('gate');
	});

	it('handles errors without a gate field', () => {
		const result = mapError(makeCoreError({gate: undefined}));

		expect(result.isError).toBe(true);
		expect(firstText(result)).toBeDefined();
	});
});

// ---------------------------------------------------------------------------
// mapDeleteResult
// ---------------------------------------------------------------------------

describe('mapDeleteResult()', () => {
	it('returns {path} for note/file delete (no modified timestamp)', () => {
		const result: CoreDeleteResult = {path: 'notes/a.md'};
		const mapped = mapDeleteResult(result);

		expect(mapped.content).toHaveLength(1);
		const body = JSON.parse(firstText(mapped)) as Record<string, unknown>;
		expect(body).toEqual({path: 'notes/a.md'});
		expect('modified' in body).toBe(false);
	});

	it('returns {path, modified} for frontmatter delete (file still exists)', () => {
		const result: CoreDeleteResult = {path: 'notes/a.md', modified: 5000};
		const mapped = mapDeleteResult(result);

		const body = JSON.parse(firstText(mapped)) as Record<string, unknown>;
		expect(body).toEqual({path: 'notes/a.md', modified: 5000});
	});

	it('omits modified when explicitly undefined', () => {
		const result: CoreDeleteResult = {path: 'notes/a.md', modified: undefined};
		const mapped = mapDeleteResult(result);

		const body = JSON.parse(firstText(mapped)) as Record<string, unknown>;
		expect(body).toEqual({path: 'notes/a.md'});
	});

	it('result has content type "text"', () => {
		const mapped = mapDeleteResult({path: 'a.md'});
		expect(mapped.content[0]!.type).toBe('text');
	});

	it('is not flagged as error', () => {
		const mapped = mapDeleteResult({path: 'a.md'});
		expect(mapped.isError).toBeUndefined();
	});
});

// ---------------------------------------------------------------------------
// mapRenameResult
// ---------------------------------------------------------------------------

describe('mapRenameResult()', () => {
	it('returns {source, target, modified} as JSON', () => {
		const result: CoreRenameResult = {source: 'notes/old.md', target: 'notes/new.md', modified: 5000};
		const mapped = mapRenameResult(result);

		const body = JSON.parse(readText(mapped)) as Record<string, unknown>;
		expect(body).toEqual({source: 'notes/old.md', target: 'notes/new.md', modified: 5000});
	});

	it('result has content type "text" and is not flagged as error', () => {
		const mapped = mapRenameResult({source: 'a.md', target: 'b.md', modified: 1});
		expect(mapped.content[0]?.type).toBe('text');
		expect(mapped.isError).toBeFalsy();
	});
});

// ---------------------------------------------------------------------------
// mapOpenNotesResult
// ---------------------------------------------------------------------------

function makeOpenNoteDescriptor(overrides?: Partial<OpenNoteDescriptor>): OpenNoteDescriptor {
	return {
		name: 'a.md',
		path: 'notes/a.md',
		active: false,
		type: 'markdown',
		...overrides,
	};
}

function makeOpenNotesResult(overrides?: Partial<CoreOpenNotesResult>): CoreOpenNotesResult {
	return {
		notes: [makeOpenNoteDescriptor()],
		...overrides,
	};
}

describe('mapOpenNotesResult()', () => {
	it('returns a CallToolResult with a single text content entry', () => {
		const result = mapOpenNotesResult(makeOpenNotesResult());

		expect(result.content).toHaveLength(1);
		expect(result.content[0]!.type).toBe('text');
	});

	it('does not set isError', () => {
		const result = mapOpenNotesResult(makeOpenNotesResult());

		expect(result.isError).toBeFalsy();
	});

	it('produces valid JSON in content[0].text', () => {
		const result = mapOpenNotesResult(makeOpenNotesResult());

		expect(() => JSON.parse(firstText(result))).not.toThrow();
	});

	it('JSON shape has top-level "notes" array', () => {
		const result = mapOpenNotesResult(makeOpenNotesResult());
		const body = JSON.parse(firstText(result)) as {notes: unknown};

		expect(Array.isArray(body.notes)).toBe(true);
	});

	it('each note descriptor has exactly name, path, active, type keys', () => {
		const descriptor = makeOpenNoteDescriptor({name: 'b.md', path: 'notes/b.md', active: true, type: 'canvas'});
		const result = mapOpenNotesResult(makeOpenNotesResult({notes: [descriptor]}));
		const body = JSON.parse(firstText(result)) as {notes: Array<Record<string, unknown>>};
		const note = body.notes[0] as Record<string, unknown>;

		expect(Object.keys(note).sort()).toEqual(['active', 'name', 'path', 'type']);
		expect(note['name']).toBe('b.md');
		expect(note['path']).toBe('notes/b.md');
		expect(note['active']).toBe(true);
		expect(note['type']).toBe('canvas');
	});

	it('handles empty notes array', () => {
		const result = mapOpenNotesResult(makeOpenNotesResult({notes: []}));
		const body = JSON.parse(firstText(result)) as {notes: unknown[]};

		expect(body.notes).toEqual([]);
	});

	it('handles multiple notes', () => {
		const notes = [
			makeOpenNoteDescriptor({name: 'a.md', path: 'notes/a.md', active: true, type: 'markdown'}),
			makeOpenNoteDescriptor({name: 'b.md', path: 'notes/b.md', active: false, type: 'canvas'}),
		];
		const result = mapOpenNotesResult(makeOpenNotesResult({notes}));
		const body = JSON.parse(firstText(result)) as {notes: unknown[]};

		expect(body.notes).toHaveLength(2);
	});

	it('active flag is a boolean in the JSON output', () => {
		const descriptor = makeOpenNoteDescriptor({active: true});
		const result = mapOpenNotesResult(makeOpenNotesResult({notes: [descriptor]}));
		const body = JSON.parse(firstText(result)) as {notes: Array<Record<string, unknown>>};
		const note = body.notes[0] as Record<string, unknown>;

		expect(typeof note['active']).toBe('boolean');
	});
});

// ---------------------------------------------------------------------------
// mapGraphResult
// ---------------------------------------------------------------------------

describe('mapGraphResult()', () => {
	it('serializes source, operation, and nodes', () => {
		const result = mapGraphResult({
			source: 'a.md',
			operation: 'related',
			nodes: [{path: 'c.md', relation: 'related', via: ['b.md']}],
		});
		const body = JSON.parse(readText(result)) as {source: string; operation: string; nodes: Array<Record<string, unknown>>};

		expect(body.source).toBe('a.md');
		expect(body.operation).toBe('related');
		expect(body.nodes[0]).toMatchObject({path: 'c.md', relation: 'related', via: ['b.md']});
	});

	it('attaches _hints when provided', () => {
		const result = mapGraphResult({source: 'a.md', operation: 'backlinks', nodes: []}, [{do: 'kado-read', why: 'x'}]);
		const body = JSON.parse(readText(result)) as {_hints?: unknown[]};
		expect(body._hints).toHaveLength(1);
	});
});

// ---------------------------------------------------------------------------
// mapGraphAuditResult
// ---------------------------------------------------------------------------

describe('mapGraphAuditResult()', () => {
	it('serializes the audit page with a fixed operation=audit-graph', () => {
		const result = mapGraphAuditResult({
			orphans: [{path: 'a.md'}],
			deadLinks: [{source: 'b.md', target: 'Missing', count: 2}],
			total: {orphans: 1, deadLinks: 1},
			cursor: null,
			truncated: false,
		});
		const body = JSON.parse(readText(result)) as {
			operation: string;
			orphans: Array<{path: string}>;
			deadLinks: Array<{source: string; target: string; count: number}>;
			total: {orphans: number; deadLinks: number};
			cursor: string | null;
			truncated: boolean;
		};

		expect(body.operation).toBe('audit-graph');
		expect(body.orphans).toEqual([{path: 'a.md'}]);
		expect(body.deadLinks).toEqual([{source: 'b.md', target: 'Missing', count: 2}]);
		expect(body.total).toEqual({orphans: 1, deadLinks: 1});
		expect(body.cursor).toBeNull();
		expect(body.truncated).toBe(false);
	});

	it('preserves a non-null cursor and truncated flag', () => {
		const result = mapGraphAuditResult({
			orphans: [], deadLinks: [], total: {orphans: 5, deadLinks: 0}, cursor: 'Mg==', truncated: true,
		});
		const body = JSON.parse(readText(result)) as {cursor: string | null; truncated: boolean};
		expect(body.cursor).toBe('Mg==');
		expect(body.truncated).toBe(true);
	});
});

// ---------------------------------------------------------------------------
// _hints attachment (optional, additive)
// ---------------------------------------------------------------------------

describe('_hints attachment', () => {
	it('attaches _hints to a search result when hints are present', () => {
		const result = mapSearchResult(makeSearchResult(), [{do: 'kado-search', with: {cursor: 'x'}, why: 'next page'}]);
		const body = JSON.parse(readText(result)) as {_hints?: unknown[]};

		expect(body._hints).toHaveLength(1);
	});

	it('omits _hints entirely when the hint list is empty', () => {
		const result = mapSearchResult(makeSearchResult(), []);
		const body = JSON.parse(readText(result)) as Record<string, unknown>;

		expect('_hints' in body).toBe(false);
	});

	it('omits _hints when no hints argument is given', () => {
		const body = JSON.parse(readText(mapFileResult(makeFileResult()))) as Record<string, unknown>;

		expect('_hints' in body).toBe(false);
	});

	it('attaches _hints to an error result', () => {
		const result = mapError(makeCoreError({code: 'CONFLICT', reason: 'modified-mismatch'}), [{do: 'kado-read', why: 're-read'}]);
		const body = JSON.parse(readText(result)) as {_hints?: unknown[]; code?: string};

		expect(body.code).toBe('CONFLICT');
		expect(body._hints).toHaveLength(1);
	});
});

describe('mapError() — conflict reason', () => {
	it('serializes a CONFLICT as code, reason, message, _hints in that key order', () => {
		const hint = {why: 'save the note'};
		const result = mapError({code: 'CONFLICT', reason: 'editor-unsaved', message: 'open and dirty'}, [hint]);

		expect(readText(result)).toBe('{"code":"CONFLICT","reason":"editor-unsaved","message":"open and dirty","_hints":[{"why":"save the note"}]}');
		expect(result.isError).toBe(true);
	});

	it('serializes a CONFLICT without hints as code, reason, message', () => {
		const result = mapError({code: 'CONFLICT', reason: 'modified-mismatch', message: 'changed'});

		expect(readText(result)).toBe('{"code":"CONFLICT","reason":"modified-mismatch","message":"changed"}');
	});

	it('leaves a non-CONFLICT body unchanged with no reason key', () => {
		const result = mapError({code: 'FORBIDDEN', message: 'Access denied'}, [{why: 'advice'}]);

		expect(readText(result)).toBe('{"code":"FORBIDDEN","message":"Access denied","_hints":[{"why":"advice"}]}');
	});

	it('leaves a non-CONFLICT body without hints unchanged', () => {
		expect(readText(mapError({code: 'NOT_FOUND', message: 'gone'}))).toBe('{"code":"NOT_FOUND","message":"gone"}');
	});
});
