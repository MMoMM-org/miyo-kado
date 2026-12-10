/**
 * Tests for the Global security page definition (spec 011, T2.2; PRD F2.4,
 * F3.1, F3.3): page shape and item order, the access mode and open-notes
 * bindings and wording, the path / tag rule / search tag editors (reused
 * components; add/remove rebuild, edits only save), the blacklist zero-rules
 * warning (page status + inline row) and the render-row return contract.
 */

import {describe, it, expect, beforeEach} from 'vitest';
import type {
	SettingDefinitionBase,
	SettingDefinitionControl,
	SettingDefinitionItem,
	SettingDefinitionList,
	SettingDefinitionPage,
	SettingDefinitionRender,
} from 'obsidian';
import {Notice} from '../../__mocks__/obsidian';
import {
	SECURITY_KEYS_REQUIRING_UPDATE,
	buildSecurityPage,
} from '../../../src/settings/definitions/security';
import {findById, findGroupByHeading, getByName, isGroup, isRender, renderRow, walkItems} from '../definition-tree';
import {click} from '../helpers';
import {createDefaultPermissions, type DataTypePermissions} from '../../../src/types/canonical';
import {flush, makeContext, type ContextFixture} from './context-fixture';

let fx: ContextFixture;
let page: SettingDefinitionPage;

function build(): SettingDefinitionPage {
	return buildSecurityPage(fx.ctx) as SettingDefinitionPage;
}

beforeEach(() => {
	Notice._reset();
	fx = makeContext();
	page = build();
});

function items(): SettingDefinitionItem[] {
	return page.items ?? [];
}

function controlRow(name: string): SettingDefinitionControl {
	const item = getByName(items(), name);
	if (!('control' in item) || !item.control) throw new Error(`"${name}" is not a control row`);
	return item as SettingDefinitionControl;
}

function renderById(id: string): SettingDefinitionRender {
	const item = findById(items(), id);
	if (!item || !isRender(item)) throw new Error(`"${id}" is not a render row`);
	return item;
}

function list(heading: string): SettingDefinitionList {
	const group = findGroupByHeading(items(), heading);
	if (!group || group.type !== 'list') throw new Error(`"${heading}" is not a list`);
	return group as SettingDefinitionList;
}

function evaluate<T>(value: T | (() => T) | undefined): T | undefined {
	return typeof value === 'function' ? (value as () => T)() : value;
}

function blur(input: HTMLInputElement, value: string): void {
	input.value = value;
	input.dispatchEvent(new Event('blur'));
}

function change(input: HTMLInputElement, value: string): void {
	input.value = value;
	input.dispatchEvent(new Event('change'));
}

function readableNotes(): DataTypePermissions {
	const permissions = createDefaultPermissions();
	permissions.note.read = true;
	return permissions;
}

function security() {
	return fx.host.config.security;
}

describe('Global security page — shape', () => {
	it('is a page named "Global security"', () => {
		expect(page.type).toBe('page');
		expect(page.name).toBe('Global security');
	});

	it('lists the items in today\'s order', () => {
		const labels = items().map(item => isGroup(item) ? `[${item.type}] ${item.heading}` : (item as SettingDefinitionBase).name);
		expect(labels).toEqual([
			'Access mode',
			'Blacklist with no rules grants full access',
			'[group] Open notes',
			'[list] Paths',
			'Tag rules',
			'[list] Search tags',
		]);
	});

	it('carries the SDD aliases on its rows (pages have no aliases field)', () => {
		for (const name of ['Access mode', 'Active note', 'Other open notes', 'Tag rules']) {
			const aliases = (getByName(items(), name) as SettingDefinitionBase).aliases ?? [];
			expect(aliases, name).toEqual(expect.arrayContaining(['whitelist', 'blacklist', 'paths']));
		}
	});
});

describe('Global security page — access mode and open notes', () => {
	it('binds access mode as a whitelist/blacklist dropdown to security.listMode', () => {
		expect(controlRow('Access mode').control).toEqual({
			type: 'dropdown',
			key: 'security.listMode',
			options: {
				whitelist: 'Whitelist: only listed paths and tags',
				blacklist: 'Blacklist: everything except listed paths and tags',
			},
		});
	});

	it('has a static description (the options name the mode)', () => {
		expect(controlRow('Access mode').desc).toBe('Which paths and tags a client may access');
		security().listMode = 'blacklist';
		page = build();
		expect(controlRow('Access mode').desc).toBe('Which paths and tags a client may access');
	});

	it('asks for update() after a list mode change, so wording and warning follow', () => {
		expect(SECURITY_KEYS_REQUIRING_UPDATE.has('security.listMode')).toBe(true);
		expect(SECURITY_KEYS_REQUIRING_UPDATE.has('security.allowActiveNote')).toBe(false);
	});

	it('binds the open-notes toggles', () => {
		expect(controlRow('Active note').control).toMatchObject({type: 'toggle', key: 'security.allowActiveNote'});
		expect(controlRow('Other open notes').control).toMatchObject({type: 'toggle', key: 'security.allowOtherNotes'});
	});

	it('words the open-notes toggles for whitelist at global scope', () => {
		expect(controlRow('Active note').desc).toBe('Expose the currently focused note globally');
		expect(controlRow('Other open notes').desc).toBe('Expose non-active open notes globally');
	});

	it('words the open-notes toggles for blacklist at global scope', async () => {
		await fx.ctx.bindings.set('security.listMode', 'blacklist');
		page = build();
		expect(controlRow('Active note').desc).toBe('Allow the currently focused note through globally');
		expect(controlRow('Other open notes').desc).toBe('Allow non-active open notes through globally');
	});
});

