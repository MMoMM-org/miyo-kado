/**
 * SettingsBindings — the single read/validate/write/effect path for settings
 * controls (spec 011, ADR-1).
 *
 * Declarative setting controls are addressed by key: a dot path into the
 * config (`server.port`) or a per-key path (`key:<ref>.enabled`, where ref is
 * the key's stable non-secret identity). `set` validates the value, writes it,
 * persists through `host.saveSettings()` (which also applies audit and debug
 * changes live) and then runs the key's side effect. A rejected value throws a
 * user-facing message and leaves the config untouched and unsaved.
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

type KeyField = 'label' | 'enabled' | 'listMode' | 'allowActiveNote' | 'allowOtherNotes';

/** Every control key the settings tab may bind to. */
export type BindingKey = GlobalBindingKey | `key:${string}.${KeyField}`;

interface Binding<T> {
	read(target: T): unknown;
	/** Validates `value` (throws before any mutation), then writes it. */
	write(target: T, value: unknown, host: SettingsHost): void;
	effect?(host: SettingsHost): Promise<void> | void;
}

const MIB = 1024 * 1024;
const BIND_ADDRESSES = ['0.0.0.0', '127.0.0.1'];
const KEY_PATTERN = /^key:([^.]+)\.([A-Za-z]+)$/;

export class SettingsBindings {
	constructor(private readonly host: SettingsHost) {}

	/** Current control value for `key`, or undefined for an unknown key or ref. */
	get(key: BindingKey): unknown {
		return this.resolve(key)?.read();
	}

	/** Validate → write → save → effect. Throws a user-facing message on rejection. */
	async set(key: BindingKey, value: unknown): Promise<void> {
		const resolved = this.resolve(key);
		if (!resolved) throw new Error(`Unknown setting: ${key}`);
		resolved.write(value);
		await this.host.saveSettings();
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

	private bind<T>(binding: Binding<T>, target: T): ResolvedBinding {
		const host = this.host;
		return {
			read: () => binding.read(target),
			write: value => binding.write(target, value, host),
			effect: async () => { await binding.effect?.(host); },
		};
	}
}

interface ResolvedBinding {
	read(): unknown;
	write(value: unknown): void;
	effect(): Promise<void>;
}

function hasOwn(table: object, key: string): boolean {
	return Object.prototype.hasOwnProperty.call(table, key);
}

// ── Value parsing (throws, never mutates) ──

/** Number from a number control or a non-blank text control; NaN otherwise. */
function toNumber(value: unknown): number {
	if (typeof value === 'number') return value;
	if (typeof value === 'string' && value.trim() !== '') return Number(value);
	return Number.NaN;
}

function wholeNumber(value: unknown, min: number, max: number, message: string): number {
	const n = toNumber(value);
	if (!Number.isInteger(n) || n < min || n > max) throw new Error(message);
	return n;
}

function positiveNumber(value: unknown, message: string): number {
	const n = toNumber(value);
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

function listModeFromToggle(value: unknown): ListMode {
	return bool(value, 'Access mode') ? 'whitelist' : 'blacklist';
}

/** Port, connection type and bind address are locked while the server runs. */
function assertStopped(host: SettingsHost, name: string): void {
	if (host.isServerRunning()) throw new Error(`${name} is locked while the server is running`);
}

// ── Binding tables ──

async function applyServerEnabled(host: SettingsHost): Promise<void> {
	const server = host.getConfig().server;
	if (server.enabled) await host.startServer(server);
	else await host.stopServer();
	host.syncServerStatusBar();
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
			const secs = positiveNumber(v, 'Rename timeout must be a number of seconds greater than 0');
			c.renameTimeoutMs = Math.round(secs * 1000);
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
		read: c => c.security.listMode === 'whitelist',
		write: (c, v) => { c.security.listMode = listModeFromToggle(v); },
	},
	'security.allowActiveNote': {
		read: c => c.security.allowActiveNote,
		write: (c, v) => { c.security.allowActiveNote = bool(v, 'Active note'); },
	},
	'security.allowOtherNotes': {
		read: c => c.security.allowOtherNotes,
		write: (c, v) => { c.security.allowOtherNotes = bool(v, 'Other open notes'); },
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
		read: k => k.listMode === 'whitelist',
		write: (k, v) => { k.listMode = listModeFromToggle(v); },
	},
	allowActiveNote: {
		read: k => k.allowActiveNote,
		write: (k, v) => { k.allowActiveNote = bool(v, 'Active note'); },
	},
	allowOtherNotes: {
		read: k => k.allowOtherNotes,
		write: (k, v) => { k.allowOtherNotes = bool(v, 'Other open notes'); },
	},
};
