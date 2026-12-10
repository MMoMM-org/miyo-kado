/**
 * Tests for the Permission test page (spec 011, T2.4; PRD F2.4, F3.4; SDD
 * ADR-2, ADR-3): the page definition and its SettingPage factory, the form
 * rendered into containerEl, suggesters closed on hide(), DryRunState
 * surviving hide/reopen, the no-keys hint, operation-driven field rebuilds,
 * focus kept while typing, and the key dropdown keyed by ref (no secret in the
 * DOM).
 */

import {describe, it, expect, beforeEach, afterEach} from 'vitest';
import type {SettingDefinitionPage} from 'obsidian';
import {AbstractInputSuggest, SettingPage} from '../../__mocks__/obsidian';
import {buildPermissionTestPage} from '../../../src/settings/pages/PermissionTestPage';
import {createDryRunState, type DryRunState} from '../../../src/settings/pages/DryRunForm';
import {openPage} from '../definition-tree';
import {makeApiKey} from '../helpers';
import {makeContext, type ContextFixture} from '../definitions/context-fixture';

const CLAUDE = makeApiKey({id: 'kado_secret-claude', ref: 'k_claude000001', label: 'Claude'});
const TOMO = makeApiKey({id: 'kado_secret-tomo', ref: 'k_tomo00000002', label: 'Tomo', enabled: false});

let fx: ContextFixture;
let state: DryRunState;
let def: SettingDefinitionPage;
const opened: SettingPage[] = [];

function open(): SettingPage {
	const page = openPage(def);
	document.body.appendChild(page.rootEl);
	opened.push(page);
	return page;
}

function rowInput(page: SettingPage, name: string): HTMLInputElement {
	const rows = Array.from(page.containerEl.querySelectorAll('.setting-item'));
	const row = rows.find(r => r.querySelector('.setting-item-name')?.textContent === name);
	const input = row?.querySelector('input');
	if (!input) throw new Error(`No input row named "${name}"`);
	return input;
}

function rowNames(page: SettingPage): string[] {
	return Array.from(page.containerEl.querySelectorAll('.setting-item-name')).map(el => el.textContent ?? '');
}

function selects(page: SettingPage): HTMLSelectElement[] {
	return Array.from(page.containerEl.querySelectorAll('select'));
}

function type(input: HTMLInputElement, value: string): void {
	input.value = value;
	input.dispatchEvent(new Event('input'));
}

function choose(select: HTMLSelectElement, value: string): void {
	select.value = value;
	select.dispatchEvent(new Event('change'));
}

function resultText(page: SettingPage): string {
	return page.containerEl.querySelector('.kado-dryrun-result')?.textContent ?? '';
}

beforeEach(() => {
	AbstractInputSuggest._reset();
	fx = makeContext();
	fx.host.config.apiKeys = [{...CLAUDE}, {...TOMO}];
	state = createDryRunState();
	def = buildPermissionTestPage(fx.ctx, state) as SettingDefinitionPage;
});

afterEach(() => {
	for (const page of opened.splice(0)) page.rootEl.remove();
});

describe('buildPermissionTestPage — definition', () => {
	it('is a page named "Permission test" with a factory and no inline items', () => {
		expect(def.type).toBe('page');
		expect(def.name).toBe('Permission test');
		expect(def.items).toBeUndefined();
		expect(typeof def.page).toBe('function');
	});

	it('describes itself with the SDD search words (pages have no aliases field)', () => {
		expect(String(def.desc).toLowerCase()).toMatch(/dry run/);
		expect(String(def.desc).toLowerCase()).toMatch(/simulate/);
	});

	it('returns a new SettingPage titled "Permission test" on every open', () => {
		const first = def.page!();
		const second = def.page!();
		expect(first).toBeInstanceOf(SettingPage);
		expect(second).not.toBe(first);
		expect((first as unknown as SettingPage).title).toBe('Permission test');
	});
});

