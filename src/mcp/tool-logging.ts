/**
 * Activity, debug and audit logging for MCP tool calls. Every allowed, denied
 * or failed call goes through logAllowed/logDenied/logFailed so the status-bar
 * signal, the debug log and the audit log stay consistent. Split out of
 * tools.ts (#135); logFailed added by spec 010.
 */

import type {CoreError, CoreRequest, DataType, CoreOpenNotesRequest} from '../types/canonical';
import {isCoreSearchRequest, isCoreOpenNotesRequest, isCoreWriteRequest, isCoreRenameRequest, isCoreGraphRequest, isCoreGraphAuditRequest} from '../types/canonical';
import {createAuditEntry} from '../core/audit-logger';
import type {AuditEntry} from '../core/audit-logger';
import {kadoLog, truncateKeyId} from '../core/logger';
import type {ToolDependencies} from './tool-deps';

/** Tools that mutate the vault — drive the more salient write indicator. */
const MUTATING_TOOLS = new Set(['kado-write', 'kado-delete', 'kado-rename']);

function extractDataType(request: CoreRequest): DataType {
	if (isCoreSearchRequest(request)) return 'note';
	// Graph navigation and the vault-wide graph audit read the link structure of
	// notes — audited as a note read.
	if (isCoreGraphRequest(request) || isCoreGraphAuditRequest(request)) return 'note';
	// 'tags' read operation is audited as a note read (it reads the note body).
	if (request.operation === 'tags') return 'note';
	// Folder delete is authorized and audited as a note operation (folder-policy).
	if (request.operation === 'folder') return 'note';
	return request.operation;
}

export function debugFields(keyId: string, request: CoreRequest): Record<string, unknown> {
	const fields: Record<string, unknown> = {
		key: truncateKeyId(keyId),
		operation: String(('operation' in request ? request.operation : undefined) ?? ''),
	};
	if ('path' in request && request.path !== undefined) fields.path = request.path;
	if ('query' in request && request.query !== undefined) fields.query = request.query;
	return fields;
}

/** Notifies the activity observer, swallowing any error so UI never breaks a tool call. */
function emitActivity(deps: ToolDependencies, tool: string, keyId: string, decision: 'allowed' | 'denied', gate?: string): void {
	if (!deps.onActivity) return;
	try {
		deps.onActivity({tool, keyId, decision, mutating: MUTATING_TOOLS.has(tool), gate});
	} catch {
		// Activity observer must never crash a tool call.
	}
}

/**
 * Debug-log fields naming the request target. Rename has no single `path`, so
 * it reports source and target instead of going through debugFields.
 */
function debugTarget(keyId: string, request: CoreRequest): Record<string, unknown> {
	if (!isCoreRenameRequest(request)) return debugFields(keyId, request);
	return {key: truncateKeyId(keyId), operation: request.operation, source: request.source, target: request.target};
}

type AuditTarget = Pick<AuditEntry, 'operation' | 'dataType' | 'path' | 'query'>;

/**
 * Audit fields naming the request target. Rename: path=source, query=target
 * (auditors derive rename-vs-move from the two folders), dataType=operation.
 */
function auditTarget(request: CoreRequest): AuditTarget {
	if (isCoreRenameRequest(request)) {
		return {operation: request.operation, dataType: request.operation, path: request.source, query: request.target};
	}
	return {
		operation: String(('operation' in request ? request.operation : 'graph-audit') ?? ''),
		dataType: extractDataType(request),
		path: 'path' in request ? request.path : undefined,
		query: 'query' in request ? request.query : undefined,
	};
}

/** Raw thrown value as text for the debug log (may throw on hostile toString). */
function describeCause(cause: unknown): string {
	return String(cause);
}

/** Writes one audit entry when audit logging is configured; never throws. */
async function writeAudit(deps: ToolDependencies, params: Omit<AuditEntry, 'timestamp'>): Promise<void> {
	if (!deps.auditLogger) return;
	try {
		await deps.auditLogger.log(createAuditEntry(params));
	} catch {
		// Audit logging must never crash a tool call — log failure is non-fatal
	}
}

