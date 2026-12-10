/**
 * Tests for the Backup & restore definitions (spec 011, T2.1; PRD F5): the
 * export envelope, the Import button (a render row, so the file picker opens
 * inside the click's user activation) and the import pipeline including
 * defect 5 (replaceConfig).
 */

import {describe, it, expect, beforeEach, vi} from 'vitest';
import type {SettingDefinitionAction, SettingDefinitionItem, SettingDefinitionRender} from 'obsidian';
import {Notice} from '../../__mocks__/obsidian';
import {backupGroup} from '../../../src/settings/definitions/backup';
import {ImportConfigModal} from '../../../src/settings/components/ImportConfigModal';
import {exportConfig} from '../../../src/core/config-portability';
import {getByName, isRender, renderRow} from '../definition-tree';
import {defaultConfig} from '../helpers';
import {flush, makeContext, type ContextFixture} from './context-fixture';

let fx: ContextFixture;
let items: SettingDefinitionItem[];

beforeEach(() => {
	Notice._reset();
	vi.restoreAllMocks();
	fx = makeContext();
	items = (backupGroup(fx.ctx) as {items: SettingDefinitionItem[]}).items;
});

function actionOf(name: string): SettingDefinitionAction {
	const item = getByName(items, name);
	if (!('action' in item) || typeof item.action !== 'function') throw new Error(`"${name}" is not an action row`);
	return item as SettingDefinitionAction;
}

function renderOf(name: string): SettingDefinitionRender {
	const item = getByName(items, name);
	if (!isRender(item)) throw new Error(`"${name}" is not a render row`);
	return item;
}

function importButton(): HTMLButtonElement {
	const {containerEl} = renderRow(renderOf('Import configuration'));
	const button = Array.from(containerEl.querySelectorAll('button')).find(b => b.textContent === 'Import');
	if (!button) throw new Error('no Import button');
	return button;
}

describe('Backup & restore — Import configuration row', () => {
	it('is a render row with an Import button, not an action (the picker needs the click\'s user activation)', () => {
		const row = renderOf('Import configuration');
		expect('action' in row).toBe(false);
		expect(row.aliases).toEqual(['restore']);
		expect(row.desc).toBe('Restore from an exported file. You choose which sections to apply; nothing changes until you confirm.');
		expect(importButton()).toBeDefined();
	});

	it('opens the file picker synchronously inside the click', () => {
		const button = importButton();
		expect(fx.calls).toEqual([]);
		button.click();
		expect(fx.calls).toEqual(['pickJsonFile']);
	});

	it('render returns a cleanup (never the Setting) that removes the button', () => {
		const {containerEl, cleanup} = renderRow(renderOf('Import configuration'));
		expect(typeof cleanup).toBe('function');
		(cleanup as () => void)();
		expect(containerEl.querySelectorAll('button')).toHaveLength(0);
	});
});

describe('Backup & restore — export', () => {
	it('downloads the config envelope and warns about secrets', () => {
		actionOf('Export configuration').action(document.createElement('div'), 0);
		expect(fx.files.downloads).toHaveLength(1);
		const {filename, contents} = fx.files.downloads[0] as {filename: string; contents: string};
		expect(filename).toBe('kado-config.json');
		expect(JSON.parse(contents)).toMatchObject({format: 'kado-config', config: {server: {port: 23026}}});
		expect(fx.notices).toEqual(['Configuration exported — the file contains secret keys, keep it safe']);
	});
});

