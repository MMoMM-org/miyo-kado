/**
 * SettingsBindings — the single read/validate/write/effect path for settings
 * controls (spec 011, ADR-1).
 *
 * Declarative setting controls are addressed by key: a dot path into the
 * config (`server.port`) or a per-key path (`key:<ref>.enabled`, where ref is
 * the key's stable non-secret identity). `set` validates the value, writes it,
 * persists through `host.saveSettings()` (which also applies audit and debug
 * changes live) and then runs the key's side effect. A rejected value throws a
 * user-facing message and leaves the config untouched and unsaved; a failed
 * save rolls the in-memory write back (see `set`).
 *
 * Bindings never re-render anything: structural refresh is the settings tab's
 * decision, so typing into a text or number field keeps focus.
 */

import type {ApiKeyConfig, ConnectionType, KadoConfig, ListMode, ServerConfig} from '../types/canonical';

/** What the bindings need from the plugin. Implemented by KadoPlugin in Phase 3. */
export interface SettingsHost {
	getConfig(): KadoConfig;
	/** Persist the config and apply audit/debug settings live. */
	saveSettings(): Promise<void>;
	startServer(server: ServerConfig): Promise<void>;
	stopServer(): Promise<void>;
	isServerRunning(): boolean;
	syncServerStatusBar(): void;
}

type GlobalBindingKey =
	| 'server.enabled' | 'server.connectionType' | 'server.host' | 'server.port'
	| 'server.rateLimitMaxRequests' | 'server.rateLimitWindowSeconds'
	| 'renameWhenLinkUpdateOff' | 'renameTimeoutSeconds'
	| 'audit.enabled' | 'audit.logDirectory' | 'audit.logFileName' | 'audit.maxSizeMb' | 'audit.maxRetainedLogs'
	| 'debugLogging' | 'security.listMode' | 'security.allowActiveNote' | 'security.allowOtherNotes';

export type KeyField = 'label' | 'enabled' | 'listMode' | 'allowActiveNote' | 'allowOtherNotes';

/** Every control key the settings tab may bind to. */
export type BindingKey = GlobalBindingKey | `key:${string}.${KeyField}`;

interface Binding<T extends object> {
	read(target: T): unknown;
	/** Validates `value` (throws before any mutation), then writes it. */
	write(target: T, value: unknown, host: SettingsHost): void;
	effect?(host: SettingsHost): Promise<void> | void;
}

const MIB = 1024 * 1024;
const BIND_ADDRESSES = ['0.0.0.0', '127.0.0.1'];
const KEY_PATTERN = /^key:([^.]+)\.([A-Za-z]+)$/;
/** Text-control numbers: plain decimals only — no hex, exponent, sign or blank. */
const DECIMAL_PATTERN = /^\d+(\.\d+)?$/;
const INTEGER_PATTERN = /^\d+$/;
const ACTIVE_NOTE_LABEL = 'Active note';
const OTHER_NOTES_LABEL = 'Other open notes';

export class SettingsBindings {
	constructor(private readonly host: SettingsHost) {}

	/** Current control value for `key`, or undefined for an unknown key or ref. */
	get(key: BindingKey): unknown {
		return this.resolve(key)?.read();
	}

	/**
	 * The message `set` would reject `value` with, or undefined when it is
	 * accepted. Checks the value only, on a copy: nothing is written or saved.
	 * The running-server lock is left to the control's `disabled` and to `set`,
	 * because Obsidian runs `validate` on mount and a locked control would
	 * otherwise show an error for its own stored value.
	 */
	validate(key: BindingKey, value: unknown): string | undefined {
		const resolved = this.resolve(key);
		if (!resolved) return `Unknown setting: ${key}`;
		try {
			resolved.check(value);
			return undefined;
		} catch (error) {
			return error instanceof Error ? error.message : String(error);
		}
	}

	/**
	 * Validate → write → save → effect. Throws a user-facing message on rejection.
	 *
	 * Failure policy: validation throws before any mutation. If `saveSettings`
	 * rejects, the binding's target (config or API key) is restored in place to
	 * its pre-write state — object identities the host holds stay the same — no
	 * effect runs, and the save error is rethrown. An effect that throws
	 * propagates after the save; the saved value stays.
	 */
	async set(key: BindingKey, value: unknown): Promise<void> {
		const resolved = this.resolve(key);
		if (!resolved) throw new Error(`Unknown setting: ${key}`);
		const rollback = resolved.restorePoint();
		resolved.write(value);
		try {
			await this.host.saveSettings();
		} catch (error) {
			rollback();
			throw error;
		}
		await resolved.effect();
	}

