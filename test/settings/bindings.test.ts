/**
 * Tests for SettingsBindings (spec 011, T1.4) — the single read/validate/write/
 * effect path behind the declarative settings controls.
 *
 * Uses a fake SettingsHost that records every call, so each test can assert
 * the exact effects of a write (save, server start/stop, status bar sync) and
 * that nothing else — in particular no re-render — happens.
 */

import {describe, it, expect, beforeEach} from 'vitest';
import {SettingsBindings, type BindingKey, type KeyField, type SettingsHost} from '../../src/settings/bindings';
import type {KadoConfig, ServerConfig} from '../../src/types/canonical';
import {defaultConfig, makeApiKey} from './helpers';
import {TEST_KEY_REF} from '../helpers/key-ref';

const MIB = 1024 * 1024;
const KEY = (field: KeyField): BindingKey => `key:${TEST_KEY_REF}.${field}`;

interface FakeHost extends SettingsHost {
	config: KadoConfig;
	calls: string[];
	running: boolean;
	startedWith: ServerConfig | null;
}

function fakeHost(): FakeHost {
	const config = defaultConfig();
	config.apiKeys.push(makeApiKey());
	const host: FakeHost = {
		config,
		calls: [],
		running: false,
		startedWith: null,
		getConfig: () => host.config,
		saveSettings: async () => { host.calls.push('saveSettings'); },
		startServer: async (server) => {
			host.calls.push('startServer');
			host.startedWith = server;
			host.running = true;
		},
		stopServer: async () => {
			host.calls.push('stopServer');
			host.running = false;
		},
		isServerRunning: () => host.running,
		syncServerStatusBar: () => { host.calls.push('syncServerStatusBar'); },
	};
	return host;
}

let host: FakeHost;
let bindings: SettingsBindings;

beforeEach(() => {
	host = fakeHost();
	bindings = new SettingsBindings(host);
});

describe('SettingsBindings.get — reads the right field', () => {
	it.each<[BindingKey, (c: KadoConfig) => void, unknown]>([
		['server.enabled', (c) => { c.server.enabled = true; }, true],
		['server.connectionType', (c) => { c.server.connectionType = 'public'; }, 'public'],
		['server.host', (c) => { c.server.host = '0.0.0.0'; }, '0.0.0.0'],
		['server.port', (c) => { c.server.port = 4242; }, 4242],
		['server.rateLimitMaxRequests', (c) => { c.server.rateLimitMaxRequests = 7; }, 7],
		['server.rateLimitWindowSeconds', (c) => { c.server.rateLimitWindowSeconds = 9; }, 9],
		['renameWhenLinkUpdateOff', (c) => { c.renameWhenLinkUpdateOff = true; }, true],
		['audit.enabled', (c) => { c.audit.enabled = false; }, false],
		['audit.logDirectory', (c) => { c.audit.logDirectory = 'Meta/logs'; }, 'Meta/logs'],
		['audit.logFileName', (c) => { c.audit.logFileName = 'a.log'; }, 'a.log'],
		['audit.maxRetainedLogs', (c) => { c.audit.maxRetainedLogs = 5; }, 5],
		['debugLogging', (c) => { c.debugLogging = true; }, true],
		['security.allowActiveNote', (c) => { c.security.allowActiveNote = true; }, true],
		['security.allowOtherNotes', (c) => { c.security.allowOtherNotes = true; }, true],
	])('%s', (key, arrange, expected) => {
		arrange(host.config);
		expect(bindings.get(key)).toBe(expected);
	});

	it('converts renameTimeoutMs to whole seconds', () => {
		host.config.renameTimeoutMs = 45_400;
		expect(bindings.get('renameTimeoutSeconds')).toBe(45);
	});

	it('converts audit.maxSizeBytes to whole megabytes', () => {
		host.config.audit.maxSizeBytes = 25 * MIB;
		expect(bindings.get('audit.maxSizeMb')).toBe(25);
	});

	it('reads security.listMode as the list mode itself', () => {
		expect(bindings.get('security.listMode')).toBe('whitelist');
		host.config.security.listMode = 'blacklist';
		expect(bindings.get('security.listMode')).toBe('blacklist');
	});

	it.each<[KeyField, unknown]>([
		['label', 'Test Key'],
		['enabled', true],
		['listMode', 'whitelist'],
		['allowActiveNote', false],
		['allowOtherNotes', false],
	])('reads key:<ref>.%s from the key with that ref', (field, expected) => {
		expect(bindings.get(KEY(field))).toBe(expected);
	});

	it('reads a key listMode of blacklist as blacklist', () => {
		host.config.apiKeys[0]!.listMode = 'blacklist';
		expect(bindings.get(KEY('listMode'))).toBe('blacklist');
	});

	it('returns undefined for an unknown key or an unknown ref', () => {
		expect(bindings.get('server.nope' as BindingKey)).toBeUndefined();
		expect(bindings.get('key:k_unknownref00.label' as BindingKey)).toBeUndefined();
		expect(bindings.get(`key:${TEST_KEY_REF}.secret` as BindingKey)).toBeUndefined();
	});
});

