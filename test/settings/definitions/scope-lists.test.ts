/**
 * Tests for the scope-aware path / tag rule / search tag list builders
 * (spec 011, T2.2 review; used by the Global security page and, from T2.3,
 * by every per-key page). Drives them with a per-key-like scope: prefixed ids,
 * a permission ceiling per path, a restricted folder picker, a limited tag
 * picker, the scope's list mode — and checks they re-read the live target on
 * every callback and ignore rows whose entry no longer exists.
 */

import {describe, it, expect, beforeEach, vi} from 'vitest';
import type {SettingDefinitionItem, SettingDefinitionList, SettingDefinitionRender} from 'obsidian';
import {
	pathsList,
	searchTagsList,
	tagRulesRow,
	type ListScope,
} from '../../../src/settings/definitions/scope-lists';
import {findById, isRender, renderRow} from '../definition-tree';
import {click, makeApiKey} from '../helpers';
import {createDefaultPermissions, type ApiKeyConfig, type DataTypePermissions} from '../../../src/types/canonical';
import {flush, makeContext, type ContextFixture} from './context-fixture';

const {folderPickers, tagPickers} = vi.hoisted(() => ({
	folderPickers: [] as Array<{restrictToPrefixes: string[] | undefined; onSelect: (path: string) => void; opened: boolean}>,
	tagPickers: [] as Array<{availableTags: string[] | undefined; onSelect: (tag: string) => void; opened: boolean}>,
}));

vi.mock('../../../src/settings/components/VaultFolderModal', () => ({
	VaultFolderModal: class {
		restrictToPrefixes: string[] | undefined;
		onSelect: (path: string) => void;
		opened = false;
		constructor(_app: unknown, onSelect: (path: string) => void, restrictToPrefixes?: string[]) {
			this.restrictToPrefixes = restrictToPrefixes;
			this.onSelect = onSelect;
			folderPickers.push(this);
		}
		open(): void { this.opened = true; }
	},
}));

vi.mock('../../../src/settings/components/TagPickerModal', () => ({
	TagPickerModal: class {
		availableTags: string[] | undefined;
		onSelect: (tag: string) => void;
		opened = false;
		constructor(_app: unknown, onSelect: (tag: string) => void, availableTags?: string[]) {
			this.availableTags = availableTags;
			this.onSelect = onSelect;
			tagPickers.push(this);
		}
		open(): void { this.opened = true; }
	},
}));

const PREFIX = 'key-k1-';

let fx: ContextFixture;
let scope: ListScope;
let ceilingProbes: string[];

function readOnlyNotes(): DataTypePermissions {
	const permissions = createDefaultPermissions();
	permissions.note.read = true;
	return permissions;
}

function key(): ApiKeyConfig {
	const found = fx.host.config.apiKeys[0];
	if (!found) throw new Error('fixture key missing');
	return found;
}

function keyScope(): ListScope {
	return {
		read: () => key(),
		idPrefix: PREFIX,
		aliases: ['api key'],
		listMode: () => key().listMode,
		maxPermissionsFor: (path) => {
			ceilingProbes.push(path);
			return readOnlyNotes();
		},
		folderPrefixes: () => ['Notes'],
		availableTags: () => ['meeting', 'project'],
	};
}

function items(): SettingDefinitionItem[] {
	return [pathsList(fx.ctx, scope), tagRulesRow(fx.ctx, scope), searchTagsList(fx.ctx, scope)];
}

function row(id: string, tree: SettingDefinitionItem[] = items()): SettingDefinitionRender {
	const item = findById(tree, id);
	if (!item || !isRender(item)) throw new Error(`"${id}" is not a render row`);
	return item;
}

function change(input: HTMLInputElement, value: string): void {
	input.value = value;
	input.dispatchEvent(new Event('change'));
}

function blur(input: HTMLInputElement, value: string): void {
	input.value = value;
	input.dispatchEvent(new Event('blur'));
}

function pathInput(containerEl: HTMLElement): HTMLInputElement {
	return containerEl.querySelector<HTMLInputElement>('.kado-path-input')!;
}

