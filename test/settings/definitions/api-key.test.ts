/**
 * Tests for the API key list and per-key pages (spec 011, T2.3; PRD F2.4,
 * F3.5, F4.1–F4.6; SDD ADR-2, ADR-5): the list and its create action, one page
 * per key identified by its ref, every key page row (name, secret + Copy,
 * Regenerate, Enabled, access mode, open notes, paths, tag rules, search tags,
 * Delete), the secret never leaking into searchable definition fields, and the
 * control keys that need a rebuild.
 */

import {describe, it, expect, beforeEach, afterEach, vi} from 'vitest';
import type {
	SettingDefinitionBase,
	SettingDefinitionControl,
	SettingDefinitionItem,
	SettingDefinitionList,
	SettingDefinitionPage,
	SettingDefinitionRender,
} from 'obsidian';
import {
	API_KEY_ALIASES,
	apiKeyRequiresUpdate,
	buildApiKeysList,
} from '../../../src/settings/definitions/api-key';
import {API_KEYS_HEADING, buildGeneralDefinitions} from '../../../src/settings/definitions/general';
import type {BindingKey} from '../../../src/settings/bindings';
import {ConfirmModal} from '../../../src/settings/components/ConfirmModal';
import {openNotesWording} from '../../../src/settings/components/OpenNotesSection';
import {findById, findGroupByHeading, getByName, isGroup, isPage, isRender, renderRow, walkItems} from '../definition-tree';
import {click, makeApiKey} from '../helpers';
import {createDefaultPermissions, type ApiKeyConfig, type DataTypePermissions} from '../../../src/types/canonical';
import {flush, makeContext, type ContextFixture} from './context-fixture';

const {folderPickers, tagPickers} = vi.hoisted(() => ({
	folderPickers: [] as Array<{restrictToPrefixes: string[] | undefined; onSelect: (path: string) => void}>,
	tagPickers: [] as Array<{availableTags: string[] | undefined; onSelect: (tag: string) => void}>,
}));

vi.mock('../../../src/settings/components/VaultFolderModal', () => ({
	VaultFolderModal: class {
		restrictToPrefixes: string[] | undefined;
		onSelect: (path: string) => void;
		constructor(_app: unknown, onSelect: (path: string) => void, restrictToPrefixes?: string[]) {
			this.restrictToPrefixes = restrictToPrefixes;
			this.onSelect = onSelect;
			folderPickers.push(this);
		}
		open(): void { /* captured only */ }
	},
}));

vi.mock('../../../src/settings/components/TagPickerModal', () => ({
	TagPickerModal: class {
		availableTags: string[] | undefined;
		onSelect: (tag: string) => void;
		constructor(_app: unknown, onSelect: (tag: string) => void, availableTags?: string[]) {
			this.availableTags = availableTags;
			this.onSelect = onSelect;
			tagPickers.push(this);
		}
		open(): void { /* captured only */ }
	},
}));

const REF_A = 'k_aaaaaaaaaaaa';
const REF_B = 'k_bbbbbbbbbbbb';
const SECRET_A = 'kado_11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SECRET_B = 'kado_22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

let fx: ContextFixture;

function readableNotes(): DataTypePermissions {
	const permissions = createDefaultPermissions();
	permissions.note.read = true;
	return permissions;
}

function keyA(): ApiKeyConfig {
	const key = fx.host.config.apiKeys.find(k => k.ref === REF_A);
	if (!key) throw new Error('key A missing');
	return key;
}

function build(): SettingDefinitionList {
	return buildApiKeysList(fx.ctx) as SettingDefinitionList;
}

function pageFor(ref: string, list = build()): SettingDefinitionPage {
	const page = (list.items ?? []).find(item => isPage(item) && item.id === ref);
	if (!page || !isPage(page)) throw new Error(`no page ${ref}`);
	return page;
}

function pageItems(ref = REF_A): SettingDefinitionItem[] {
	return pageFor(ref).items ?? [];
}

function renderByName(name: string, ref = REF_A): SettingDefinitionRender {
	const item = getByName(pageItems(ref), name);
	if (!isRender(item)) throw new Error(`"${name}" is not a render row`);
	return item;
}

function controlByName(name: string, ref = REF_A): SettingDefinitionControl {
	const item = getByName(pageItems(ref), name);
	if (!('control' in item) || !item.control) throw new Error(`"${name}" is not a control row`);
	return item as SettingDefinitionControl;
}