describe('SettingsBindings.set — writes with conversions', () => {
	it('stores renameTimeoutSeconds as rounded milliseconds', async () => {
		await bindings.set('renameTimeoutSeconds', 2.5);
		expect(host.config.renameTimeoutMs).toBe(2500);
	});

	it('stores audit.maxSizeMb as bytes', async () => {
		await bindings.set('audit.maxSizeMb', 4);
		expect(host.config.audit.maxSizeBytes).toBe(4 * MIB);
	});

	it('accepts numeric strings from text controls', async () => {
		await bindings.set('server.port', '8080');
		expect(host.config.server.port).toBe(8080);
	});

	it('stores the security.listMode dropdown value as is', async () => {
		await bindings.set('security.listMode', 'blacklist');
		expect(host.config.security.listMode).toBe('blacklist');
		await bindings.set('security.listMode', 'whitelist');
		expect(host.config.security.listMode).toBe('whitelist');
	});

	it('stores the key listMode dropdown value as is', async () => {
		await bindings.set(KEY('listMode'), 'blacklist');
		expect(host.config.apiKeys[0]!.listMode).toBe('blacklist');
	});

	it.each<[BindingKey, unknown]>([
		['security.listMode', true],
		['security.listMode', false],
		['security.listMode', 'Whitelist'],
		['security.listMode', ''],
		['security.listMode', undefined],
		[KEY('listMode'), true],
		[KEY('listMode'), 'graylist'],
	])('rejects %s = %j, unchanged and unsaved', async (key, value) => {
		const message = 'Access mode must be one of: whitelist, blacklist';
		expect(bindings.validate(key, value)).toBe(message);
		await expect(bindings.set(key, value)).rejects.toThrow(message);
		expect(host.config.security.listMode).toBe('whitelist');
		expect(host.config.apiKeys[0]!.listMode).toBe('whitelist');
		expect(host.calls).toEqual([]);
	});

	it('writes key label and open-note flags on the key with that ref', async () => {
		await bindings.set(KEY('label'), 'Renamed');
		await bindings.set(KEY('allowActiveNote'), true);
		await bindings.set(KEY('allowOtherNotes'), true);
		const key = host.config.apiKeys[0]!;
		expect([key.label, key.allowActiveNote, key.allowOtherNotes]).toEqual(['Renamed', true, true]);
	});

	it('turning the rename opt-in on also records the warning as acknowledged', async () => {
		await bindings.set('renameWhenLinkUpdateOff', true);
		expect(host.config.renameWhenLinkUpdateOff).toBe(true);
		expect(host.config.renameWarningAcknowledged).toBe(true);
	});

	it('turning the rename opt-in off leaves the acknowledgement alone', async () => {
		host.config.renameWhenLinkUpdateOff = true;
		host.config.renameWarningAcknowledged = true;
		await bindings.set('renameWhenLinkUpdateOff', false);
		expect(host.config.renameWhenLinkUpdateOff).toBe(false);
		expect(host.config.renameWarningAcknowledged).toBe(true);
	});
});

