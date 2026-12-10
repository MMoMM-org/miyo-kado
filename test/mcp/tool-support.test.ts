/**
 * Tests for toCoreError — the single choke point that turns anything an
 * adapter threw into a client-safe CoreError and keeps a CONFLICT's reason
 * (spec 010, SDD "Example: toCoreError" walkthrough table).
 */

import {describe, it, expect} from 'vitest';
import {toCoreError} from '../../src/mcp/tool-support';
import {NoteAdapterError} from '../../src/obsidian/note-adapter';
import {RenameAdapterError} from '../../src/obsidian/rename-adapter';

const INTERNAL = {code: 'INTERNAL_ERROR', message: 'An unexpected error occurred'};

describe('toCoreError', () => {
	it('passes a CONFLICT with a valid reason through with reason and message', () => {
		const thrown = new NoteAdapterError({code: 'CONFLICT', reason: 'editor-unsaved', message: 'File a.md is open in the editor'});

		expect(toCoreError(thrown)).toEqual({code: 'CONFLICT', reason: 'editor-unsaved', message: 'File a.md is open in the editor'});
	});

	it('passes a rename already-exists CONFLICT through', () => {
		const thrown = new RenameAdapterError({code: 'CONFLICT', reason: 'already-exists', message: 'Target already exists: x'});

		expect(toCoreError(thrown)).toEqual({code: 'CONFLICT', reason: 'already-exists', message: 'Target already exists: x'});
	});

	it('passes NOT_FOUND through without a reason', () => {
		const thrown = new RenameAdapterError({code: 'NOT_FOUND', message: 'File not found: x'});

		const result = toCoreError(thrown);

		expect(result).toEqual({code: 'NOT_FOUND', message: 'File not found: x'});
		expect('reason' in result).toBe(false);
	});

	it('passes VALIDATION_ERROR through without a reason', () => {
		const thrown = new NoteAdapterError({code: 'VALIDATION_ERROR', message: 'bad range'});

		const result = toCoreError(thrown);

		expect(result).toEqual({code: 'VALIDATION_ERROR', message: 'bad range'});
		expect('reason' in result).toBe(false);
	});

	it('fails closed to INTERNAL_ERROR for a CONFLICT without a reason', () => {
		expect(toCoreError({code: 'CONFLICT', message: 'no reason'})).toEqual(INTERNAL);
	});

	it('fails closed to INTERNAL_ERROR for a CONFLICT with an unknown reason', () => {
		expect(toCoreError({code: 'CONFLICT', reason: 'stale', message: 'unknown reason'})).toEqual(INTERNAL);
	});

	it('maps a plain Error to INTERNAL_ERROR with the generic message', () => {
		expect(toCoreError(new Error('disk full'))).toEqual(INTERNAL);
	});

	it('maps other codes and non-objects to INTERNAL_ERROR', () => {
		expect(toCoreError({code: 'FORBIDDEN', message: 'nope'})).toEqual(INTERNAL);
		expect(toCoreError('boom')).toEqual(INTERNAL);
		expect(toCoreError(undefined)).toEqual(INTERNAL);
		expect(toCoreError(null)).toEqual(INTERNAL);
	});

	it('falls back to String(err) when a passthrough error has no string message', () => {
		expect(toCoreError({code: 'NOT_FOUND'})).toEqual({code: 'NOT_FOUND', message: '[object Object]'});
	});
});
