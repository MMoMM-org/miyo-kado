/**
 * Tests for the definition-tree helper that later settings tests use to find
 * items in a getSettingDefinitions() tree and run `render` rows in a sandbox.
 */

import {describe, it, expect, vi} from 'vitest';
import type {SettingDefinitionItem, SettingDefinitionRender} from 'obsidian';
import {SettingPage} from '../__mocks__/obsidian';
import {
	findById,
	findByName,
	findGroupByHeading,
	getByName,
	isGroup,
	isPage,
	openPage,
	renderRow,
	walkItems,
} from './definition-tree';

class FactoryPage extends SettingPage {
	display(): void {
		this.containerEl.createEl('p', {text: 'factory body'});
	}
}

function sampleTree(pageFactory = vi.fn(() => new FactoryPage() as never)): SettingDefinitionItem[] {
	return [
		{name: 'Top row', id: 'top'},
		{
			type: 'group',
			heading: 'Server',
			id: 'server-group',
			items: [
				// The mock's PluginSettingTab treats keys as flat property names (Kado's tab overrides with dot-path bindings).
				{name: 'Port', control: {type: 'number', key: 'server.port'}},
				{type: 'page', name: 'Advanced', id: 'advanced', items: [{name: 'Deep row', id: 'deep'}]},
			],
		},
		{
			type: 'list',
			heading: 'API keys',
			items: [{type: 'page', name: 'Key A', page: pageFactory}],
		},
	];
}

describe('walkItems', () => {
	it('visits groups, lists and declarative page items depth-first', () => {
		const names = walkItems(sampleTree()).map((item) =>
			isGroup(item) ? `#${item.heading}` : item.name,
		);

		expect(names).toEqual(['Top row', '#Server', 'Port', 'Advanced', 'Deep row', '#API keys', 'Key A']);
	});

	it('does not call SettingPage factories', () => {
		const factory = vi.fn(() => new FactoryPage() as never);

		walkItems(sampleTree(factory));

		expect(factory).not.toHaveBeenCalled();
	});

	it('returns an empty array for an empty tree', () => {
		expect(walkItems([])).toEqual([]);
	});
});

describe('findByName / findById / findGroupByHeading', () => {
	it('finds a nested definition by name', () => {
		expect(findByName(sampleTree(), 'Deep row')).toMatchObject({id: 'deep'});
	});

	it('finds a page by name', () => {
		const item = findByName(sampleTree(), 'Key A');

		expect(item && isPage(item)).toBe(true);
	});

	it('finds items and groups by id', () => {
		expect(findById(sampleTree(), 'advanced')).toMatchObject({name: 'Advanced'});
		expect(findById(sampleTree(), 'server-group')).toMatchObject({heading: 'Server'});
	});

	it('finds a group or list by heading', () => {
		expect(findGroupByHeading(sampleTree(), 'API keys')).toMatchObject({type: 'list'});
	});

	it('returns undefined when nothing matches', () => {
		expect(findByName(sampleTree(), 'Nope')).toBeUndefined();
		expect(findById(sampleTree(), 'nope')).toBeUndefined();
		expect(findGroupByHeading(sampleTree(), 'Nope')).toBeUndefined();
	});
});

describe('getByName', () => {
	it('returns the single match', () => {
		expect(getByName(sampleTree(), 'Deep row')).toMatchObject({id: 'deep'});
	});

	it('throws with the count when nothing matches', () => {
		expect(() => getByName(sampleTree(), 'Nope')).toThrow(/Expected exactly one.*"Nope".*found 0/);
	});

	it('throws with the count when several items match', () => {
		const tree: SettingDefinitionItem[] = [{name: 'Dup'}, {type: 'group', items: [{name: 'Dup'}]}];

		expect(() => getByName(tree, 'Dup')).toThrow(/found 2/);
	});
});

describe('renderRow', () => {
	it('runs the render callback into a sandbox Setting and returns its cleanup', () => {
		const cleanup = vi.fn();
		const row: SettingDefinitionRender = {
			name: 'Status',
			render: (setting) => {
				setting.setDesc('Running');
				setting.controlEl.createEl('span', {text: 'dot'});
				return cleanup;
			},
		};

		const result = renderRow(row);
		result.cleanup?.();

		expect(result.setting.descEl.textContent).toBe('Running');
		expect(result.setting.controlEl.textContent).toBe('dot');
		expect(result.containerEl.contains(result.setting.settingEl)).toBe(true);
		expect(cleanup).toHaveBeenCalledTimes(1);
	});

	it('sets the row description before rendering when the definition has one', () => {
		const result = renderRow({name: 'Described', desc: 'Helpful text', render: () => undefined});

		expect(result.setting.descEl.textContent).toBe('Helpful text');
	});

	it('sets the row name before rendering and allows no cleanup', () => {
		const result = renderRow({name: 'Plain', render: () => undefined});

		expect(result.setting.nameEl.textContent).toBe('Plain');
		expect(result.cleanup).toBeUndefined();
	});
});

describe('openPage', () => {
	it('calls the factory, displays the page and returns it', () => {
		const tree = sampleTree();
		const item = findByName(tree, 'Key A');
		if (!item || !isPage(item)) throw new Error('fixture: Key A page missing');

		const page = openPage(item);

		expect(page.containerEl.textContent).toBe('factory body');
	});

	it('throws when the page has no factory', () => {
		const item = findByName(sampleTree(), 'Advanced');
		if (!item || !isPage(item)) throw new Error('fixture: Advanced page missing');

		expect(() => openPage(item)).toThrow(/no page factory/);
	});
});