describe('SettingsBindings.set — validation rejects and leaves config unchanged', () => {
	it.each<[BindingKey, unknown]>([
		['server.port', 0],
		['server.port', 65536],
		['server.port', 70000],
		['server.port', 80.5],
		['server.port', ''],
		['server.port', 'abc'],
		['server.rateLimitMaxRequests', -1],
		['server.rateLimitMaxRequests', 1.5],
		['server.rateLimitMaxRequests', ''],
		['server.rateLimitWindowSeconds', 0],
		['server.rateLimitWindowSeconds', 2.5],
		['server.port', '0x10'],
		['server.port', '1e3'],
		['server.port', '  '],
		['server.port', '80.0'],
		['server.port', '-1'],
		['server.rateLimitMaxRequests', '1e1'],
		['renameTimeoutSeconds', '0x10'],
		['renameTimeoutSeconds', '1e3'],
		['renameTimeoutSeconds', ' '],
		['audit.maxSizeMb', '0x10'],
		['audit.maxSizeMb', '2e0'],
		['renameTimeoutSeconds', 0],
		['renameTimeoutSeconds', 0.0004],
		['renameTimeoutSeconds', '0.0004'],
		['renameTimeoutSeconds', -3],
		['renameTimeoutSeconds', Number.POSITIVE_INFINITY],
		['audit.maxSizeMb', 0],
		['audit.maxSizeMb', Number.NaN],
		['audit.maxRetainedLogs', 0],
		['audit.maxRetainedLogs', 1.5],
		['audit.logDirectory', '../outside'],
		['audit.logDirectory', 'logs/../..'],
		['audit.logDirectory', '/abs/logs'],
		['server.connectionType', 'remote'],
		['server.host', '10.0.0.1'],
		['server.enabled', 'yes'],
		['audit.enabled', 1],
		['audit.logFileName', 42],
		[KEY('label'), null],
		[KEY('enabled'), 'true'],
	])('%s = %j', async (key, value) => {
		const before = structuredClone(host.config);
		await expect(bindings.set(key, value)).rejects.toThrow(/\S/);
		expect(host.config).toEqual(before);
		expect(host.calls).toEqual([]);
	});

	it('accepts the boundaries', async () => {
		await bindings.set('server.port', 1);
		await bindings.set('server.port', 65535);
		await bindings.set('server.rateLimitMaxRequests', 0);
		await bindings.set('server.rateLimitWindowSeconds', 1);
		await bindings.set('audit.maxRetainedLogs', 1);
		const {server, audit} = host.config;
		expect([server.port, server.rateLimitMaxRequests, server.rateLimitWindowSeconds, audit.maxRetainedLogs])
			.toEqual([65535, 0, 1, 1]);
	});

	it('names the rule in the port message', async () => {
		await expect(bindings.set('server.port', 70000)).rejects.toThrow(/1.*65535/);
	});

	it('keeps the existing log directory message', async () => {
		await expect(bindings.set('audit.logDirectory', '../x'))
			.rejects.toThrow('Invalid path: must be vault-relative, no ".." allowed');
	});

	it.each<BindingKey>(['server.port', 'server.connectionType', 'server.host'])(
		'refuses %s while the server is running',
		async (key) => {
			host.running = true;
			const value = key === 'server.port' ? 4000 : key === 'server.host' ? '0.0.0.0' : 'public';
			const before = structuredClone(host.config);
			await expect(bindings.set(key, value)).rejects.toThrow(/running/);
			expect(host.config).toEqual(before);
			expect(host.calls).toEqual([]);
		},
	);
});

describe('SettingsBindings.set — unknown keys and refs', () => {
	it.each<string>([
		'server.nope',
		'renameTimeoutMs',
		'key:k_unknownref00.label',
		`key:${TEST_KEY_REF}.id`,
		`key:${TEST_KEY_REF}.ref`,
		`key:${TEST_KEY_REF}`,
	])('%s → throws, no write, no save', async (key) => {
		const before = structuredClone(host.config);
		await expect(bindings.set(key as BindingKey, 'x')).rejects.toThrow(/\S/);
		expect(host.config).toEqual(before);
		expect(host.calls).toEqual([]);
	});
});

