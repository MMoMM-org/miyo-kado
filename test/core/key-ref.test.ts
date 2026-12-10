/**
 * Behavioral tests for the stable, non-secret API key ref (spec 011, ADR-2).
 *
 * Covers: the ref format (`k_` + 12 lowercase base36 chars), uniqueness against
 * a taken set, claimKeyRef keep/replace rules, and a structural guard that the
 * auth and gate code never reads `.ref` (the ref is a settings-page identity,
 * never a credential).
 */

import {readdirSync, readFileSync, statSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe, it, expect, vi} from 'vitest';
import {KEY_REF_PATTERN, claimKeyRef, generateKeyRef, isKeyRef} from '../../src/core/key-ref';

const REF_FORMAT = /^k_[0-9a-z]{12}$/;

describe('generateKeyRef', () => {
	it('returns k_ followed by 12 lowercase base36 characters', () => {
		for (let i = 0; i < 200; i++) {
			expect(generateKeyRef()).toMatch(REF_FORMAT);
		}
	});

	it('returns a different ref on successive calls', () => {
		const refs = new Set(Array.from({length: 500}, () => generateKeyRef()));
		expect(refs.size).toBe(500);
	});

	it('never returns a ref that is already taken', () => {
		const taken = new Set(Array.from({length: 50}, () => generateKeyRef()));
		const ref = generateKeyRef(taken);
		expect(taken.has(ref)).toBe(false);
	});

	it('draws again when the first random ref collides with a taken one', () => {
		// Byte b < 36 decodes to ALPHABET[b]: all-0 bytes → k_000000000000, all-1 → k_111111111111.
		const fills = [0, 1];
		const spy = vi.spyOn(crypto, 'getRandomValues').mockImplementation(<T extends ArrayBufferView | null>(array: T): T => {
			(array as unknown as Uint8Array).fill(fills.shift() ?? 2);
			return array;
		});
		try {
			const ref = generateKeyRef(new Set(['k_000000000000']));
			expect(ref).toBe('k_111111111111');
			expect(spy.mock.calls.length).toBeGreaterThanOrEqual(2);
		} finally {
			spy.mockRestore();
		}
	});
});

describe('isKeyRef', () => {
	it('accepts a well-formed ref', () => {
		expect(isKeyRef('k_0123456789az')).toBe(true);
	});

	it.each([
		['missing', undefined],
		['non-string', 42],
		['empty', ''],
		['uppercase', 'k_0123456789AZ'],
		['too short', 'k_0123456789a'],
		['too long', 'k_0123456789abc'],
		['wrong prefix', 'x_0123456789ab'],
		['a secret', 'kado_123e4567-e89b-12d3-a456-426614174000'],
	])('rejects a %s value', (_name, value) => {
		expect(isKeyRef(value)).toBe(false);
	});

	it('exposes the same pattern it validates with', () => {
		expect(KEY_REF_PATTERN.test('k_0123456789az')).toBe(true);
	});
});

describe('claimKeyRef', () => {
	it('keeps a well-formed, free candidate and marks it taken', () => {
		const taken = new Set<string>();
		expect(claimKeyRef('k_aaaaaaaaaaaa', taken)).toBe('k_aaaaaaaaaaaa');
		expect(taken.has('k_aaaaaaaaaaaa')).toBe(true);
	});

	it('replaces a candidate that is already taken', () => {
		const taken = new Set(['k_aaaaaaaaaaaa']);
		const ref = claimKeyRef('k_aaaaaaaaaaaa', taken);
		expect(ref).not.toBe('k_aaaaaaaaaaaa');
		expect(ref).toMatch(REF_FORMAT);
		expect(taken.has(ref)).toBe(true);
	});

	it('replaces a missing or malformed candidate', () => {
		const taken = new Set<string>();
		expect(claimKeyRef(undefined, taken)).toMatch(REF_FORMAT);
		expect(claimKeyRef('not-a-ref', taken)).toMatch(REF_FORMAT);
		expect(taken.size).toBe(2);
	});
});

// ---------------------------------------------------------------------------
// Structural guard: the ref is not an auth or permission input (SDD: NOT used by
// auth, gates, audit, MCP tools).
// ---------------------------------------------------------------------------

/** Property access: `key.ref` or `key['ref']`. */
const REF_ACCESS = /\.ref\b|\[['"]ref['"]\]/;
/**
 * Destructuring: `ref` inside a brace pattern that follows `const`/`let`/`var`
 * or opens a parameter (`({ref}) =>`, `(a, {ref, label})`). The lookbehind
 * skips `href`, `prefix` and quoted keys.
 */
const REF_DESTRUCTURE = /(?:\b(?:const|let|var)\s*|[(,]\s*)\{[^{}]*(?<![\w.$'"])ref\b[^{}]*\}/;

function readsRef(source: string): boolean {
	return REF_ACCESS.test(source) || REF_DESTRUCTURE.test(source);
}

function sourceFiles(path: string): string[] {
	if (statSync(path).isFile()) return [path];
	return readdirSync(path).flatMap((entry) => sourceFiles(join(path, entry)));
}

describe('ref is not read by auth, gates, audit or MCP tools', () => {
	const root = join(dirname(fileURLToPath(import.meta.url)), '../../src');
	const guarded = [
		join(root, 'mcp'),
		join(root, 'core/gates'),
		join(root, 'core/permission-chain.ts'),
		join(root, 'core/tag-access.ts'),
		join(root, 'core/audit-logger.ts'),
	];

	it.each([
		['property access', 'return key.ref;'],
		['bracket access', "return key['ref'];"],
		['const destructuring', 'const {ref} = key;'],
		['multi-line destructuring', 'const {\n\tid,\n\tref,\n} = key;'],
		['renamed destructuring', 'let {ref: keyRef, ...rest} = key;'],
		['parameter destructuring', 'const f = ({ref}) => ref;'],
		['later parameter destructuring', 'function f(a, {id, ref}: ApiKeyConfig) {}'],
	])('the guard detects %s', (_name, source) => {
		expect(readsRef(source)).toBe(true);
	});

	it.each([
		['href', 'const {href} = url;'],
		['prefix', 'const {prefix, refresh} = opts;'],
		['quoted key', "const {'ref-count': n} = stats;"],
		['plain word', '// the key ref is not read here'],
	])('the guard ignores %s', (_name, source) => {
		expect(readsRef(source)).toBe(false);
	});

	it.each(guarded.flatMap(sourceFiles).map((file) => [file.slice(root.length + 1), file]))(
		'%s does not access or destructure ref',
		(_rel, file) => {
			expect(readsRef(readFileSync(file, 'utf8'))).toBe(false);
		},
	);
});
