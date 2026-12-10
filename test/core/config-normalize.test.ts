/**
 * Behavioral tests for normalizeConfig's API key ref backfill (spec 011, ADR-2).
 *
 * Every key leaves normalisation with a well-formed, unique, non-secret `ref`:
 * missing or malformed refs are generated, duplicates are replaced (the first
 * occurrence keeps its ref), and re-normalising is a no-op for refs.
 */

import {describe, it, expect} from 'vitest';
import {normalizeConfig} from '../../src/core/config-normalize';

const REF_FORMAT = /^k_[0-9a-z]{12}$/;

function storedKey(overrides: Record<string, unknown>): Record<string, unknown> {
	return {
		id: 'kado_00000000-0000-0000-0000-000000000000',
		label: 'Stored',
		enabled: true,
		createdAt: 1_700_000_000_000,
		listMode: 'blacklist',
		paths: [],
		tags: ['project'],
		tagAllow: ['a'],
		tagDeny: ['b'],
		allowActiveNote: true,
		allowOtherNotes: false,
		...overrides,
	};
}

describe('normalizeConfig — API key ref backfill', () => {
	it('assigns a well-formed ref to a key without one', () => {
		const config = normalizeConfig({apiKeys: [storedKey({id: 'kado_a'})]});
		expect(config.apiKeys[0]!.ref).toMatch(REF_FORMAT);
	});

	it('keeps a well-formed unique ref unchanged', () => {
		const config = normalizeConfig({apiKeys: [storedKey({id: 'kado_a', ref: 'k_aaaaaaaaaaaa'})]});
		expect(config.apiKeys[0]!.ref).toBe('k_aaaaaaaaaaaa');
	});

	it('replaces duplicate refs, keeping the first occurrence', () => {
		const config = normalizeConfig({apiKeys: [
			storedKey({id: 'kado_a', ref: 'k_aaaaaaaaaaaa'}),
			storedKey({id: 'kado_b', ref: 'k_aaaaaaaaaaaa'}),
			storedKey({id: 'kado_c', ref: 'k_aaaaaaaaaaaa'}),
		]});
		const refs = config.apiKeys.map((k) => k.ref);
		expect(refs[0]).toBe('k_aaaaaaaaaaaa');
		expect(new Set(refs).size).toBe(3);
		for (const ref of refs) expect(ref).toMatch(REF_FORMAT);
	});

	it('replaces a malformed ref, including one that equals the secret', () => {
		const config = normalizeConfig({apiKeys: [
			storedKey({id: 'kado_a', ref: 'kado_a'}),
			storedKey({id: 'kado_b', ref: 42}),
		]});
		for (const key of config.apiKeys) {
			expect(key.ref).toMatch(REF_FORMAT);
			expect(key.ref).not.toBe(key.id);
			expect(key.id).not.toContain(key.ref);
		}
	});

	it('leaves every other key field untouched', () => {
		const stored = storedKey({id: 'kado_a'});
		const {ref: _ref, ...rest} = normalizeConfig({apiKeys: [stored]}).apiKeys[0]!;
		expect(rest).toEqual(stored);
	});

	it('is idempotent: re-normalising keeps every ref', () => {
		const first = normalizeConfig({apiKeys: [storedKey({id: 'kado_a'}), storedKey({id: 'kado_b'})]});
		const second = normalizeConfig(JSON.parse(JSON.stringify(first)));
		expect(second.apiKeys.map((k) => k.ref)).toEqual(first.apiKeys.map((k) => k.ref));
	});

	it('does not mutate the stored input', () => {
		const stored = {apiKeys: [storedKey({id: 'kado_a'})]};
		normalizeConfig(stored);
		expect('ref' in stored.apiKeys[0]!).toBe(false);
	});
});