describe('SettingsBindings.set — effects', () => {
	it('server.enabled on → save, start with the server config, sync status bar', async () => {
		await bindings.set('server.enabled', true);
		expect(host.config.server.enabled).toBe(true);
		expect(host.calls).toEqual(['saveSettings', 'startServer', 'syncServerStatusBar']);
		expect(host.startedWith).toBe(host.config.server);
	});

	it('server.enabled off → save, stop, sync status bar', async () => {
		host.config.server.enabled = true;
		host.running = true;
		await bindings.set('server.enabled', false);
		expect(host.config.server.enabled).toBe(false);
		expect(host.calls).toEqual(['saveSettings', 'stopServer', 'syncServerStatusBar']);
	});

	it('connectionType local forces host 127.0.0.1', async () => {
		host.config.server.connectionType = 'public';
		host.config.server.host = '0.0.0.0';
		await bindings.set('server.connectionType', 'local');
		expect(host.config.server).toMatchObject({connectionType: 'local', host: '127.0.0.1'});
		expect(host.calls).toEqual(['saveSettings']);
	});

	it('connectionType public keeps the host', async () => {
		await bindings.set('server.connectionType', 'public');
		expect(host.config.server).toMatchObject({connectionType: 'public', host: '127.0.0.1'});
	});

	it('key:<ref>.enabled → save + status bar sync', async () => {
		await bindings.set(KEY('enabled'), false);
		expect(host.config.apiKeys[0]!.enabled).toBe(false);
		expect(host.calls).toEqual(['saveSettings', 'syncServerStatusBar']);
	});

	// Every text/number control is in this table: a write must only save — no
	// server restart, no status-bar sync, nothing else the host could re-render.
	it.each<[BindingKey, unknown]>([
		['server.port', '8081'],
		['server.rateLimitMaxRequests', '30'],
		['server.rateLimitWindowSeconds', '6'],
		['renameTimeoutSeconds', '90'],
		['audit.logDirectory', 'Meta'],
		['audit.logFileName', 'x.log'],
		['audit.maxSizeMb', '3'],
		['audit.maxRetainedLogs', '2'],
		[KEY('label'), 'Claude'],
		['audit.enabled', false],
		['audit.maxSizeMb', 2],
		['audit.maxRetainedLogs', 4],
		['debugLogging', true],
		['server.rateLimitMaxRequests', 50],
		['server.rateLimitWindowSeconds', 10],
		['security.listMode', 'blacklist'],
		['security.allowActiveNote', true],
		['security.allowOtherNotes', true],
		['renameWhenLinkUpdateOff', true],
		['renameTimeoutSeconds', 30],
		[KEY('listMode'), 'blacklist'],
		[KEY('allowActiveNote'), true],
		[KEY('allowOtherNotes'), true],
	])('%s = %j → saveSettings is the only host effect', async (key, value) => {
		await bindings.set(key, value);
		expect(host.calls).toEqual(['saveSettings']);
	});
});

describe('SettingsBindings.set — server lock and bind address rules', () => {
	it('refuses connectionType local while the server runs and leaves the host untouched', async () => {
		host.running = true;
		host.config.server.connectionType = 'public';
		host.config.server.host = '0.0.0.0';
		const before = structuredClone(host.config);
		await expect(bindings.set('server.connectionType', 'local')).rejects.toThrow(/running/);
		expect(host.config).toEqual(before);
		expect(host.calls).toEqual([]);
	});

	it('refuses bind address 0.0.0.0 while the connection type is local', async () => {
		const before = structuredClone(host.config);
		await expect(bindings.set('server.host', '0.0.0.0')).rejects.toThrow(/connection type to public/i);
		expect(host.config).toEqual(before);
		expect(host.calls).toEqual([]);
	});

	it('accepts bind address 0.0.0.0 when the connection type is public', async () => {
		host.config.server.connectionType = 'public';
		await bindings.set('server.host', '0.0.0.0');
		expect(host.config.server.host).toBe('0.0.0.0');
	});
});

describe('SettingsBindings.set — renameTimeoutSeconds rounding', () => {
	it('rejects a value that rounds to 0 ms with the "greater than 0" message', async () => {
		await expect(bindings.set('renameTimeoutSeconds', 0.0004)).rejects.toThrow(/greater than 0/);
		expect(host.calls).toEqual([]);
	});

	it('accepts the smallest value that rounds to 1 ms', async () => {
		await bindings.set('renameTimeoutSeconds', 0.001);
		expect(host.config.renameTimeoutMs).toBe(1);
	});

	it('accepts a plain decimal string', async () => {
		await bindings.set('renameTimeoutSeconds', ' 2.5 ');
		expect(host.config.renameTimeoutMs).toBe(2500);
	});
});

