/**
 * Behavioral tests for KadoPlugin (plugin entry point).
 * Tests plugin lifecycle and settings persistence through the public API.
 */

import {describe, it, expect, vi, beforeEach} from 'vitest';
import KadoPlugin from '../src/main';
import {App, Plugin, TEST_PLUGIN_MANIFEST, addIcon, asApp} from './__mocks__/obsidian';
import {createDefaultConfig} from '../src/types/canonical';
import {KadoSettingsTab} from '../src/settings/SettingsTab';
import {StatusBar} from '../src/ui/StatusBar';

// ---------------------------------------------------------------------------
// Mock MCP server — prevents real HTTP binding in unit tests.
// We test wiring (was it created, was start called) not actual networking.
// ---------------------------------------------------------------------------

const mockMcpStart = vi.fn(async () => {});
const mockMcpStop = vi.fn(async () => {});
const mockIsRunning = vi.fn(() => false);

// `function` (not an arrow): vitest 4 mocks are only constructible with `new`
// when their implementation is a regular function.
vi.mock('../src/mcp/server', () => ({
	KadoMcpServer: vi.fn().mockImplementation(function () {
		return {
			start: mockMcpStart,
			stop: mockMcpStop,
			isRunning: mockIsRunning,
		};
	}),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const getMockPlugin = (): KadoPlugin => new KadoPlugin(asApp(new App()), TEST_PLUGIN_MANIFEST);

/** The settings tab handed to addSettingTab during onload. */
const registeredTab = (plugin: KadoPlugin): KadoSettingsTab =>
	vi.mocked(plugin.addSettingTab).mock.calls[0]?.[0] as unknown as KadoSettingsTab;

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('KadoPlugin', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe('class contract', () => {
		it('is instantiable as a Plugin subclass', () => {
			const plugin = getMockPlugin();
			expect(plugin).toBeInstanceOf(KadoPlugin);
		});
	});

	describe('onload', () => {
		it('registers a settings tab', async () => {
			const plugin = getMockPlugin();
			await plugin.onload();
			expect(plugin.addSettingTab).toHaveBeenCalledTimes(1);
		});

		it('loads settings from storage on startup', async () => {
			const plugin = getMockPlugin();
			plugin.loadData = vi.fn(async () => ({}));
			await plugin.onload();
			expect(plugin.loadData).toHaveBeenCalledTimes(1);
		});

		it('does not register ribbon icons', async () => {
			const plugin = getMockPlugin();
			await plugin.onload();
			expect(plugin.addRibbonIcon).not.toHaveBeenCalled();
		});

		it('registers the Kado status bar indicator', async () => {
			const plugin = getMockPlugin();
			await plugin.onload();
			expect(plugin.addStatusBarItem).toHaveBeenCalledTimes(1);
		});

		it('does not register commands', async () => {
			const plugin = getMockPlugin();
			await plugin.onload();
			expect(plugin.addCommand).not.toHaveBeenCalled();
		});

		it('creates KadoMcpServer', async () => {
			const {KadoMcpServer} = await import('../src/mcp/server');
			const plugin = getMockPlugin();
			await plugin.onload();
			expect(KadoMcpServer).toHaveBeenCalledTimes(1);
		});

		it('starts MCP server when config.server.enabled is true', async () => {
			const plugin = getMockPlugin();
			plugin.loadData = vi.fn(async () => ({server: {enabled: true, host: '127.0.0.1', port: 3001}}));
			await plugin.onload();
			expect(mockMcpStart).toHaveBeenCalledTimes(1);
		});

		it('does NOT start MCP server when config.server.enabled is false', async () => {
			const plugin = getMockPlugin();
			plugin.loadData = vi.fn(async () => ({server: {enabled: false, host: '127.0.0.1', port: 3001}}));
			await plugin.onload();
			expect(mockMcpStart).not.toHaveBeenCalled();
		});

		it('registers cleanup handler for MCP server stop', async () => {
			const plugin = getMockPlugin();
			await plugin.onload();
			expect(plugin.register).toHaveBeenCalledTimes(1);
		});
	});

	describe('onunload', () => {
		it('exists and is callable without error', () => {
			const plugin = getMockPlugin();
			expect(() => plugin.onunload()).not.toThrow();
		});

		it('stops MCP server when cleanup runs', async () => {
			const plugin = getMockPlugin();
			await plugin.onload();
			// Simulate Obsidian calling registered cleanup callbacks
			(plugin as unknown as Plugin)._runCleanup();
			expect(mockMcpStop).toHaveBeenCalledTimes(1);
		});
	});

	describe('loadSettings', () => {
		it('returns default config when storage is empty', async () => {
			const plugin = getMockPlugin();
			await plugin.onload();
			plugin.loadData = vi.fn(async () => null);
			await plugin.loadSettings();
			const defaults = createDefaultConfig();
			expect(plugin.settings).toEqual(defaults);
		});

		it('returns default config when storage returns empty object', async () => {
			const plugin = getMockPlugin();
			await plugin.onload();
			plugin.loadData = vi.fn(async () => ({}));
			await plugin.loadSettings();
			const defaults = createDefaultConfig();
			expect(plugin.settings).toEqual(defaults);
		});

		it('merges stored data over defaults', async () => {
			const plugin = getMockPlugin();
			plugin.loadData = vi.fn(async () => ({
				server: {enabled: true, host: '0.0.0.0', port: 9999},
			}));
			await plugin.onload();
			// loadSettings reloads via the same configManager bound to loadData
			await plugin.loadSettings();
			expect(plugin.settings.server.enabled).toBe(true);
			expect(plugin.settings.server.port).toBe(9999);
		});

		it('preserves default values for missing keys', async () => {
			const plugin = getMockPlugin();
			plugin.loadData = vi.fn(async () => ({
				server: {enabled: true, host: '0.0.0.0', port: 9999},
			}));
			await plugin.onload();
			await plugin.loadSettings();
			const defaults = createDefaultConfig();
			expect(plugin.settings.apiKeys).toEqual(defaults.apiKeys);
			expect(plugin.settings.audit).toEqual(defaults.audit);
		});
	});

	describe('saveSettings', () => {
		it('persists current config via saveData', async () => {
			const plugin = getMockPlugin();
			await plugin.onload();
			await plugin.saveSettings();
			expect(plugin.saveData).toHaveBeenCalledWith(plugin.settings);
		});

		it('saves the current config object', async () => {
			const plugin = getMockPlugin();
			await plugin.onload();
			plugin.settings.server.port = 12345;
			await plugin.saveSettings();
			expect(plugin.saveData).toHaveBeenCalledWith(
				expect.objectContaining({
					server: expect.objectContaining({port: 12345}),
				}),
			);
		});
	});

	describe('declarative settings tab (spec 011 T3.1)', () => {
		it('registers the kado-gate icon before adding the settings tab', async () => {
			const plugin = getMockPlugin();
			await plugin.onload();
			const iconCall = addIcon.mock.calls.findIndex(([id]) => id === 'kado-gate');
			expect(iconCall).toBeGreaterThanOrEqual(0);
			const iconOrder = addIcon.mock.invocationCallOrder[iconCall] ?? Infinity;
			const tabOrder = vi.mocked(plugin.addSettingTab).mock.invocationCallOrder[0] ?? -Infinity;
			expect(iconOrder).toBeLessThan(tabOrder);
		});

		it('registers the declarative KadoSettingsTab', async () => {
			const plugin = getMockPlugin();
			await plugin.onload();
			const tab = registeredTab(plugin);
			expect(tab).toBeInstanceOf(KadoSettingsTab);
			expect(tab.icon).toBe('kado-gate');
			expect(tab.settingItems.length).toBeGreaterThan(0);
		});

		it('onExternalSettingsChange rebuilds with update() (not display()) and shows the new values', async () => {
			const plugin = getMockPlugin();
			plugin.loadData = vi.fn(async () => ({server: {enabled: false, host: '127.0.0.1', port: 3001}}));
			await plugin.onload();
			const tab = registeredTab(plugin);
			const update = vi.spyOn(tab, 'update');
			// The mock tab has no display(), so a display() call here would throw and fail the test.
			expect('display' in tab).toBe(false);
			// ConfigManager holds the loadData bound at onload, so change what that mock returns.
			vi.mocked(plugin.loadData).mockImplementation(async () => ({server: {enabled: false, host: '127.0.0.1', port: 4002}}));
			await plugin.onExternalSettingsChange();
			expect(update).toHaveBeenCalledTimes(1);
			expect(tab.getControlValue('server.port')).toBe(4002);
		});

		it('status bar click still opens Kado\'s settings', async () => {
			const plugin = getMockPlugin();
			await plugin.onload();
			const setting = {open: vi.fn(), openTabById: vi.fn()};
			(plugin.app as unknown as {setting: typeof setting}).setting = setting;
			const el = vi.mocked(plugin.addStatusBarItem).mock.results[0]?.value as HTMLElement;
			el.click();
			expect(setting.open).toHaveBeenCalledTimes(1);
			expect(setting.openTabById).toHaveBeenCalledWith(plugin.manifest.id);
		});

		it('openSettings opens the settings modal on Kado\'s tab', () => {
			const plugin = getMockPlugin();
			const setting = {open: vi.fn(), openTabById: vi.fn()};
			(plugin.app as unknown as {setting: typeof setting}).setting = setting;
			plugin.openSettings();
			expect(setting.open).toHaveBeenCalledTimes(1);
			expect(setting.openTabById).toHaveBeenCalledWith(plugin.manifest.id);
		});

		it('syncServerStatusBar counts only enabled keys', async () => {
			const plugin = getMockPlugin();
			plugin.loadData = vi.fn(async () => ({server: {enabled: true, host: '127.0.0.1', port: 3001}}));
			await plugin.onload();
			mockIsRunning.mockReturnValue(true);
			plugin.configManager.generateApiKey('On');
			plugin.configManager.generateApiKey('Off').enabled = false;
			const listening = vi.spyOn(StatusBar.prototype, 'setListening');
			plugin.syncServerStatusBar();
			expect(listening).toHaveBeenLastCalledWith({port: 3001, keyCount: 1});
			listening.mockRestore();
			mockIsRunning.mockReturnValue(false);
		});
	});
});