describe('Backup & restore — import', () => {
	function importFile(mutate: (c: ReturnType<typeof defaultConfig>) => void): string {
		const incoming = defaultConfig();
		mutate(incoming);
		return JSON.stringify(exportConfig(incoming, 1_700_000_000_000));
	}

	function runImport() {
		const onOpen = vi.spyOn(ImportConfigModal.prototype, 'onOpen');
		importButton().click();
		const modal = onOpen.mock.contexts[0] as ImportConfigModal | undefined;
		const button = (text: string) => Array.from(modal?.contentEl.querySelectorAll('button') ?? [])
			.find(b => b.textContent === text) as HTMLButtonElement;
		return {onOpen, modal, button};
	}

	it('applies the import in order: replace → save → restart → status bar → update → Notice', async () => {
		fx.host.running = true;
		fx.files.nextPick = importFile(c => { c.server.port = 24000; c.server.enabled = true; });
		const before = fx.host.config;
		const {button} = runImport();
		button('Import selected').click();
		await flush();
		expect(fx.calls).toEqual([
			'pickJsonFile', 'replaceConfig', 'saveSettings', 'stopServer', 'startServer',
			'syncServerStatusBar', 'update', 'notice',
		]);
		// Defect 5: the context now holds the merged config, a new object.
		expect(fx.ctx.replaceConfig).toHaveBeenCalledTimes(1);
		expect(fx.host.config).not.toBe(before);
		expect(fx.host.config.server.port).toBe(24000);
		expect(fx.host.startedWith?.port).toBe(24000);
		expect(fx.notices).toEqual(['Imported: general settings, global security']);
	});

	it('does not restart a stopped server, but still syncs the status bar', async () => {
		fx.files.nextPick = importFile(c => { c.server.enabled = true; });
		runImport().button('Import selected').click();
		await flush();
		expect(fx.calls).toEqual(['pickJsonFile', 'replaceConfig', 'saveSettings', 'syncServerStatusBar', 'update', 'notice']);
	});

	it('cancelling the modal changes nothing', async () => {
		fx.files.nextPick = importFile(() => {});
		const {button} = runImport();
		button('Cancel').click();
		await flush();
		expect(fx.calls).toEqual(['pickJsonFile']);
	});

	it('rejects a file that is not JSON with a Notice', () => {
		fx.files.nextPick = '{not json';
		const {onOpen} = runImport();
		expect(onOpen).not.toHaveBeenCalled();
		expect(fx.notices).toEqual(['Import failed: file is not valid JSON']);
	});

	it('rejects a non-Kado export with the parser message', () => {
		fx.files.nextPick = JSON.stringify({format: 'other'});
		const {onOpen} = runImport();
		expect(onOpen).not.toHaveBeenCalled();
		expect(fx.notices[0]).toMatch(/^Import failed: Not a Kado config export/);
	});

	it('a failed save after import shows a Notice and skips the restart', async () => {
		fx.host.running = true;
		fx.host.saveSettings = async () => { throw new Error('disk full'); };
		fx.files.nextPick = importFile(() => {});
		runImport().button('Import selected').click();
		await flush();
		expect(fx.notices).toEqual(['Could not save Kado settings']);
		expect(fx.calls).not.toContain('stopServer');
	});

	it('a failed save restores the previous config object', async () => {
		const before = fx.host.config;
		fx.host.saveSettings = async () => { throw new Error('disk full'); };
		fx.files.nextPick = importFile(c => { c.server.port = 24000; });
		runImport().button('Import selected').click();
		await flush();
		expect(fx.host.config).toBe(before);
		expect(fx.calls).not.toContain('update');
	});

	it('a throw after the save (status bar sync) is reported, not left unhandled', async () => {
		const unhandled = vi.fn();
		process.on('unhandledRejection', unhandled);
		const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
		fx.host.syncServerStatusBar = () => { throw new Error('status bar gone'); };
		fx.files.nextPick = importFile(() => {});
		runImport().button('Import selected').click();
		await flush();
		await new Promise(resolve => setTimeout(resolve, 0));
		process.off('unhandledRejection', unhandled);
		expect(fx.notices).toEqual(['Import was saved, but refreshing the settings failed']);
		expect(debug).toHaveBeenCalled();
		expect(unhandled).not.toHaveBeenCalled();
	});

	it('a failed restart is reported, and the tab still refreshes', async () => {
		fx.host.running = true;
		fx.host.startServer = async () => { throw new Error('port in use'); };
		fx.files.nextPick = importFile(c => { c.server.enabled = true; });
		runImport().button('Import selected').click();
		await flush();
		expect(fx.notices).toEqual([
			'Imported, but the server could not be restarted',
			'Imported: general settings, global security',
		]);
		expect(fx.calls).toContain('syncServerStatusBar');
		expect(fx.calls).toContain('update');
	});
});