/** Simulates an import: the whole config (and with it every array) is replaced. */
function replaceKey(overrides: Partial<ApiKeyConfig>): ApiKeyConfig {
	const next = makeApiKey(overrides);
	fx.host.config = {...fx.host.config, apiKeys: [next]};
	return next;
}

beforeEach(() => {
	folderPickers.length = 0;
	tagPickers.length = 0;
	ceilingProbes = [];
	fx = makeContext();
	fx.host.config.apiKeys = [makeApiKey({
		paths: [{path: 'Notes/a', permissions: readOnlyNotes()}],
		tags: ['meeting'],
		tagAllow: ['project'],
	})];
	scope = keyScope();
});

describe('scope lists — ids and aliases', () => {
	it('prefixes every row id with the scope prefix', () => {
		for (const id of ['path-0', 'tag-rules', 'search-tags-about', 'search-tag-0']) {
			expect(findById(items(), `${PREFIX}${id}`), id).toBeDefined();
		}
	});

	it('carries the scope aliases on every row', () => {
		const rows = [
			...(pathsList(fx.ctx, scope).items ?? []),
			tagRulesRow(fx.ctx, scope),
			...(searchTagsList(fx.ctx, scope).items ?? []),
		];
		for (const item of rows) {
			expect((item as {aliases?: string[]}).aliases, item.id).toEqual(expect.arrayContaining(['api key']));
		}
	});
});

describe('scope lists — per-key options', () => {
	it('caps the permission matrix by the ceiling resolved for the entry path', () => {
		const {containerEl} = renderRow(row(`${PREFIX}path-0`));
		expect(ceilingProbes).toEqual(['Notes/a']);
		expect(containerEl.querySelectorAll('.kado-dot.is-disabled')).toHaveLength(15);
	});

	it('passes the scope list mode to the permission matrix', () => {
		key().listMode = 'blacklist';
		const {containerEl} = renderRow(row(`${PREFIX}path-0`));
		expect(containerEl.querySelectorAll('.kado-dot.is-blocked').length).toBeGreaterThan(0);
	});

	it('restricts the folder picker to the scope prefixes', () => {
		const {containerEl} = renderRow(row(`${PREFIX}path-0`));
		click(containerEl.querySelector('.kado-browse-btn')!);
		expect(folderPickers.map(p => p.restrictToPrefixes)).toEqual([['Notes']]);
	});

	it('limits the search tag picker to the scope tags', () => {
		const {containerEl} = renderRow(row(`${PREFIX}search-tag-0`));
		click(containerEl.querySelector('.kado-browse-btn')!);
		expect(tagPickers.map(p => p.availableTags)).toEqual([['meeting', 'project']]);
	});

	it('writes adds into the scope target', async () => {
		const tree = items();
		(tree[0] as SettingDefinitionList).addItem?.action(document.createElement('button'));
		await flush();
		(tree[2] as SettingDefinitionList).addItem?.action(document.createElement('button'));
		await flush();
		expect(key().paths).toHaveLength(2);
		expect(key().tags).toEqual(['meeting', '']);
		expect(fx.host.config.security.paths).toEqual([]);
		expect(fx.calls).toEqual(['saveSettings', 'update', 'saveSettings', 'update']);
	});
});

describe('scope lists — live target', () => {
	it('writes a path edit into the target that is live at callback time', async () => {
		const {containerEl} = renderRow(row(`${PREFIX}path-0`));
		const next = replaceKey({paths: [{path: 'Imported', permissions: readOnlyNotes()}]});
		change(pathInput(containerEl), 'Notes/b');
		await flush();
		expect(next.paths[0]?.path).toBe('Notes/b');
	});

	it('adds into the target that is live at click time', async () => {
		const list = pathsList(fx.ctx, scope);
		const next = replaceKey({});
		list.addItem?.action(document.createElement('button'));
		await flush();
		expect(next.paths).toHaveLength(1);
	});

	it('writes a search tag edit into the live target', async () => {
		const {containerEl} = renderRow(row(`${PREFIX}search-tag-0`));
		const next = replaceKey({tags: ['old']});
		blur(containerEl.querySelector<HTMLInputElement>('.kado-tag-input')!, '#standup');
		await flush();
		expect(next.tags).toEqual(['standup']);
	});

	it('writes a tag rule edit into the live target', async () => {
		const {containerEl} = renderRow(row(`${PREFIX}tag-rules`));
		const next = replaceKey({tagAllow: ['old']});
		blur(containerEl.querySelector<HTMLInputElement>('.kado-tag-input')!, '#work');
		await flush();
		expect(next.tagAllow).toEqual(['work']);
	});
});

