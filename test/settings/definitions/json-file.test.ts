/**
 * Tests for the browser JsonFileIo used by Backup & restore (spec 011, T2.1):
 * the download anchor and the file picker's read/cancel/error paths.
 */

import {describe, it, expect, vi, afterEach} from 'vitest';
import {browserJsonFileIo} from '../../../src/settings/definitions/json-file';
import {flush} from './context-fixture';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('browserJsonFileIo.downloadJson', () => {
	it('clicks a download anchor for a JSON blob and removes it', () => {
		vi.useFakeTimers();
		const revoke = vi.fn();
		vi.stubGlobal('URL', {createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: revoke});
		const clicked: HTMLAnchorElement[] = [];
		vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
			clicked.push(this);
		});
		browserJsonFileIo(vi.fn()).downloadJson(document.createElement('div'), 'kado-config.json', '{}');
		expect(clicked[0]?.getAttribute('download')).toBe('kado-config.json');
		expect(clicked[0]?.isConnected).toBe(false);
		vi.runAllTimers();
		expect(revoke).toHaveBeenCalledWith('blob:x');
		vi.useRealTimers();
	});
});

describe('browserJsonFileIo.pickJsonFile', () => {
	function pick(files: unknown[], onError = vi.fn()) {
		let input: HTMLInputElement | undefined;
		vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
			input = this;
		});
		const onRead = vi.fn();
		browserJsonFileIo(onError).pickJsonFile(onRead);
		if (!input) throw new Error('picker not opened');
		Object.defineProperty(input, 'files', {value: files});
		input.dispatchEvent(new Event('change'));
		return {input, onRead, onError};
	}

	it('opens a JSON-only picker and passes the file text on', async () => {
		const {input, onRead} = pick([{text: async () => '{"a":1}'}]);
		await flush();
		expect(input.getAttribute('accept')).toBe('application/json,.json');
		expect(onRead).toHaveBeenCalledWith('{"a":1}');
	});

	it('does nothing when the pick is cancelled', async () => {
		const {onRead, onError} = pick([]);
		await flush();
		expect(onRead).not.toHaveBeenCalled();
		expect(onError).not.toHaveBeenCalled();
	});

	it('reports an unreadable file', async () => {
		const {onRead, onError} = pick([{text: async () => { throw new Error('io'); }}]);
		await flush();
		expect(onRead).not.toHaveBeenCalled();
		expect(onError).toHaveBeenCalledTimes(1);
	});
});
