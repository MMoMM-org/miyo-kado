/**
 * Tests for hints — pure derivation of optional, stateless "_hints" guidance
 * attached to tool responses (next-step suggestions for the calling agent).
 *
 * Every hint must be derivable from the current request + result/error alone
 * (no cross-call state). Covers: CONFLICT recovery, FORBIDDEN advisory,
 * pagination continuation, read truncation, tags FrontmatterOnly, top-hit
 * follow-up, and the no-hint cases.
 */

import {describe, it, expect} from 'vitest';
import {deriveHints} from '../../src/mcp/hints';
import {mapReadRequest} from '../../src/mcp/request-mapper';
import {CONFLICT_REASONS} from '../../src/types/canonical';
import type {CoreRequest, CoreSearchRequest, CoreWriteRequest, CoreReadRequest, CoreRenameRequest, CoreError, ConflictReason} from '../../src/types/canonical';

const writeReq: CoreWriteRequest = {
	operation: 'note',
	path: 'notes/a.md',
	content: 'x',
	expectedModified: 100,
} as CoreWriteRequest;

const readReq: CoreReadRequest = {operation: 'note', path: 'notes/a.md'} as CoreReadRequest;

describe('deriveHints()', () => {
	it('suggests re-read + retry on CONFLICT', () => {
		const hints = deriveHints({tool: 'kado-write', request: writeReq, error: {code: 'CONFLICT', reason: 'modified-mismatch', message: 'changed'}});
		expect(hints).toHaveLength(1);
		expect(hints[0]!.do).toBe('kado-read');
		expect(hints[0]!.with).toMatchObject({operation: 'note', path: 'notes/a.md'});
		expect(hints[0]!.why.toLowerCase()).toContain('expectedmodified');
	});

	describe('CONFLICT hint per reason', () => {
		const conflict = (reason: ConflictReason): CoreError => ({code: 'CONFLICT', reason, message: 'conflict'});

		it('modified-mismatch suggests a re-read and retry with the new modified value', () => {
			const hints = deriveHints({tool: 'kado-write', request: writeReq, error: conflict('modified-mismatch')});
			expect(hints).toHaveLength(1);
			expect(hints[0]!.do).toBe('kado-read');
			expect(hints[0]!.with).toEqual({operation: 'note', path: 'notes/a.md'});
			expect(hints[0]!.why).toContain('changed since your last read');
			expect(hints[0]!.why).toContain('expectedModified');
		});

		it('heading-moved suggests re-reading the note because the heading moved', () => {
			const hints = deriveHints({tool: 'kado-write', request: writeReq, error: conflict('heading-moved')});
			expect(hints).toHaveLength(1);
			expect(hints[0]!.do).toBe('kado-read');
			expect(hints[0]!.with).toEqual({operation: 'note', path: 'notes/a.md'});
			expect(hints[0]!.why).toContain('heading moved');
		});

		it('modified-required suggests reading the file to get expectedModified', () => {
			const hints = deriveHints({tool: 'kado-write', request: writeReq, error: conflict('modified-required')});
			expect(hints).toHaveLength(1);
			expect(hints[0]!.do).toBe('kado-read');
			expect(hints[0]!.with).toEqual({operation: 'note', path: 'notes/a.md'});
			expect(hints[0]!.why).toContain('needs the "modified" value');
			expect(hints[0]!.why).toContain('expectedModified');
			expect(hints[0]!.why).toContain('choose another path');
		});

		it('editor-unsaved is advisory: save or close the note, re-reading does not help', () => {
			const hints = deriveHints({tool: 'kado-write', request: writeReq, error: conflict('editor-unsaved')});
			expect(hints).toHaveLength(1);
			expect(hints[0]!.do).toBeUndefined();
			expect(hints[0]!.with).toBeUndefined();
			expect(hints[0]!.why).toContain('unsaved changes');
			expect(hints[0]!.why).toContain('Re-reading alone does not resolve this');
		});

		it('already-exists is advisory: choose another path or update the existing file', () => {
			const hints = deriveHints({tool: 'kado-write', request: writeReq, error: conflict('already-exists')});
			expect(hints).toHaveLength(1);
			expect(hints[0]!.do).toBeUndefined();
			expect(hints[0]!.why).toContain('already taken');
			expect(hints[0]!.why).toContain('Choose another path');
		});

		it('emits exactly one conflict hint for every reason', () => {
			for (const reason of CONFLICT_REASONS) {
				const hints = deriveHints({tool: 'kado-write', request: writeReq, error: conflict(reason)});
				expect(hints, reason).toHaveLength(1);
			}
		});

		it('a rename already-exists does not suggest reading the source', () => {
			const renameReq = {kind: 'rename', apiKeyId: 'k', operation: 'note', source: 'a.md', target: 'b.md', expectedModified: 1} as CoreRenameRequest;
			const hints = deriveHints({tool: 'kado-rename', request: renameReq, error: conflict('already-exists')});
			expect(hints).toHaveLength(1);
			expect(hints[0]!.do).toBeUndefined();
			expect(hints[0]!.with).toBeUndefined();
		});
	});

	it('emits an advisory (no tool) on FORBIDDEN', () => {
		const hints = deriveHints({tool: 'kado-read', request: readReq, error: {code: 'FORBIDDEN', message: 'Access denied'}});
		expect(hints).toHaveLength(1);
		expect(hints[0]!.do).toBeUndefined();
		expect(hints[0]!.why.toLowerCase()).toContain('permission');
	});

	it('emits no hint for a VALIDATION_ERROR', () => {
		const hints = deriveHints({tool: 'kado-read', request: readReq, error: {code: 'VALIDATION_ERROR', message: 'bad'}});
		expect(hints).toEqual([]);
	});

	it('suggests the next page when a search cursor is present', () => {
		const req: CoreSearchRequest = {operation: 'byContent', query: 'alpha', limit: 50} as CoreSearchRequest;
		const hints = deriveHints({
			tool: 'kado-search',
			request: req,
			searchResult: {items: [{path: 'a.md', name: 'a.md', created: 0, modified: 0, size: 1}], cursor: 'NTA=', total: 120},
		});
		const page = hints.find((h) => h.do === 'kado-search' && h.with?.cursor === 'NTA=');
		expect(page).toBeDefined();
		expect(page!.with).toMatchObject({operation: 'byContent', query: 'alpha', cursor: 'NTA='});
	});

	it('suggests reading the top hit for a byContent search', () => {
		const req: CoreSearchRequest = {operation: 'byContent', query: 'alpha'} as CoreSearchRequest;
		const hints = deriveHints({
			tool: 'kado-search',
			request: req,
			searchResult: {items: [{path: 'top.md', name: 'top.md', created: 0, modified: 0, size: 1}], total: 1},
		});
		const read = hints.find((h) => h.do === 'kado-read');
		expect(read).toBeDefined();
		expect(read!.with).toMatchObject({operation: 'note', path: 'top.md'});
	});

	it('emits no hints for an empty search result', () => {
		const req: CoreSearchRequest = {operation: 'byContent', query: 'alpha'} as CoreSearchRequest;
		const hints = deriveHints({tool: 'kado-search', request: req, searchResult: {items: [], total: 0}});
		expect(hints).toEqual([]);
	});

	it('suggests a follow-up range read when content was truncated', () => {
		const hints = deriveHints({
			tool: 'kado-read',
			request: {operation: 'note', path: 'big.md', partial: {mode: 'firstXChars', limit: 5}} as unknown as CoreRequest,
			fileResult: {path: 'big.md', content: 'hello', created: 0, modified: 0, size: 999, truncated: true},
		});
		const next = hints.find((h) => h.do === 'kado-read' && h.with?.mode === 'range');
		expect(next).toBeDefined();
		expect(next!.with).toMatchObject({operation: 'note', path: 'big.md', rangeBasis: 'char', start: 5, end: 10});
	});

	it('suggests a follow-up range read when a firstXWords read was truncated', () => {
		const hints = deriveHints({
			tool: 'kado-read',
			request: {operation: 'note', path: 'big.md', partial: {mode: 'firstXWords', limit: 2}} as unknown as CoreRequest,
			fileResult: {path: 'big.md', content: 'one two', created: 0, modified: 0, size: 999, truncated: true},
		});
		const next = hints.find((h) => h.do === 'kado-read' && h.with?.mode === 'range');
		expect(next).toBeDefined();
		expect(next!.with).toMatchObject({operation: 'note', path: 'big.md', rangeBasis: 'char', start: 7, end: 14});
	});

	it('counts the continuation offset in code points, not UTF-16 units (astral chars)', () => {
		// '👍👍👍' is 3 code points but 6 UTF-16 units. A char-basis range read
		// interprets `start` as code points, so the offset must be 3, not 6 —
		// otherwise the continuation overshoots and skips content.
		const hints = deriveHints({
			tool: 'kado-read',
			request: {operation: 'note', path: 'big.md', partial: {mode: 'firstXChars', limit: 3}} as unknown as CoreRequest,
			fileResult: {path: 'big.md', content: '👍👍👍', created: 0, modified: 0, size: 999, truncated: true},
		});
		const next = hints.find((h) => h.do === 'kado-read' && h.with?.mode === 'range');
		expect(next).toBeDefined();
		expect(next!.with).toMatchObject({rangeBasis: 'char', start: 3, end: 6});
	});

	describe('range continuation', () => {
		const continuation = (partial: unknown, content = 'slice') => deriveHints({
			tool: 'kado-read',
			request: {operation: 'note', path: 'big.md', partial} as unknown as CoreRequest,
			fileResult: {path: 'big.md', content, created: 0, modified: 0, size: 999, truncated: true},
		}).find((h) => h.do === 'kado-read' && h.with?.mode === 'range');

		it('continues a char range from its absolute end, keeping the window size', () => {
			const next = continuation({mode: 'range', basis: 'char', start: 1445, end: 1700});
			expect(next!.with).toMatchObject({rangeBasis: 'char', start: 1700, end: 1955});
		});

		it('continues a line range on the line after its inclusive end', () => {
			const next = continuation({mode: 'range', basis: 'line', start: 2, end: 3});
			expect(next!.with).toMatchObject({rangeBasis: 'line', start: 4, end: 5});
		});

		it('caps the continuation end at the mapper limit', () => {
			const next = continuation({mode: 'range', basis: 'char', start: 600_000_000, end: 900_000_000});
			expect(next!.with).toMatchObject({start: 900_000_000, end: 1_000_000_000});
		});

		it('emits no hint for a zero-width char range, which could never advance', () => {
			expect(continuation({mode: 'range', basis: 'char', start: 5, end: 5})).toBeUndefined();
		});

		it('emits no hint for a section read', () => {
			expect(continuation({mode: 'section', heading: 'Captures'})).toBeUndefined();
		});

		it.each([
			['firstXChars', {mode: 'firstXChars', limit: 5}],
			['firstXWords', {mode: 'firstXWords', limit: 2}],
			['char range', {mode: 'range', basis: 'char', start: 0, end: 5}],
			['line range', {mode: 'range', basis: 'line', start: 1, end: 2}],
		])('produces arguments that pass read validation after %s', (_name, partial) => {
			const next = continuation(partial);
			expect(() => mapReadRequest(next!.with as Record<string, unknown>, 'key')).not.toThrow();
		});
	});

	it('emits no hint for a complete (non-truncated) read', () => {
		const hints = deriveHints({
			tool: 'kado-read',
			request: readReq,
			fileResult: {path: 'notes/a.md', content: 'full body', created: 0, modified: 0, size: 9},
		});
		expect(hints).toEqual([]);
	});

	it('advises that inline tags need note.read on FrontmatterOnly', () => {
		const hints = deriveHints({
			tool: 'kado-read',
			request: {operation: 'tags', path: 'notes/a.md'} as unknown as CoreRequest,
			fileResult: {path: 'notes/a.md', content: {frontmatter: ['x'], inline: [], all: ['x'], returnedTags: 'FrontmatterOnly'}, created: 0, modified: 0, size: 0},
		});
		expect(hints.some((h) => h.why.includes('note.read'))).toBe(true);
	});
});
