/**
 * Small helpers shared by the MCP tool handlers: key extraction, the auth
 * error, router-result narrowing, thrown-error conversion, the post-gate
 * failure response and the rename timeout race. Split out of tools.ts (#135).
 */

import type {CallToolResult} from '@modelcontextprotocol/sdk/types.js';
import type {CoreError, CoreRequest} from '../types/canonical';
import {isConflictReason} from '../types/canonical';
import type {RouteResult} from '../core/operation-router';
import {mapError} from './response-mapper';
import {deriveHints} from './hints';
import {logFailed} from './tool-logging';
import type {Extra, ToolDependencies} from './tool-deps';

export function isCoreError(value: RouteResult): value is CoreError {
	return 'code' in value && 'message' in value && !('content' in value) && !('items' in value);
}

/** The client-safe error for anything that is not a known adapter error. */
const INTERNAL: CoreError = {code: 'INTERNAL_ERROR', message: 'An unexpected error occurred'};

/** Codes besides CONFLICT whose adapter message is safe to show the client. */
const PASSTHROUGH_CODES = ['NOT_FOUND', 'VALIDATION_ERROR'] as const;

/**
 * Converts anything an adapter threw into a client-safe CoreError (spec 010).
 * A CONFLICT keeps its reason; a CONFLICT without a known reason is a
 * programming error, so it fails closed as INTERNAL_ERROR instead of guessing.
 * The raw error is the caller's to log.
 */
export function toCoreError(err: unknown): CoreError {
	const fields: {code?: unknown; reason?: unknown; message?: unknown} = typeof err === 'object' && err !== null ? err : {};
	const {code, reason, message: raw} = fields;
	const message = typeof raw === 'string' ? raw : String(err);
	if (code === 'CONFLICT') {
		return isConflictReason(reason) ? {code, reason, message} : {...INTERNAL};
	}
	const passthrough = PASSTHROUGH_CODES.find((c) => c === code);
	return passthrough ? {code: passthrough, message} : {...INTERNAL};
}

/**
 * The response for a request that passed the permission checks and then failed
 * (guard refusal, router CoreError, adapter throw): audits it via logFailed and
 * maps it for the client. INTERNAL_ERROR gets no hints — it carries only the
 * generic message. `cause` is the raw thrown value, for the debug log only.
 */
export async function failedResponse(
	tool: string,
	deps: ToolDependencies,
	keyId: string,
	request: CoreRequest,
	error: CoreError,
	cause?: unknown,
): Promise<CallToolResult> {
	await logFailed(tool, deps, keyId, request, error, cause);
	return error.code === 'INTERNAL_ERROR'
		? mapError(error)
		: mapError(error, deriveHints({tool, request, error}));
}

/** Sentinel returned by raceWithTimeout when the work did not settle in time. */
export const TIMED_OUT = Symbol('timed-out');

/**
 * Races `work` against a timer. Resolves to the work's value, or `TIMED_OUT` if the
 * timer wins. A rejection from `work` propagates (so adapter errors still surface).
 * On timeout the caller must attach a no-op catch to `work` to avoid an unhandled
 * rejection if it settles later (e.g. after the user dismisses a blocking modal).
 */
export async function raceWithTimeout(work: Promise<RouteResult>, timeoutMs: number): Promise<RouteResult | typeof TIMED_OUT> {
	let timer: number | undefined;
	const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
		timer = window.setTimeout(() => resolve(TIMED_OUT), timeoutMs);
	});
	try {
		return await Promise.race([work, timeout]);
	} finally {
		if (timer !== undefined) window.clearTimeout(timer);
	}
}

export function extractKeyId(extra: Extra): string | undefined {
	return extra.authInfo?.token;
}

export function missingAuthError(): CallToolResult {
	return mapError({code: 'UNAUTHORIZED', message: 'Missing authentication token'});
}