	/** Binds the key's table entry to its target (config or the API key with that ref). */
	private resolve(key: string): ResolvedBinding | undefined {
		const config = this.host.getConfig();
		if (hasOwn(GLOBAL_BINDINGS, key)) return this.bind(GLOBAL_BINDINGS[key as GlobalBindingKey], config);
		const match = KEY_PATTERN.exec(key);
		const field = match?.[2];
		if (!match || field === undefined || !hasOwn(KEY_BINDINGS, field)) return undefined;
		const apiKey = config.apiKeys.find(k => k.ref === match[1]);
		return apiKey ? this.bind(KEY_BINDINGS[field as KeyField], apiKey) : undefined;
	}

	private bind<T extends object>(binding: Binding<T>, target: T): ResolvedBinding {
		const host = this.host;
		return {
			read: () => binding.read(target),
			restorePoint: () => {
				const saved = structuredClone(target);
				return () => restoreInPlace(target, saved);
			},
			write: value => binding.write(target, value, host),
			check: value => binding.write(structuredClone(target), value, stoppedView(host)),
			effect: async () => { await binding.effect?.(host); },
		};
	}
}

interface ResolvedBinding {
	read(): unknown;
	/** Snapshots the target; the returned function restores it in place. */
	restorePoint(): () => void;
	write(value: unknown): void;
	/** Runs the write's validation against a throwaway copy of the target. */
	check(value: unknown): void;
	effect(): Promise<void>;
}

/**
 * The host as seen by `validate`: the server lock never applies to a value
 * check, and every side-effecting method is a no-op so validation can never
 * save, start or stop anything.
 */
function stoppedView(host: SettingsHost): SettingsHost {
	return {
		getConfig: () => host.getConfig(),
		saveSettings: async () => {},
		startServer: async () => {},
		stopServer: async () => {},
		isServerRunning: () => false,
		syncServerStatusBar: () => {},
	};
}

function hasOwn(table: object, key: string): boolean {
	return Object.prototype.hasOwnProperty.call(table, key);
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

/** Copies `saved` back into `target`, recursing into nested objects so their identity survives. */
function restoreInPlace(target: object, saved: object): void {
	const live = target as Record<string, unknown>;
	const snapshot = saved as Record<string, unknown>;
	for (const key of Object.keys(live)) {
		if (!hasOwn(snapshot, key)) delete live[key];
	}
	for (const [key, value] of Object.entries(snapshot)) {
		const current = live[key];
		if (isObject(current) && isObject(value)) restoreInPlace(current, value);
		else live[key] = value;
	}
}

// ── Value parsing (throws, never mutates) ──

/** Number from a number control, or from a text control matching `pattern`; NaN otherwise. */
function toNumber(value: unknown, pattern: RegExp): number {
	if (typeof value === 'number') return value;
	if (typeof value === 'string' && pattern.test(value.trim())) return Number(value.trim());
	return Number.NaN;
}

function wholeNumber(value: unknown, min: number, max: number, message: string): number {
	const n = toNumber(value, INTEGER_PATTERN);
	if (!Number.isInteger(n) || n < min || n > max) throw new Error(message);
	return n;
}

function positiveNumber(value: unknown, message: string): number {
	const n = toNumber(value, DECIMAL_PATTERN);
	if (!Number.isFinite(n) || n <= 0) throw new Error(message);
	return n;
}

function bool(value: unknown, name: string): boolean {
	if (typeof value !== 'boolean') throw new Error(`${name} must be on or off`);
	return value;
}

function text(value: unknown, name: string): string {
	if (typeof value !== 'string') throw new Error(`${name} must be text`);
	return value;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], name: string): T {
	if (!allowed.includes(value as T)) throw new Error(`${name} must be one of: ${allowed.join(', ')}`);
	return value as T;
}

function logDirectory(value: unknown): string {
	const dir = text(value, 'Log directory');
	if (dir.includes('..') || dir.startsWith('/')) {
		throw new Error('Invalid path: must be vault-relative, no ".." allowed');
	}
	return dir;
}

/** The Access mode dropdown value: exactly 'whitelist' or 'blacklist' (no booleans). */
function listMode(value: unknown): ListMode {
	return oneOf<ListMode>(value, ['whitelist', 'blacklist'], 'Access mode');
}

/** Port, connection type and bind address are locked while the server runs. */
function assertStopped(host: SettingsHost, name: string): void {
	if (host.isServerRunning()) throw new Error(`${name} is locked while the server is running`);
}

// ── Binding tables ──

/** The status bar is synced even when start/stop throws; the error still propagates. */
async function applyServerEnabled(host: SettingsHost): Promise<void> {
	const server = host.getConfig().server;
	try {
		if (server.enabled) await host.startServer(server);
		else await host.stopServer();
	} finally {
		host.syncServerStatusBar();
	}
}