/**
 * Write-mode markers for allowed writes. Partial note write: body is touched,
 * record the mode. Frontmatter write: body is preserved byte-identical, so
 * bodyTouched=false. All other ops (full note write, reads): both absent.
 */
function writeMarkers(request: CoreRequest): Pick<AuditEntry, 'bodyTouched' | 'mode'> {
	if (!isCoreWriteRequest(request)) return {};
	if (request.operation === 'frontmatter') return {bodyTouched: false};
	if (request.operation === 'note' && request.notePartial !== undefined) return {bodyTouched: true, mode: request.notePartial.mode};
	return {};
}

export async function logAllowed(
	tool: string,
	deps: ToolDependencies,
	keyId: string,
	request: CoreRequest | CoreOpenNotesRequest,
	startHrMs: number,
	extra?: {permittedCount?: number},
): Promise<void> {
	emitActivity(deps, tool, keyId, 'allowed');
	const durationMs = Math.max(1, Math.round(performance.now() - startHrMs));
	if (isCoreOpenNotesRequest(request as {kind?: unknown})) {
		const scope = (request as CoreOpenNotesRequest).scope;
		kadoLog(`${tool} allowed`, {key: truncateKeyId(keyId), scope, durationMs});
		await writeAudit(deps, {apiKeyId: truncateKeyId(keyId), operation: 'openNotes', query: scope, decision: 'allowed', durationMs, permittedCount: extra?.permittedCount});
		return;
	}
	const coreReq = request as CoreRequest;
	kadoLog(`${tool} allowed`, {...debugTarget(keyId, coreReq), durationMs});
	await writeAudit(deps, {apiKeyId: truncateKeyId(keyId), ...auditTarget(coreReq), decision: 'allowed', durationMs, ...writeMarkers(coreReq)});
}

export async function logDenied(
	tool: string,
	deps: ToolDependencies,
	keyId: string,
	request: CoreRequest | CoreOpenNotesRequest,
	gate: string | undefined,
): Promise<void> {
	emitActivity(deps, tool, keyId, 'denied', gate);
	if (isCoreOpenNotesRequest(request as {kind?: unknown})) {
		const scope = (request as CoreOpenNotesRequest).scope;
		kadoLog(`${tool} denied`, {key: truncateKeyId(keyId), scope, gate});
		await writeAudit(deps, {apiKeyId: truncateKeyId(keyId), operation: 'openNotes', query: scope, decision: 'denied', gate});
		return;
	}
	const coreReq = request as CoreRequest;
	kadoLog(`${tool} denied`, {...debugTarget(keyId, coreReq), gate});
	await writeAudit(deps, {apiKeyId: truncateKeyId(keyId), ...auditTarget(coreReq), decision: 'denied', gate});
}

/**
 * Records a request that passed the permission checks and then failed
 * (concurrency guard, router CoreError or adapter throw) — spec 010, ADR-3.
 * Writes the one debug line for the failure (with the raw `cause`, when
 * given, for diagnosing INTERNAL_ERROR) and a 'failed' audit entry carrying
 * the code and, on CONFLICT, the reason. Metadata only, no content. Emits no
 * status-bar activity and never throws.
 */
export async function logFailed(
	tool: string,
	deps: ToolDependencies,
	keyId: string,
	request: CoreRequest,
	error: CoreError,
	cause?: unknown,
): Promise<void> {
	const reason = error.code === 'CONFLICT' ? {reason: error.reason} : {};
	try {
		const err = cause === undefined ? {} : {err: describeCause(cause)};
		kadoLog(`${tool} error`, {...debugTarget(keyId, request), code: error.code, ...reason, ...err});
	} catch {
		// An unprintable cause must not turn the failure into a different one.
	}
	await writeAudit(deps, {apiKeyId: truncateKeyId(keyId), ...auditTarget(request), decision: 'failed', code: error.code, ...reason});
}