function list(heading: string, ref = REF_A): SettingDefinitionList {
	const group = findGroupByHeading(pageItems(ref), heading);
	if (!group || group.type !== 'list') throw new Error(`"${heading}" is not a list`);
	return group as SettingDefinitionList;
}

function buttonIn(el: HTMLElement, text: string): HTMLButtonElement {
	const found = Array.from(el.querySelectorAll('button')).find(b => b.textContent === text);
	if (!found) throw new Error(`no "${text}" button`);
	return found;
}

/** Clicks the row's button, then the ConfirmModal's Confirm or Cancel; `afterRender` runs once the page is open, before the click. */
async function confirmVia(
	rowName: string,
	buttonText: string,
	choice: 'Confirm' | 'Cancel',
	afterRender?: () => void,
): Promise<ConfirmModal> {
	const onOpen = vi.spyOn(ConfirmModal.prototype, 'onOpen');
	const {containerEl} = renderRow(renderByName(rowName));
	afterRender?.();
	buttonIn(containerEl, buttonText).click();
	const modal = onOpen.mock.contexts[0] as ConfirmModal;
	onOpen.mockRestore();
	buttonIn(modal.contentEl, choice).click();
	await flush();
	return modal;
}

function evaluate<T>(value: T | (() => T) | undefined): T | undefined {
	return typeof value === 'function' ? (value as () => T)() : value;
}

