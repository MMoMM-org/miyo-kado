/**
 * Key ref — the stable, non-secret identity of an API key (spec 011, ADR-2).
 *
 * The key's `id` is its bearer secret and changes on regenerate, so it cannot
 * name the key's settings page. `ref` (`k_` + 12 lowercase base36 chars) is
 * random, never derived from the secret, and survives rename, regenerate and
 * export/import. It is NOT an auth or permission input: auth, gates, audit and
 * MCP tools never read it.
 *
 * Pure — ZERO imports from `obsidian` or `@modelcontextprotocol/sdk`. Uses the
 * Web Crypto global, available in Electron, Node and jsdom.
 */

/** Well-formed key ref: `k_` followed by exactly 12 lowercase base36 chars. */
export const KEY_REF_PATTERN = /^k_[0-9a-z]{12}$/;

const REF_PREFIX = 'k_';
const REF_LENGTH = 12;
const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
/** Largest multiple of 36 that fits a byte; bytes at or above it are rejected to avoid modulo bias. */
const UNBIASED_BYTE_LIMIT = 252;

/** True when `value` is a well-formed key ref. */
export function isKeyRef(value: unknown): value is string {
	return typeof value === 'string' && KEY_REF_PATTERN.test(value);
}

/** Generate a random key ref that is not in `taken`. */
export function generateKeyRef(taken: ReadonlySet<string> = new Set()): string {
	let ref: string;
	do {
		ref = REF_PREFIX + randomBase36(REF_LENGTH);
	} while (taken.has(ref));
	return ref;
}

/**
 * Keep `candidate` when it is well-formed and not yet taken, otherwise generate
 * a fresh ref. The returned ref is added to `taken`.
 */
export function claimKeyRef(candidate: unknown, taken: Set<string>): string {
	const ref = isKeyRef(candidate) && !taken.has(candidate) ? candidate : generateKeyRef(taken);
	taken.add(ref);
	return ref;
}

/** `length` lowercase base36 chars from crypto randomness, via rejection sampling. */
function randomBase36(length: number): string {
	let out = '';
	while (out.length < length) {
		for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
			if (byte < UNBIASED_BYTE_LIMIT && out.length < length) out += ALPHABET[byte % ALPHABET.length];
		}
	}
	return out;
}
