/**
 * Behavioural tests for KadoSettingsTab, the declarative settings tab shell
 * (spec 011, T3.1; PRD F1.5, F2.1, F2.3, F3.2, F3.4; SDD ADR-1, ADR-5).
 * The tab is wired to a real KadoPlugin with a stubbed ConfigManager save and
 * MCP server, so get/setControlValue run through the real SettingsBindings.
 */

import {describe, it, expect, vi, beforeEach} from 'vitest';
import type {SettingDefinitionItem, SettingDefinitionList, SettingDefinitionPage} from 'obsidian';
import KadoPlugin from '../src/main';
import {TEST_PLUGIN_MANIFEST, asApp, App as MockApp, Notice} from './__mocks__/obsidian';
import {KadoSettingsTab} from '../src/settings/SettingsTab';
import {ConfigManager} from '../src/core/config-manager';
import {createDefaultConfig, createDefaultPermissions} from '../src/types/canonical';
import type {KadoConfig} from '../src/types/canonical';
import {findById, findGroupByHeading, isGroup, isPage, isRender, openPage, renderRow, walkItems} from './settings/definition-tree';
import {ConfirmModal} from '../src/settings/components/ConfirmModal';

interface TabFixture {
	plugin: KadoPlugin;
	tab: KadoSettingsTab;
	configManager: ConfigManager;
	config: KadoConfig;
	running: {value: boolean};
}

/** A KadoSettingsTab on a real KadoPlugin with a stubbed save and MCP server. */
function makeTab(configOverrides?: Partial<KadoConfig>): TabFixture {
	const config = {...createDefaultConfig(), ...configOverrides};
	const configManager = new ConfigManager(async () => config, vi.fn(async () => {}));
	configManager.replaceConfig(config);

	const app = new MockApp();
	const plugin = new KadoPlugin(asApp(app), TEST_PLUGIN_MANIFEST);
	plugin.configManager = configManager;
	plugin.settings = configManager.getConfig();
	plugin.saveSettings = vi.fn(async () => {});
	const running = {value: false};
	plugin.mcpServer = {
		isRunning: vi.fn(() => running.value),
		start: vi.fn(async () => { running.value = true; }),
		stop: vi.fn(async () => { running.value = false; }),
	} as unknown as typeof plugin.mcpServer;

	const tab = new KadoSettingsTab(asApp(app), plugin);
	return {plugin, tab, configManager, config, running};
}

/** Short label for an item, to assert the top-level order. */
function label(item: SettingDefinitionItem): string {
	if (isPage(item)) return `page:${item.name}`;
	if (isGroup(item)) return `group:${item.heading ?? ''}`;
	if (isRender(item)) return `render:${item.name}`;
	return 'name' in item ? `row:${item.name}` : 'unknown';
}

function noticeMessages(): string[] {
	return Notice._instances.map(n => n.message);
}

beforeEach(() => {
	Notice._reset();
});