beforeEach(() => {
	folderPickers.length = 0;
	tagPickers.length = 0;
	fx = makeContext();
	fx.host.config.apiKeys = [
		makeApiKey({id: SECRET_A, ref: REF_A, label: 'Claude', paths: [{path: 'Notes', permissions: createDefaultPermissions()}], tags: ['meeting']}),
		makeApiKey({id: SECRET_B, ref: REF_B, label: 'Tomo', enabled: false}),
	];
	fx.host.config.security.paths = [{path: 'Notes/**', permissions: readableNotes()}];
	fx.host.config.security.tags = ['meeting', 'project'];
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('API keys list', () => {
	it('is a list under the API keys heading with "Create API key" and an empty state', () => {
		fx.host.config.apiKeys = [];
		const keys = build();
		expect(keys.type).toBe('list');
		expect(keys.heading).toBe(API_KEYS_HEADING);
		expect(keys.emptyState).toBe('No API keys yet');
		expect(keys.addItem?.name).toBe('Create API key');
		expect(keys.items).toEqual([]);
	});

	it('create: generates a key with a ref, saves, syncs the status bar, tells the user and rebuilds', async () => {
		fx.host.config.apiKeys = [];
		build().addItem?.action(document.createElement('button'));
		await flush();
		expect(fx.host.config.apiKeys).toHaveLength(1);
		expect(fx.host.config.apiKeys[0]?.ref).toMatch(/^k_[0-9a-z]{12}$/);
		expect(fx.host.config.apiKeys[0]?.label).toBe('New key');
		expect(fx.calls).toEqual(['createApiKey', 'saveSettings', 'syncServerStatusBar', 'notice', 'update']);
		expect(fx.notices).toEqual(['API key created — open it below to set permissions']);
	});

	it('create: a failed save is reported instead of the created Notice, and still rebuilds', async () => {
		fx.host.saveSettings = async () => { throw new Error('disk full'); };
		build().addItem?.action(document.createElement('button'));
		await flush();
		expect(fx.notices).toEqual(['Could not save Kado settings']);
		expect(fx.calls.at(-1)).toBe('update');
	});

	it('create: a failed save rolls the new key back and never shows the created Notice', async () => {
		const before = fx.host.config.apiKeys.map(k => k.id);
		fx.host.saveSettings = async () => { throw new Error('disk full'); };
		build().addItem?.action(document.createElement('button'));
		await flush();
		expect(fx.host.config.apiKeys).toHaveLength(before.length);
		expect(fx.host.config.apiKeys.map(k => k.id)).toEqual(before);
		expect(fx.notices).not.toContain('API key created — open it below to set permissions');
	});

	it('is placed in the API keys slot of the General definitions', () => {
		const keys = buildApiKeysList(fx.ctx);
		const page = (name: string): SettingDefinitionPage<BindingKey> => ({type: 'page', name, items: []});
		const slots = {securityPage: page('Global security'), apiKeys: keys, permissionTestPage: page('Permission test')};
		expect(buildGeneralDefinitions(fx.ctx, slots)).toContain(keys);
	});
});

describe('API keys list — one page per key', () => {
	it('builds one page per key, identified by the ref and named by the label', () => {
		const items = build().items ?? [];
		expect(items.every(isPage)).toBe(true);
		expect(items.map(i => [i.id, (i as SettingDefinitionPage).name])).toEqual([[REF_A, 'Claude'], [REF_B, 'Tomo']]);
	});

	it('names an unlabelled key "Unnamed key"', () => {
		keyA().label = '';
		expect(pageFor(REF_A).name).toBe('Unnamed key');
	});

	it('shows "Disabled" as the display value only for a switched-off key', () => {
		expect(evaluate(pageFor(REF_A).displayValue) ?? '').toBe('');
		expect(evaluate(pageFor(REF_B).displayValue)).toBe('Disabled');
	});

	it('keeps two keys with the same label as distinct pages', () => {
		fx.host.config.apiKeys.forEach(k => { k.label = 'Same'; });
		const ids = (build().items ?? []).map(i => i.id);
		expect(ids).toEqual([REF_A, REF_B]);
	});
});

describe('key page — name', () => {
	it('shows the label and does not save or rebuild while typing', () => {
		const {containerEl} = renderRow(renderByName('Key name'));
		const input = containerEl.querySelector('input')!;
		expect(input.value).toBe('Claude');
		input.value = 'Clau';
		input.dispatchEvent(new Event('input'));
		expect(fx.calls).toEqual([]);
	});

	it('commits on blur through the label binding, then rebuilds; the page id stays the ref', async () => {
		const {containerEl} = renderRow(renderByName('Key name'));
		const input = containerEl.querySelector('input')!;
		input.value = 'Claude Desktop';
		input.dispatchEvent(new Event('blur'));
		await flush();
		expect(keyA().label).toBe('Claude Desktop');
		expect(fx.calls).toEqual(['saveSettings', 'update']);
		expect(pageFor(REF_A).name).toBe('Claude Desktop');
	});

	it('commits on Enter', async () => {
		const {containerEl} = renderRow(renderByName('Key name'));
		const input = containerEl.querySelector('input')!;
		input.value = 'Work';
		input.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}));
		await flush();
		expect(keyA().label).toBe('Work');
		expect(fx.calls).toEqual(['saveSettings', 'update']);
	});

	it('does nothing when the value is unchanged', async () => {
		const {containerEl} = renderRow(renderByName('Key name'));
		containerEl.querySelector('input')!.dispatchEvent(new Event('blur'));
		await flush();
		expect(fx.calls).toEqual([]);
	});

	it('reports a failed save and keeps the old label', async () => {
		fx.host.saveSettings = async () => { throw new Error('disk full'); };
		const {containerEl} = renderRow(renderByName('Key name'));
		const input = containerEl.querySelector('input')!;
		input.value = 'Other';
		input.dispatchEvent(new Event('blur'));
		await flush();
		expect(keyA().label).toBe('Claude');
		expect(fx.notices).toEqual(['Could not save Kado settings']);
	});
});

describe('key page — secret and Copy', () => {
	let writeText: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		writeText = vi.fn(async () => undefined);
		Object.defineProperty(navigator, 'clipboard', {value: {writeText}, configurable: true});
	});

	it('shows the secret in the row (not in the definition) with a Copy button', () => {
		const item = renderByName('API key');
		expect(JSON.stringify([item.name, item.desc, item.aliases, item.id])).not.toContain(SECRET_A);
		const {containerEl} = renderRow(item);
		expect(containerEl.querySelector('.kado-key-display')?.textContent).toBe(SECRET_A);
		expect(buttonIn(containerEl, 'Copy')).toBeDefined();
	});

	it('copies the live secret and confirms on the button', async () => {
		const {containerEl} = renderRow(renderByName('API key'));
		const copy = buttonIn(containerEl, 'Copy');
		copy.click();
		await flush();
		expect(writeText).toHaveBeenCalledWith(SECRET_A);
		expect(copy.textContent).toBe('Copied!');
	});

	it('resets the button after a moment, and the cleanup clears that timer and the added elements', async () => {
		vi.useFakeTimers();
		const clear = vi.spyOn(window, 'clearTimeout');
		const {containerEl, cleanup} = renderRow(renderByName('API key'));
		const copy = buttonIn(containerEl, 'Copy');
		copy.click();
		await flush();
		expect(typeof cleanup).toBe('function');
		cleanup?.();
		expect(clear).toHaveBeenCalled();
		expect(containerEl.querySelector('.kado-key-display')).toBeNull();
		expect(containerEl.contains(copy)).toBe(false);
	});

	it('reports a failed copy', async () => {
		writeText.mockRejectedValueOnce(new Error('denied'));
		const {containerEl} = renderRow(renderByName('API key'));
		buttonIn(containerEl, 'Copy').click();
		await flush();
		expect(fx.notices).toEqual(['Failed to copy to clipboard']);
	});
});