describe('PermissionTestPage — display and hide', () => {
	it('renders the form into containerEl without repeating the page title as a heading', () => {
		const page = open();

		expect(rowNames(page)).toEqual(expect.arrayContaining(['API key', 'Operation', 'Data type', 'Path', 'Search tag (optional)']));
		expect(rowNames(page)).not.toContain('Permission test');
		expect(resultText(page)).toContain('Enter a path to see the result.');
	});

	it('closes every suggester it created when hidden', () => {
		const page = open();
		const suggesters = [...AbstractInputSuggest._instances];
		expect(suggesters.length).toBeGreaterThan(0);

		page.hide();

		for (const s of suggesters) expect(s.close).toHaveBeenCalled();
	});

	it('closes the suggesters of a previous render when the form is rebuilt', () => {
		const page = open();
		const before = [...AbstractInputSuggest._instances];

		choose(selects(page)[1]!, 'rename');

		for (const s of before) expect(s.close).toHaveBeenCalled();
	});

	it('says to create a key first when there are no keys', () => {
		fx.host.config.apiKeys = [];
		const page = open();

		expect(page.containerEl.textContent).toContain('Create an API key first to test its permissions.');
		expect(selects(page)).toHaveLength(0);
	});
});

describe('PermissionTestPage — persistent state', () => {
	it('shows the same values and result after hide and reopen (new page, same state)', () => {
		const first = open();
		choose(selects(first)[0]!, TOMO.ref);
		type(rowInput(first, 'Path'), 'Atlas/n.md');
		type(rowInput(first, 'Search tag (optional)'), 'project');
		const result = resultText(first);
		first.hide();

		const second = open();

		expect(second).not.toBe(first);
		expect(selects(second)[0]!.value).toBe(TOMO.ref);
		expect(rowInput(second, 'Path').value).toBe('Atlas/n.md');
		expect(rowInput(second, 'Search tag (optional)').value).toBe('project');
		expect(result).toMatch(/ALLOWED|DENIED/);
		expect(resultText(second)).toBe(result);
	});
});

describe('PermissionTestPage — form behaviour', () => {
	it('rebuilds the fields when the operation changes', () => {
		const page = open();

		choose(selects(page)[1]!, 'rename');
		expect(rowNames(page)).toEqual(expect.arrayContaining(['Source path', 'Target path']));

		choose(selects(page)[1]!, 'search');
		expect(rowNames(page)).not.toContain('Path');
		expect(rowNames(page)).not.toContain('Data type');
		expect(state.operation).toBe('search');
	});

	it('keeps focus in a text input while typing and rebuilds only the result', () => {
		const page = open();
		const path = rowInput(page, 'Path');
		path.focus();

		type(path, 'Atlas/n.md');

		expect(document.activeElement).toBe(path);
		expect(path.isConnected).toBe(true);
		expect(resultText(page)).toMatch(/ALLOWED|DENIED/);
	});
});

describe('PermissionTestPage — key dropdown by ref (ADR-2)', () => {
	it('uses each key ref as option value and never a secret', () => {
		const page = open();
		const values = Array.from(selects(page)[0]!.options).map(o => o.value);

		expect(values).toEqual([CLAUDE.ref, TOMO.ref]);
		expect(page.rootEl.innerHTML).not.toContain(CLAUDE.id);
		expect(page.rootEl.innerHTML).not.toContain(TOMO.id);
	});

	it('labels a disabled key "(disabled)" and an enabled key by its name only', () => {
		const page = open();
		const labels = Array.from(selects(page)[0]!.options).map(o => o.textContent);

		expect(labels).toEqual(['Claude', 'Tomo (disabled)']);
	});

	it('stores the selected ref in DryRunState', () => {
		const page = open();

		choose(selects(page)[0]!, TOMO.ref);

		expect(state.keyRef).toBe(TOMO.ref);
	});

	it('falls back to the first key when the stored ref no longer exists', () => {
		state.keyRef = 'k_gone00000000';
		const page = open();

		expect(state.keyRef).toBe(CLAUDE.ref);
		expect(selects(page)[0]!.value).toBe(CLAUDE.ref);
	});

	it('asks to choose a key when the selected key is removed while the page is open', () => {
		const page = open();
		fx.host.config.apiKeys = [{...TOMO}];

		type(rowInput(page, 'Path'), 'Atlas/n.md');

		expect(resultText(page)).toContain('The selected API key no longer exists');
	});
});