describe('scope lists — stale rows', () => {
	beforeEach(() => {
		key().paths = ['A', 'B', 'C'].map(path => ({path, permissions: readOnlyNotes()}));
		key().tags = ['a', 'b', 'c'];
	});

	it('after removing entry 0 of 3 and update(), edits and removes the right entry', async () => {
		click(renderRow(row(`${PREFIX}path-0`)).containerEl.querySelector('.kado-remove-btn')!);
		await flush();
		expect(key().paths.map(p => p.path)).toEqual(['B', 'C']);

		const rebuilt = items();
		change(pathInput(renderRow(row(`${PREFIX}path-0`, rebuilt)).containerEl), 'B2');
		await flush();
		expect(key().paths.map(p => p.path)).toEqual(['B2', 'C']);

		click(renderRow(row(`${PREFIX}path-1`, rebuilt)).containerEl.querySelector('.kado-remove-btn')!);
		await flush();
		expect(key().paths.map(p => p.path)).toEqual(['B2']);
	});

	it('mutates the stored path entry instead of replacing it', async () => {
		const stored = key().paths[1];
		change(pathInput(renderRow(row(`${PREFIX}path-1`)).containerEl), 'B2');
		await flush();
		expect(key().paths[1]).toBe(stored);
		expect(stored?.path).toBe('B2');
	});

	it('ignores edits and removals on a path row whose entry is gone (no sparse writes)', async () => {
		const stale = renderRow(row(`${PREFIX}path-2`)).containerEl;
		key().paths.splice(0, 2);
		change(pathInput(stale), 'Z');
		click(stale.querySelector('.kado-remove-btn')!);
		await flush();
		expect(key().paths.map(p => p.path)).toEqual(['C']);
		expect(fx.calls).toEqual([]);
	});

	it('ignores edits and removals on a search tag row whose entry is gone', async () => {
		const stale = renderRow(row(`${PREFIX}search-tag-2`)).containerEl;
		key().tags.splice(0, 2);
		blur(stale.querySelector<HTMLInputElement>('.kado-tag-input')!, '#z');
		click(stale.querySelector('.kado-remove-btn')!);
		await flush();
		expect(key().tags).toEqual(['c']);
		expect(Object.keys(key().tags)).toEqual(['0']);
		expect(fx.calls).toEqual([]);
	});
});