describe('key page — Regenerate', () => {
	it('after confirmation replaces the secret only; ref and page id stay', async () => {
		await confirmVia('Regenerate key', 'Regenerate', 'Confirm');
		expect(keyA().id).not.toBe(SECRET_A);
		expect(keyA().id).toMatch(/^kado_/);
		expect(keyA().ref).toBe(REF_A);
		expect(fx.calls).toEqual(['saveSettings', 'notice', 'update']);
		expect(fx.notices).toEqual(['Key regenerated — copy the new value']);
		expect(pageFor(REF_A).id).toBe(REF_A);
	});

	it('asks with the old tab wording and a destructive button', async () => {
		const modal = await confirmVia('Regenerate key', 'Regenerate', 'Cancel');
		expect(modal.contentEl.querySelector('h3')?.textContent).toBe('Regenerate API key?');
		const {containerEl} = renderRow(renderByName('Regenerate key'));
		expect(buttonIn(containerEl, 'Regenerate').classList.contains('mod-destructive')).toBe(true);
	});

	it('a failed save restores the old secret and shows only the save-failure Notice', async () => {
		fx.host.saveSettings = async () => { throw new Error('disk full'); };
		await confirmVia('Regenerate key', 'Regenerate', 'Confirm');
		expect(keyA().id).toBe(SECRET_A);
		expect(fx.notices).toEqual(['Could not save Kado settings']);
		expect(fx.calls).toEqual(['notice', 'update']);
	});

	it('does nothing when the key was removed while the page was open', async () => {
		const spy = vi.spyOn(fx.host, 'saveSettings');
		await confirmVia('Regenerate key', 'Regenerate', 'Confirm', () => {
			fx.host.config.apiKeys = fx.host.config.apiKeys.filter(k => k.ref !== REF_A);
		});
		expect(fx.host.config.apiKeys.map(k => k.ref)).toEqual([REF_B]);
		expect(fx.host.config.apiKeys[0]?.id).toBe(SECRET_B);
		expect(spy).not.toHaveBeenCalled();
		expect(fx.calls).toEqual([]);
		expect(fx.notices).toEqual([]);
	});

	it('cancelling changes nothing', async () => {
		await confirmVia('Regenerate key', 'Regenerate', 'Cancel');
		expect(keyA().id).toBe(SECRET_A);
		expect(fx.calls).toEqual([]);
	});
});

describe('key page — Enabled, access mode, open notes', () => {
	it('binds Enabled to key:<ref>.enabled, whose change syncs the status bar', async () => {
		const row = controlByName('Enabled');
		expect(row.control).toMatchObject({type: 'toggle', key: `key:${REF_A}.enabled`});
		await fx.ctx.bindings.set(`key:${REF_A}.enabled`, false);
		expect(keyA().enabled).toBe(false);
		expect(fx.calls).toEqual(['saveSettings', 'syncServerStatusBar']);
		expect(evaluate(pageFor(REF_A).displayValue)).toBe('Disabled');
	});

	it('binds Access mode as a whitelist/blacklist dropdown to key:<ref>.listMode, with a static description', () => {
		expect(controlByName('Access mode').control).toEqual({
			type: 'dropdown',
			key: `key:${REF_A}.listMode`,
			options: {
				whitelist: 'Whitelist: only listed paths and tags',
				blacklist: 'Blacklist: everything except listed paths and tags',
			},
		});
		expect(controlByName('Access mode').desc).toBe('Which paths and tags this key may access');
		keyA().listMode = 'blacklist';
		expect(controlByName('Access mode').desc).toBe('Which paths and tags this key may access');
	});

	it('binds the open-notes toggles, worded by list mode for a key', () => {
		keyA().listMode = 'blacklist';
		const wording = openNotesWording('blacklist', 'key');
		expect(controlByName('Active note')).toMatchObject({desc: wording.active, control: {type: 'toggle', key: `key:${REF_A}.allowActiveNote`}});
		expect(controlByName('Other open notes')).toMatchObject({desc: wording.other, control: {type: 'toggle', key: `key:${REF_A}.allowOtherNotes`}});
	});

	it('marks label, enabled and listMode of any key as needing a rebuild, nothing else', () => {
		expect(apiKeyRequiresUpdate(`key:${REF_A}.listMode`)).toBe(true);
		expect(apiKeyRequiresUpdate(`key:${REF_B}.enabled`)).toBe(true);
		expect(apiKeyRequiresUpdate(`key:${REF_A}.label`)).toBe(true);
		expect(apiKeyRequiresUpdate(`key:${REF_A}.allowActiveNote`)).toBe(false);
		expect(apiKeyRequiresUpdate('security.listMode')).toBe(false);
	});
});