describe('Global security page — paths', () => {
	beforeEach(() => {
		security().paths.push({path: 'Notes/**', permissions: readableNotes()});
		page = build();
	});

	it('renders one row per path through PathEntry', () => {
		expect(list('Paths').items).toHaveLength(1);
		const {containerEl} = renderRow(renderById('path-0'));
		const input = containerEl.querySelector<HTMLInputElement>('.kado-path-entry .kado-path-input');
		expect(input?.value).toBe('Notes/**');
		expect(containerEl.querySelector('.kado-path-matrix')).not.toBeNull();
	});

	it('saves a path edit without update()', async () => {
		const {containerEl} = renderRow(renderById('path-0'));
		change(containerEl.querySelector<HTMLInputElement>('.kado-path-input')!, 'Projects/**');
		await flush();
		expect(security().paths[0]?.path).toBe('Projects/**');
		expect(fx.calls).toEqual(['saveSettings']);
	});

	it('removes a path, saves and calls update()', async () => {
		const {containerEl} = renderRow(renderById('path-0'));
		click(containerEl.querySelector('.kado-remove-btn')!);
		await flush();
		expect(security().paths).toEqual([]);
		expect(fx.calls).toEqual(['saveSettings', 'update']);
	});

	it('adds a path with default permissions, saves and calls update()', async () => {
		const paths = list('Paths');
		expect(paths.addItem?.name).toBe('Add path');
		paths.addItem?.action(document.createElement('button'));
		await flush();
		expect(security().paths).toHaveLength(2);
		expect(security().paths[1]?.path).toBe('');
		expect(security().paths[1]?.permissions.note.read).toBe(false);
		expect(fx.calls).toEqual(['saveSettings', 'update']);
	});

	it('shows an empty state when there are no paths', () => {
		security().paths.length = 0;
		page = build();
		expect(list('Paths').items).toEqual([]);
		expect(list('Paths').emptyState).toBe('No paths yet');
	});

	it('cleans up its DOM so a reused row is not drawn twice', () => {
		const rendered = renderRow(renderById('path-0'));
		expect(rendered.cleanup).toBeTypeOf('function');
		rendered.cleanup?.();
		expect(rendered.containerEl.querySelector('.kado-path-entry')).toBeNull();
		expect(rendered.setting.infoEl.hidden).toBe(false);
	});

	it('after removing entry 0 of 3 and update(), edits and removes the right path', async () => {
		security().paths.push({path: 'B/**', permissions: readableNotes()}, {path: 'C/**', permissions: readableNotes()});
		page = build();
		click(renderRow(renderById('path-0')).containerEl.querySelector('.kado-remove-btn')!);
		await flush();
		page = build();
		change(renderRow(renderById('path-0')).containerEl.querySelector<HTMLInputElement>('.kado-path-input')!, 'B2/**');
		click(renderRow(renderById('path-1')).containerEl.querySelector('.kado-remove-btn')!);
		await flush();
		expect(security().paths.map(p => p.path)).toEqual(['B2/**']);
	});

	it('reports a failed save', async () => {
		fx.host.saveSettings = async () => { throw new Error('disk full'); };
		const {containerEl} = renderRow(renderById('path-0'));
		click(containerEl.querySelector('.kado-remove-btn')!);
		await flush();
		expect(fx.notices).toEqual(['Could not save Kado settings']);
	});
});