const GLOBAL_BINDINGS: Record<GlobalBindingKey, Binding<KadoConfig>> = {
	'server.enabled': {
		read: c => c.server.enabled,
		write: (c, v) => { c.server.enabled = bool(v, 'Enable'); },
		effect: applyServerEnabled,
	},
	'server.connectionType': {
		read: c => c.server.connectionType,
		write: (c, v, host) => {
			const type = oneOf<ConnectionType>(v, ['local', 'public'], 'Connection type');
			assertStopped(host, 'Connection type');
			c.server.connectionType = type;
			if (type === 'local') c.server.host = '127.0.0.1';
		},
	},
	'server.host': {
		read: c => c.server.host,
		write: (c, v, host) => {
			const address = oneOf(v, BIND_ADDRESSES, 'Bind address');
			assertStopped(host, 'Bind address');
			if (address === '0.0.0.0' && c.server.connectionType === 'local') {
				throw new Error('Bind address 0.0.0.0 needs a public connection: switch the connection type to public first');
			}
			c.server.host = address;
		},
	},
	'server.port': {
		read: c => c.server.port,
		write: (c, v, host) => {
			const port = wholeNumber(v, 1, 65535, 'Port must be a whole number from 1 to 65535');
			assertStopped(host, 'Port');
			c.server.port = port;
		},
	},
	'server.rateLimitMaxRequests': {
		read: c => c.server.rateLimitMaxRequests,
		write: (c, v) => {
			c.server.rateLimitMaxRequests = wholeNumber(v, 0, Infinity, 'Rate limit must be a whole number, 0 or more');
		},
	},
	'server.rateLimitWindowSeconds': {
		read: c => c.server.rateLimitWindowSeconds,
		write: (c, v) => {
			c.server.rateLimitWindowSeconds = wholeNumber(v, 1, Infinity, 'Rate limit window must be a whole number of seconds, at least 1');
		},
	},
	renameWhenLinkUpdateOff: {
		read: c => c.renameWhenLinkUpdateOff,
		write: (c, v) => {
			const on = bool(v, 'Rename opt-in');
			c.renameWhenLinkUpdateOff = on;
			// Turning it on is the confirmed answer to the rename-risk warning.
			if (on) c.renameWarningAcknowledged = true;
		},
	},
	renameTimeoutSeconds: {
		read: c => Math.round(c.renameTimeoutMs / 1000),
		write: (c, v) => {
			const message = 'Rename timeout must be a number of seconds greater than 0';
			const ms = Math.round(positiveNumber(v, message) * 1000);
			if (ms < 1) throw new Error(message);
			c.renameTimeoutMs = ms;
		},
	},
	'audit.enabled': {
		read: c => c.audit.enabled,
		write: (c, v) => { c.audit.enabled = bool(v, 'Audit logging'); },
	},
	'audit.logDirectory': {
		read: c => c.audit.logDirectory,
		write: (c, v) => { c.audit.logDirectory = logDirectory(v); },
	},
	'audit.logFileName': {
		read: c => c.audit.logFileName,
		write: (c, v) => { c.audit.logFileName = text(v, 'Log filename'); },
	},
	'audit.maxSizeMb': {
		read: c => Math.round(c.audit.maxSizeBytes / MIB),
		write: (c, v) => {
			c.audit.maxSizeBytes = positiveNumber(v, 'Max log size must be a number of megabytes greater than 0') * MIB;
		},
	},
	'audit.maxRetainedLogs': {
		read: c => c.audit.maxRetainedLogs,
		write: (c, v) => {
			c.audit.maxRetainedLogs = wholeNumber(v, 1, Infinity, 'Max retained logs must be a whole number, at least 1');
		},
	},
	debugLogging: {
		read: c => c.debugLogging,
		write: (c, v) => { c.debugLogging = bool(v, 'Debug logging'); },
	},
	'security.listMode': {
		read: c => c.security.listMode,
		write: (c, v) => { c.security.listMode = listMode(v); },
	},
	'security.allowActiveNote': {
		read: c => c.security.allowActiveNote,
		write: (c, v) => { c.security.allowActiveNote = bool(v, ACTIVE_NOTE_LABEL); },
	},
	'security.allowOtherNotes': {
		read: c => c.security.allowOtherNotes,
		write: (c, v) => { c.security.allowOtherNotes = bool(v, OTHER_NOTES_LABEL); },
	},
};

const KEY_BINDINGS: Record<KeyField, Binding<ApiKeyConfig>> = {
	label: {
		read: k => k.label,
		write: (k, v) => { k.label = text(v, 'Key name'); },
	},
	enabled: {
		read: k => k.enabled,
		write: (k, v) => { k.enabled = bool(v, 'Enabled'); },
		effect: host => host.syncServerStatusBar(),
	},
	listMode: {
		read: k => k.listMode,
		write: (k, v) => { k.listMode = listMode(v); },
	},
	allowActiveNote: {
		read: k => k.allowActiveNote,
		write: (k, v) => { k.allowActiveNote = bool(v, ACTIVE_NOTE_LABEL); },
	},
	allowOtherNotes: {
		read: k => k.allowOtherNotes,
		write: (k, v) => { k.allowOtherNotes = bool(v, OTHER_NOTES_LABEL); },
	},
};