describe('KadoSettingsTab', () => {
	describe('shell', () => {
		it('uses the 門 gate icon', () => {
			const {tab} = makeTab();
			expect(tab.icon).toBe('kado-gate');
		});

		it('does not override display()', () => {
			expect(Object.prototype.hasOwnProperty.call(KadoSettingsTab.prototype, 'display')).toBe(false);
		});

		it('produces no old tab-bar element or class anywhere in the rendered tree (PRD F1.5)', () => {
			const {tab, configManager, config} = makeTab();
			const key = configManager.generateApiKey('Claude');
			config.security.paths = [{path: 'Notes/**', permissions: createDefaultPermissions()}];
			config.security.tags = ['project'];
			key.paths = [{path: 'Notes', permissions: createDefaultPermissions()}];
			key.tags = ['project'];

			const items = tab.getSettingDefinitions();
			const hosts: HTMLElement[] = [];
			for (const item of walkItems(items)) {
				if (isRender(item)) hosts.push(renderRow(item).containerEl);
				if (isPage(item) && item.page) hosts.push(openPage(item).rootEl);
			}
			const classes = hosts.flatMap(el => [el, ...Array.from(el.querySelectorAll('*'))])
				.flatMap(el => Array.from(el.classList));

			expect(hosts.length).toBeGreaterThan(10);
			expect(classes).toContain('kado-path-entry');
			expect(classes.filter(c => /^kado-(tab|hidden)(-|$)/.test(c))).toEqual([]);
			expect(classes).not.toContain('kado-settings');
		});
	});

	describe('getSettingDefinitions', () => {
		it('returns header → Status/Enable → groups and pages in the owner order', () => {
			const {tab, plugin} = makeTab();
			const items = tab.getSettingDefinitions();
			expect(items.map(label)).toEqual([
				`render:${plugin.manifest.name}`,
				'render:Status',
				'row:Enable',
				'group:Server',
				'group:Rename',
				'page:Global security',
				'group:API keys',
				'page:Permission test',
				'group:Audit logging',
				'group:Developer',
				'group:Backup & restore',
			]);
		});

		it('makes the header the first, non-searchable render row', () => {
			const {tab} = makeTab();
			const [first] = tab.getSettingDefinitions();
			expect(first).toMatchObject({searchable: false});
			expect(first !== undefined && isRender(first)).toBe(true);
		});

		it('lists one page per API key, keyed by the non-secret ref', () => {
			const {tab, configManager} = makeTab();
			const key = configManager.generateApiKey('Claude');
			const list = findGroupByHeading(tab.getSettingDefinitions(), 'API keys') as SettingDefinitionList;
			const pages = (list.items ?? []).filter(isPage);
			expect(pages.map(p => [p.id, p.name])).toEqual([[key.ref, 'Claude']]);
		});
	});

	describe('getControlValue', () => {
		it('reads global keys through the bindings', () => {
			const {tab, config} = makeTab();
			config.server.port = 23026;
			expect(tab.getControlValue('server.port')).toBe(23026);
		});

		it('reads per-key fields by ref', () => {
			const {tab, configManager} = makeTab();
			const key = configManager.generateApiKey('Claude');
			expect(tab.getControlValue(`key:${key.ref}.label`)).toBe('Claude');
		});
	});

	describe('setControlValue', () => {
		it('writes and saves an accepted value', async () => {
			const {tab, plugin, config} = makeTab();
			await tab.setControlValue('audit.enabled', false);
			expect(config.audit.enabled).toBe(false);
			expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
		});

		it('shows a rejected value\'s message and saves nothing', async () => {
			const {tab, plugin, config} = makeTab();
			config.server.port = 23026;
			await tab.setControlValue('server.port', 70000);
			expect(config.server.port).toBe(23026);
			expect(plugin.saveSettings).not.toHaveBeenCalled();
			expect(noticeMessages()).toHaveLength(1);
			expect(noticeMessages()[0]).toMatch(/port/i);
		});

		it('shows the lock message when a locked value is set while the server runs', async () => {
			const {tab, plugin, running} = makeTab();
			running.value = true;
			await tab.setControlValue('server.port', 4000);
			expect(plugin.saveSettings).not.toHaveBeenCalled();
			expect(noticeMessages()).toEqual(['Port is locked while the server is running']);
			expect(tab.getControlValue('server.port')).not.toBe(4000);
		});

		it('reports a failed save as "Could not save Kado settings" and rolls the value back', async () => {
			const {tab, plugin, config} = makeTab();
			plugin.saveSettings = vi.fn(async () => { throw new Error('disk full'); });
			const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
			await tab.setControlValue('debugLogging', true);
			expect(config.debugLogging).toBe(false);
			expect(noticeMessages()).toEqual(['Could not save Kado settings']);
			expect(debug).toHaveBeenCalled();
			debug.mockRestore();
		});

		it('reports an effect that fails after a successful save and keeps the saved value', async () => {
			const {tab, plugin, config} = makeTab();
			plugin.mcpServer.start = vi.fn(async () => { throw new Error('Port 23026 is already in use'); });
			const update = vi.spyOn(tab, 'update');
			await tab.setControlValue('server.enabled', true);
			expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
			expect(config.server.enabled).toBe(true);
			expect(noticeMessages()).toEqual(['Port 23026 is already in use']);
			expect(update).toHaveBeenCalledTimes(1);
		});

		it('rebuilds the tree after a failed save, so controls show the stored value', async () => {
			const {tab, plugin} = makeTab();
			plugin.saveSettings = vi.fn(async () => { throw new Error('disk full'); });
			const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
			const update = vi.spyOn(tab, 'update');
			await tab.setControlValue('server.rateLimitMaxRequests', '50');
			expect(update).toHaveBeenCalledTimes(1);
			expect(tab.getControlValue('server.rateLimitMaxRequests')).not.toBe(50);
			debug.mockRestore();
		});

		it.each([
			['server.enabled', true],
			['security.listMode', 'blacklist'],
		])('rebuilds the tree after %s', async (key, value) => {
			const {tab} = makeTab();
			const update = vi.spyOn(tab, 'update');
			await tab.setControlValue(key, value);
			expect(update).toHaveBeenCalledTimes(1);
		});

		it('rebuilds the tree after a key label change', async () => {
			const {tab, configManager} = makeTab();
			const key = configManager.generateApiKey('Claude');
			const update = vi.spyOn(tab, 'update');
			await tab.setControlValue(`key:${key.ref}.label`, 'Tomo');
			expect(key.label).toBe('Tomo');
			expect(update).toHaveBeenCalledTimes(1);
		});

		it('does not rebuild after a plain value change (keeps focus)', async () => {
			const {tab} = makeTab();
			const update = vi.spyOn(tab, 'update');
			await tab.setControlValue('server.rateLimitMaxRequests', '50');
			expect(update).not.toHaveBeenCalled();
		});

		it('starts the server and refreshes the status bar when enabled', async () => {
			const {tab, plugin, running} = makeTab();
			const sync = vi.spyOn(plugin, 'syncServerStatusBar');
			await tab.setControlValue('server.enabled', true);
			expect(plugin.mcpServer.start).toHaveBeenCalledTimes(1);
			expect(running.value).toBe(true);
			expect(sync).toHaveBeenCalled();
		});
	});

	describe('definition context', () => {
		it('creates an API key through the ConfigManager and rebuilds', async () => {
			const {tab, configManager, plugin} = makeTab();
			const update = vi.spyOn(tab, 'update');
			const list = findGroupByHeading(tab.getSettingDefinitions(), 'API keys') as SettingDefinitionList;
			list.addItem?.action(document.createElement('button'));
			await vi.waitFor(() => expect(update).toHaveBeenCalled());
			expect(configManager.getConfig().apiKeys).toHaveLength(1);
			expect(plugin.saveSettings).toHaveBeenCalled();
		});

		it('reopens Kado settings through the plugin after a key is deleted', async () => {
			const {tab, configManager, plugin} = makeTab();
			const key = configManager.generateApiKey('Claude');
			const openSettings = vi.spyOn(plugin, 'openSettings').mockImplementation(() => {});
			const onOpen = vi.spyOn(ConfirmModal.prototype, 'onOpen');
			const row = findById(tab.getSettingDefinitions(), `${key.ref}-delete`);
			if (!row || !isRender(row)) throw new Error('no delete row');
			const buttons = (el: HTMLElement): HTMLButtonElement[] => Array.from(el.querySelectorAll('button'));
			buttons(renderRow(row).containerEl).find(b => b.textContent === 'Delete key')?.click();
			const modal = onOpen.mock.contexts[0] as ConfirmModal;
			onOpen.mockRestore();
			buttons(modal.contentEl).find(b => b.textContent === 'Confirm')?.click();
			await vi.waitFor(() => expect(openSettings).toHaveBeenCalledTimes(1));
			expect(configManager.getConfig().apiKeys).toHaveLength(0);
		});
	});

	describe('dryRunState', () => {
		it('lives on the tab and survives update()', () => {
			const {tab} = makeTab();
			const state = tab.dryRunState;
			state.path = 'notes/a.md';
			tab.update();
			expect(tab.dryRunState).toBe(state);
			expect(tab.dryRunState.path).toBe('notes/a.md');
		});

		it('feeds the Permission test page built after update()', () => {
			const {tab, configManager} = makeTab();
			configManager.generateApiKey('Claude');
			tab.dryRunState.path = 'notes/a.md';
			tab.update();
			const items = tab.getSettingDefinitions();
			const page = items.filter(isPage).find(p => p.name === 'Permission test') as SettingDefinitionPage;
			const opened = openPage(page);
			const inputs = Array.from(opened.containerEl.querySelectorAll('input')).map(i => i.value);
			expect(inputs).toContain('notes/a.md');
		});
	});
});