describe('key page — paths, tag rules, search tags', () => {
	it('caps the matrix by the global path covering the key path as a folder', () => {
		const row = findById(pageItems(), `${REF_A}-path-0`);
		if (!row || !isRender(row)) throw new Error('no path row');
		const {containerEl} = renderRow(row);
		// Global 'Notes/**' allows note.read only → 15 of 16 dots capped.
		expect(containerEl.querySelectorAll('.kado-dot.is-disabled')).toHaveLength(15);
		expect(containerEl.querySelector('input.kado-path-input')).toBeNull();
		expect(containerEl.querySelector('.kado-path-input')?.textContent).toBe('Notes');
	});

	it('"Add path" opens the folder picker restricted to the global prefixes', async () => {
		list('Paths').addItem?.action(document.createElement('button'));
		expect(folderPickers.map(p => p.restrictToPrefixes)).toEqual([['Notes']]);
		folderPickers[0]?.onSelect('Notes/Sub');
		await flush();
		expect(keyA().paths.map(p => p.path)).toEqual(['Notes', 'Notes/Sub']);
	});

	it('"Add path" with no global paths only tells the user', () => {
		fx.host.config.security.paths = [];
		list('Paths').addItem?.action(document.createElement('button'));
		expect(folderPickers).toHaveLength(0);
		expect(fx.notices).toEqual(['No global paths defined in global security. Add paths there first.']);
	});

	it('has a tag rules row for the key', () => {
		expect(findById(pageItems(), `${REF_A}-tag-rules`)).toBeDefined();
	});

	it('"Add search tag" opens the tag picker limited to the global tags', () => {
		list('Search tags').addItem?.action(document.createElement('button'));
		expect(tagPickers.map(p => p.availableTags)).toEqual([['meeting', 'project']]);
	});

	it('the search tag editor picker is limited to the global tags', () => {
		const row = findById(pageItems(), `${REF_A}-search-tag-0`);
		if (!row || !isRender(row)) throw new Error('no search tag row');
		const {containerEl} = renderRow(row);
		click(containerEl.querySelector('.kado-browse-btn')!);
		expect(tagPickers.map(p => p.availableTags)).toEqual([['meeting', 'project']]);
	});

	it('writes into the key, never into global security', async () => {
		list('Search tags').addItem?.action(document.createElement('button'));
		tagPickers[0]?.onSelect('project');
		await flush();
		expect(keyA().tags).toEqual(['meeting', 'project']);
		expect(fx.host.config.security.tags).toEqual(['meeting', 'project']);
	});
});