describe('Global security page — tag rules', () => {
	it('renders TagRulesSection with both rule lists', () => {
		security().tagAllow.push('project');
		const {containerEl} = renderRow(renderById('tag-rules'));
		expect(containerEl.querySelector('.kado-tag-rules')).not.toBeNull();
		const inputs = containerEl.querySelectorAll<HTMLInputElement>('.kado-tag-input');
		expect(inputs).toHaveLength(1);
		expect(inputs[0]?.value).toBe('#project');
	});

	it('adds a denied tag, saves and calls update()', async () => {
		const {containerEl} = renderRow(renderById('tag-rules'));
		const addDeny = Array.from(containerEl.querySelectorAll('.kado-add-btn')).find(b => b.textContent === '+ add denied tag');
		click(addDeny!);
		await flush();
		expect(security().tagDeny).toEqual(['']);
		expect(fx.calls).toEqual(['saveSettings', 'update']);
	});

	it('saves a tag rule edit without update()', async () => {
		security().tagAllow.push('project');
		const {containerEl} = renderRow(renderById('tag-rules'));
		blur(containerEl.querySelector<HTMLInputElement>('.kado-tag-input')!, '#work');
		await flush();
		expect(security().tagAllow).toEqual(['work']);
		expect(fx.calls).toEqual(['saveSettings']);
	});

	it('removes a tag rule, saves and calls update()', async () => {
		security().tagAllow.push('project');
		const {containerEl} = renderRow(renderById('tag-rules'));
		click(containerEl.querySelector('.kado-remove-btn')!);
		await flush();
		expect(security().tagAllow).toEqual([]);
		expect(fx.calls).toEqual(['saveSettings', 'update']);
	});
});

describe('Global security page — search tags', () => {
	beforeEach(() => {
		security().tags.push('meeting');
		page = build();
	});

	it('explains search tags and renders one TagEntry per tag', () => {
		const about = getByName(items(), 'About search tags') as SettingDefinitionBase;
		expect(about.desc).toContain('use tag rules for that');
		const {containerEl} = renderRow(renderById('search-tag-0'));
		expect(containerEl.querySelector<HTMLInputElement>('.kado-tag-input')?.value).toBe('#meeting');
		expect(containerEl.querySelector('.kado-tag-read-badge')?.textContent).toBe('R');
	});

	it('saves a search tag edit without update()', async () => {
		const {containerEl} = renderRow(renderById('search-tag-0'));
		blur(containerEl.querySelector<HTMLInputElement>('.kado-tag-input')!, '#standup');
		await flush();
		expect(security().tags).toEqual(['standup']);
		expect(fx.calls).toEqual(['saveSettings']);
	});

	it('removes a search tag, saves and calls update()', async () => {
		const {containerEl} = renderRow(renderById('search-tag-0'));
		click(containerEl.querySelector('.kado-remove-btn')!);
		await flush();
		expect(security().tags).toEqual([]);
		expect(fx.calls).toEqual(['saveSettings', 'update']);
	});

	it('adds a search tag, saves and calls update()', async () => {
		const tags = list('Search tags');
		expect(tags.addItem?.name).toBe('Add search tag');
		tags.addItem?.action(document.createElement('button'));
		await flush();
		expect(security().tags).toEqual(['meeting', '']);
		expect(fx.calls).toEqual(['saveSettings', 'update']);
	});
});

describe('Global security page — blacklist zero-rules warning', () => {
	const warningName = 'Blacklist with no rules grants full access';

	function warningVisible(): boolean | undefined {
		return evaluate((getByName(items(), warningName) as SettingDefinitionBase).visible);
	}

	it('is clear in whitelist mode', () => {
		expect(evaluate(page.status)).toBeNull();
		expect(warningVisible()).toBe(false);
	});

	it('warns in blacklist mode with no rules', () => {
		security().listMode = 'blacklist';
		expect(evaluate(page.status)).toBe('warning');
		expect(warningVisible()).toBe(true);
	});

	it('is clear in blacklist mode once a path or search tag exists', () => {
		security().listMode = 'blacklist';
		security().paths.push({path: 'Private/**', permissions: readableNotes()});
		expect(evaluate(page.status)).toBeNull();
		expect(warningVisible()).toBe(false);
		security().paths.length = 0;
		security().tags.push('draft');
		expect(evaluate(page.status)).toBeNull();
	});

	it('renders the warning as an alert', () => {
		const {containerEl} = renderRow(renderById('blacklist-warning'));
		const warning = containerEl.querySelector('.kado-listmode-warning');
		expect(warning?.getAttribute('role')).toBe('alert');
		expect(warning?.textContent).toContain(warningName);
	});
});

describe('Global security page — render rows', () => {
	it('return a cleanup function or undefined, never the Setting', () => {
		security().paths.push({path: 'A/**', permissions: readableNotes()});
		security().tags.push('x');
		page = build();
		const renders = walkItems(items()).filter(isRender);
		expect(renders.length).toBeGreaterThanOrEqual(4);
		for (const item of renders) {
			const {setting, cleanup} = renderRow(item);
			expect(cleanup === undefined || typeof cleanup === 'function', item.name).toBe(true);
			expect(cleanup as unknown).not.toBe(setting);
		}
	});
});