describe('SettingsBindings.set — failure paths', () => {
	function rejectSave(): void {
		host.saveSettings = async () => {
			host.calls.push('saveSettings');
			throw new Error('disk full');
		};
	}

	it('saveSettings rejects → rethrows, restores the config in place, runs no effect', async () => {
		rejectSave();
		const config = host.config;
		const server = host.config.server;
		const before = structuredClone(host.config);
		await expect(bindings.set('server.enabled', true)).rejects.toThrow('disk full');
		expect(host.config).toEqual(before);
		expect(host.config).toBe(config);
		expect(host.config.server).toBe(server);
		expect(host.calls).toEqual(['saveSettings']);
	});

	it('saveSettings rejects → rolls back multi-field writes', async () => {
		rejectSave();
		host.config.server.connectionType = 'public';
		host.config.server.host = '0.0.0.0';
		const before = structuredClone(host.config);
		await expect(bindings.set('server.connectionType', 'local')).rejects.toThrow('disk full');
		expect(host.config).toEqual(before);
	});

	it('saveSettings rejects → rolls back a per-key write in place', async () => {
		rejectSave();
		const key = host.config.apiKeys[0]!;
		const before = structuredClone(host.config);
		await expect(bindings.set(KEY('enabled'), false)).rejects.toThrow('disk full');
		expect(host.config).toEqual(before);
		expect(host.config.apiKeys[0]).toBe(key);
		expect(host.calls).toEqual(['saveSettings']);
	});

	it('startServer rejects → status bar still synced, error propagates', async () => {
		host.startServer = async () => {
			host.calls.push('startServer');
			throw new Error('port in use');
		};
		await expect(bindings.set('server.enabled', true)).rejects.toThrow('port in use');
		expect(host.calls).toEqual(['saveSettings', 'startServer', 'syncServerStatusBar']);
	});

	it('stopServer rejects → status bar still synced, error propagates', async () => {
		host.config.server.enabled = true;
		host.running = true;
		host.stopServer = async () => {
			host.calls.push('stopServer');
			throw new Error('stop failed');
		};
		await expect(bindings.set('server.enabled', false)).rejects.toThrow('stop failed');
		expect(host.calls).toEqual(['saveSettings', 'stopServer', 'syncServerStatusBar']);
	});
});

describe('SettingsBindings.validate — value check for control validate hooks', () => {
	it('returns the set() rejection message without mutating or saving', () => {
		const before = structuredClone(host.config);
		expect(bindings.validate('server.port', 70000)).toBe('Port must be a whole number from 1 to 65535');
		expect(bindings.validate('audit.logDirectory', '../x')).toMatch(/vault-relative/);
		expect(host.config).toEqual(before);
		expect(host.calls).toEqual([]);
	});

	it('returns undefined for an accepted value and leaves the config untouched', () => {
		expect(bindings.validate('server.port', 8080)).toBeUndefined();
		expect(host.config.server.port).toBe(23026);
	});

	it('checks the value only: the running-server lock is not a validation error', () => {
		host.running = true;
		expect(bindings.validate('server.port', 23026)).toBeUndefined();
		expect(bindings.validate('server.port', 0)).toMatch(/1 to 65535/);
	});

	it('never causes a host side effect, for any key or value', () => {
		const keys: BindingKey[] = [
			'server.enabled', 'server.connectionType', 'server.host', 'server.port',
			'server.rateLimitMaxRequests', 'server.rateLimitWindowSeconds',
			'renameWhenLinkUpdateOff', 'renameTimeoutSeconds',
			'audit.enabled', 'audit.logDirectory', 'audit.logFileName', 'audit.maxSizeMb', 'audit.maxRetainedLogs',
			'debugLogging', 'security.listMode', 'security.allowActiveNote', 'security.allowOtherNotes',
			KEY('label'), KEY('enabled'), KEY('listMode'), KEY('allowActiveNote'), KEY('allowOtherNotes'),
		];
		const values: unknown[] = [true, false, 1, 0, 'x', 'local', 'public', '0.0.0.0', 'whitelist', 'blacklist', undefined];
		for (const running of [false, true]) {
			host.running = running;
			for (const key of keys) for (const value of values) bindings.validate(key, value);
		}
		expect(host.calls).toEqual([]);
	});

	it('reports an unknown key', () => {
		expect(bindings.validate('key:k_missing00000.enabled' as BindingKey, true)).toBe('Unknown setting: key:k_missing00000.enabled');
	});
});