describe('scope lists — pick-only scope (per-key parity with the old key tab)', () => {
	let folders: string[];
	let tags: string[];

	beforeEach(() => {
		folders = ['Notes'];
		tags = ['meeting', 'project'];
		scope = {...keyScope(), folderPrefixes: () => folders, availableTags: () => tags, pickOnly: true};
	});

	function addPath(): void {
		pathsList(fx.ctx, scope).addItem?.action(document.createElement('button'));
	}

	function addSearchTag(): void {
		searchTagsList(fx.ctx, scope).addItem?.action(document.createElement('button'));
	}

	it('shows the path read-only: no text input and no browse button', () => {
		const {containerEl} = renderRow(row(`${PREFIX}path-0`));
		expect(containerEl.querySelector('input.kado-path-input')).toBeNull();
		expect(containerEl.querySelector('.kado-path-input')?.textContent).toBe('Notes/a');
		expect(containerEl.querySelector('.kado-browse-btn')).toBeNull();
		expect(containerEl.querySelector('.kado-path-matrix')).not.toBeNull();
	});

	it('still removes a read-only path entry', async () => {
		const {containerEl} = renderRow(row(`${PREFIX}path-0`));
		click(containerEl.querySelector('.kado-remove-btn')!);
		await flush();
		expect(key().paths).toEqual([]);
		expect(fx.calls).toEqual(['saveSettings', 'update']);
	});

	it('"Add path" opens the restricted folder picker first and adds nothing until a pick', () => {
		addPath();
		expect(folderPickers).toHaveLength(1);
		expect(folderPickers[0]?.opened).toBe(true);
		expect(folderPickers[0]?.restrictToPrefixes).toEqual(['Notes']);
		expect(key().paths).toHaveLength(1);
		expect(fx.calls).toEqual([]);
	});

	it('adds the picked folder with default permissions, saves and rebuilds', async () => {
		addPath();
		folderPickers[0]?.onSelect('Notes/b');
		await flush();
		expect(key().paths.map(p => p.path)).toEqual(['Notes/a', 'Notes/b']);
		expect(key().paths[1]?.permissions).toEqual(createDefaultPermissions());
		expect(fx.calls).toEqual(['saveSettings', 'update']);
	});

	it('blocks a duplicate path with a Notice', async () => {
		addPath();
		folderPickers[0]?.onSelect('Notes/a');
		await flush();
		expect(key().paths).toHaveLength(1);
		expect(fx.notices).toEqual(["Path 'Notes/a' is already in this list."]);
		expect(fx.calls).toEqual(['notice']);
	});

	it('shows a Notice and opens no picker when the scope offers no folders', () => {
		folders = [];
		addPath();
		expect(folderPickers).toHaveLength(0);
		expect(fx.notices).toEqual(['No global paths defined in global security. Add paths there first.']);
	});

	it('"Add search tag" opens the tag picker limited to the scope tags and adds the pick', async () => {
		addSearchTag();
		expect(tagPickers.map(p => [p.opened, p.availableTags])).toEqual([[true, ['meeting', 'project']]]);
		expect(key().tags).toEqual(['meeting']);
		tagPickers[0]?.onSelect('project');
		await flush();
		expect(key().tags).toEqual(['meeting', 'project']);
		expect(fx.calls).toEqual(['saveSettings', 'update']);
	});

	it('blocks a duplicate search tag with a Notice', async () => {
		addSearchTag();
		tagPickers[0]?.onSelect('meeting');
		await flush();
		expect(key().tags).toEqual(['meeting']);
		expect(fx.notices).toEqual(["Tag '#meeting' is already in this list."]);
	});

	it('shows a Notice and opens no picker when the scope offers no tags', () => {
		tags = [];
		addSearchTag();
		expect(tagPickers).toHaveLength(0);
		expect(fx.notices).toEqual(['No tags defined in global security. Add tags there first.']);
	});

	it('picks into the target that is live at pick time', async () => {
		addPath();
		const next = replaceKey({});
		folderPickers[0]?.onSelect('Notes/c');
		await flush();
		expect(next.paths.map(p => p.path)).toEqual(['Notes/c']);
	});
});

describe('scope lists — default (global) scope keeps free entry', () => {
	beforeEach(() => {
		scope = {read: () => fx.host.config.security, idPrefix: '', aliases: []};
		fx.host.config.security.paths = [{path: 'Inbox', permissions: createDefaultPermissions()}];
	});

	it('keeps the editable path input and browse button', () => {
		const {containerEl} = renderRow(row('path-0'));
		expect(containerEl.querySelector('input.kado-path-input')).not.toBeNull();
		expect(containerEl.querySelector('.kado-browse-btn')).not.toBeNull();
	});

	it('"Add path" and "Add search tag" add an empty entry without a picker', async () => {
		pathsList(fx.ctx, scope).addItem?.action(document.createElement('button'));
		searchTagsList(fx.ctx, scope).addItem?.action(document.createElement('button'));
		await flush();
		expect(folderPickers).toHaveLength(0);
		expect(tagPickers).toHaveLength(0);
		expect(fx.host.config.security.paths).toHaveLength(2);
		expect(fx.host.config.security.tags).toEqual(['']);
	});
});
