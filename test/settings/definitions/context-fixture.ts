/**
 * Test fixture for the declarative settings builders (spec 011, Phase 2):
 * a DefinitionContext wired to a recording fake SettingsHost and the real
 * SettingsBindings, so builder tests can drive rows and assert the exact
 * effects (saves, server start/stop, status bar sync, key creation, update,
 * reopening the settings, notices) in order.
 */

import {vi} from 'vitest';
import type {App, PluginManifest} from 'obsidian';
import {App as MockApp} from '../../__mocks__/obsidian';
import {SettingsBindings, type SettingsHost} from '../../../src/settings/bindings';
import {ConfigManager} from '../../../src/core/config-manager';
import type {DefinitionContext, JsonFileIo} from '../../../src/settings/definitions/context';
import type {KadoConfig, ServerConfig} from '../../../src/types/canonical';
import {defaultConfig} from '../helpers';

export interface FakeHost extends SettingsHost {
	config: KadoConfig;
	running: boolean;
	startedWith: ServerConfig | null;
}

export interface ContextFixture {
	ctx: DefinitionContext;
	host: FakeHost;
	app: MockApp;
	/** Ordered log of every host/context side effect. */
	calls: string[];
	notices: string[];
	/** Mutable inputs the context reads lazily. */
	state: {alwaysUpdateLinks: boolean};
	files: {
		downloads: {filename: string; contents: string}[];
		/** Text the next pickJsonFile call delivers; undefined → the user cancels. */
		nextPick: string | undefined;
	};
}

export function makeManifest(overrides: Partial<PluginManifest> = {}): PluginManifest {
	return {
		id: 'miyo-kado',
		name: 'Kado',
		version: '1.2.3',
		minAppVersion: '1.14.0',
		description: 'test',
		author: 'Marcus Breiden <marcus@breiden.net>',
		...overrides,
	} as PluginManifest;
}

function fakeHost(calls: string[]): FakeHost {
	const host: FakeHost = {
		config: defaultConfig(),
		running: false,
		startedWith: null,
		getConfig: () => host.config,
		saveSettings: async () => { calls.push('saveSettings'); },
		startServer: async (server) => {
			calls.push('startServer');
			host.startedWith = server;
			host.running = true;
		},
		stopServer: async () => {
			calls.push('stopServer');
			host.running = false;
		},
		isServerRunning: () => host.running,
		syncServerStatusBar: () => { calls.push('syncServerStatusBar'); },
	};
	return host;
}

export function makeContext(): ContextFixture {
	const calls: string[] = [];
	const notices: string[] = [];
	const state = {alwaysUpdateLinks: false};
	const host = fakeHost(calls);
	const app = new MockApp();
	const fileLog: ContextFixture['files'] = {downloads: [], nextPick: undefined};
	const files: JsonFileIo = {
		downloadJson: (_host, filename, contents) => {
			calls.push('downloadJson');
			fileLog.downloads.push({filename, contents});
		},
		pickJsonFile: (onRead) => {
			calls.push('pickJsonFile');
			if (fileLog.nextPick !== undefined) onRead(fileLog.nextPick);
		},
	};
	const ctx: DefinitionContext = {
		app: app as unknown as App,
		manifest: makeManifest(),
		host,
		bindings: new SettingsBindings(host),
		replaceConfig: vi.fn((config: KadoConfig) => {
			calls.push('replaceConfig');
			host.config = config;
		}),
		createApiKey: (label: string) => {
			calls.push('createApiKey');
			// The real ConfigManager path, on the fixture's live config.
			const manager = new ConfigManager(async () => null, async () => {});
			manager.replaceConfig(host.config);
			return manager.generateApiKey(label);
		},
		alwaysUpdateLinks: () => state.alwaysUpdateLinks,
		update: vi.fn(() => { calls.push('update'); }),
		refreshDomState: vi.fn(() => { calls.push('refreshDomState'); }),
		openSettings: vi.fn(() => { calls.push('openSettings'); }),
		notice: (message: string) => {
			calls.push('notice');
			notices.push(message);
		},
		files,
	};
	return {ctx, host, app, calls, notices, state, files: fileLog};
}

/** Lets pending promise chains (modal confirm → set → save) settle. */
export async function flush(): Promise<void> {
	for (let i = 0; i < 10; i++) await Promise.resolve();
}