describe('key page — Delete', () => {
	it('after confirmation removes the key, saves, syncs the status bar, rebuilds and reopens Kado settings', async () => {
		const modal = await confirmVia('Delete API key', 'Delete key', 'Confirm');
		expect(modal.contentEl.querySelector('h3')?.textContent).toBe("Delete API key 'Claude'?");
		expect(fx.host.config.apiKeys.map(k => k.ref)).toEqual([REF_B]);
		expect(fx.calls).toEqual(['saveSettings', 'syncServerStatusBar', 'update', 'openSettings']);
		expect((build().items ?? []).map(i => i.id)).toEqual([REF_B]);
	});

	it('a failed save keeps both keys, still syncs the status bar and rebuilds, but stays on the page', async () => {
		fx.host.saveSettings = async () => { throw new Error('disk full'); };
		await confirmVia('Delete API key', 'Delete key', 'Confirm');
		expect(fx.host.config.apiKeys.map(k => k.ref)).toEqual([REF_A, REF_B]);
		expect(fx.notices).toEqual(['Could not save Kado settings']);
		expect(fx.calls).toEqual(['notice', 'syncServerStatusBar', 'update']);
	});

	it('does not touch other keys when the key was removed while the page was open', async () => {
		await confirmVia('Delete API key', 'Delete key', 'Confirm', () => {
			fx.host.config.apiKeys = fx.host.config.apiKeys.filter(k => k.ref !== REF_A);
		});
		expect(fx.host.config.apiKeys.map(k => k.ref)).toEqual([REF_B]);
	});

	it('does nothing (no save, sync or rebuild) when the key was removed while the page was open', async () => {
		const spy = vi.spyOn(fx.host, 'saveSettings');
		await confirmVia('Delete API key', 'Delete key', 'Confirm', () => {
			fx.host.config.apiKeys = fx.host.config.apiKeys.filter(k => k.ref !== REF_A);
		});
		expect(spy).not.toHaveBeenCalled();
		expect(fx.calls).toEqual([]);
		expect(fx.notices).toEqual([]);
	});

	it('styles the Delete key button as destructive', () => {
		const {containerEl} = renderRow(renderByName('Delete API key'));
		expect(buttonIn(containerEl, 'Delete key').classList.contains('mod-destructive')).toBe(true);
	});

	it('cancelling keeps the key', async () => {
		await confirmVia('Delete API key', 'Delete key', 'Cancel');
		expect(fx.host.config.apiKeys).toHaveLength(2);
		expect(fx.calls).toEqual([]);
	});
});

describe('key page — layout and contracts', () => {
	it('orders the page: management, permissions, paths, tag rules, search tags, danger zone', () => {
		const top = pageItems().map(i => (isGroup(i) ? i.heading : (i as SettingDefinitionBase).name));
		expect(top).toEqual(['Key management', 'Permissions', 'Paths', 'Tag rules', 'Search tags', 'Danger zone']);
		const management = findGroupByHeading(pageItems(), 'Key management')?.items ?? [];
		expect(management.map(i => (i as SettingDefinitionBase).name)).toEqual(['Key name', 'Enabled', 'API key', 'Regenerate key']);
	});

	it('carries the API key aliases on every named row', () => {
		expect(API_KEY_ALIASES).toEqual(expect.arrayContaining(['token', 'key', 'credential', 'bearer']));
		for (const item of walkItems(pageItems()).filter(i => !isGroup(i))) {
			expect((item as SettingDefinitionBase).aliases, item.id ?? (item as SettingDefinitionBase).name)
				.toEqual(expect.arrayContaining(['token']));
		}
	});

	it('render rows return a cleanup function or undefined, never the Setting', () => {
		Object.defineProperty(navigator, 'clipboard', {value: {writeText: vi.fn(async () => undefined)}, configurable: true});
		for (const item of walkItems(pageItems()).filter(isRender)) {
			const {cleanup, setting} = renderRow(item);
			expect(cleanup === undefined || typeof cleanup === 'function', item.name).toBe(true);
			expect(cleanup).not.toBe(setting);
		}
	});

	it('no definition name, desc, aliases, id or displayValue contains any key secret', () => {
		const tree = walkItems([build()]);
		const fields = tree.map(item => JSON.stringify({
			name: (item as SettingDefinitionBase).name,
			desc: typeof (item as SettingDefinitionBase).desc === 'string' ? (item as SettingDefinitionBase).desc : '',
			aliases: (item as SettingDefinitionBase).aliases,
			id: item.id,
			displayValue: isPage(item) ? evaluate(item.displayValue) : undefined,
		})).join('\n');
		expect(fields).not.toContain(SECRET_A);
		expect(fields).not.toContain(SECRET_B);
	});

	it('a page whose key was removed meanwhile writes nowhere', async () => {
		const page = pageFor(REF_A);
		fx.host.config.apiKeys = fx.host.config.apiKeys.filter(k => k.ref !== REF_A);
		const name = getByName(page.items ?? [], 'Key name');
		const {containerEl} = renderRow(name as SettingDefinitionRender);
		const input = containerEl.querySelector('input')!;
		input.value = 'Ghost';
		input.dispatchEvent(new Event('blur'));
		await flush();
		expect(fx.host.config.apiKeys.map(k => k.label)).toEqual(['Tomo']);
	});
});
