/**
 * Contract tests for the declarative settings surface of the Obsidian mock
 * (spec 011, ADR-6). Later settings tests build definition trees against this
 * mock, so its tab, page, icon and row shapes must match the 1.16 typings.
 */

import {describe, it, expect, vi} from 'vitest';
import {
	addIcon,
	App,
	Plugin,
	PluginSettingTab,
	Setting,
	SettingPage,
} from '../__mocks__/obsidian';

class TestTab extends PluginSettingTab {
	icon = 'kado-gate';
}

class TestPage extends SettingPage {
	display(): void {
		this.containerEl.createEl('p', {text: 'page body'});
	}
}

function makeTab(settings?: Record<string, unknown>): {tab: TestTab; plugin: Plugin & {settings?: Record<string, unknown>}} {
	const app = new App();
	const plugin = new Plugin(app) as Plugin & {settings?: Record<string, unknown>};
	if (settings) plugin.settings = settings;
	return {tab: new TestTab(app, plugin), plugin};
}

describe('PluginSettingTab declarative surface', () => {
	it('keeps the subclass icon and lets tests spy on update/refreshDomState', () => {
		const {tab} = makeTab();
		const update = vi.spyOn(tab, 'update');
		const refresh = vi.spyOn(tab, 'refreshDomState');

		tab.update();
		tab.refreshDomState();

		expect(tab.icon).toBe('kado-gate');
		expect(update).toHaveBeenCalledTimes(1);
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it('runs a subclass override of update/refreshDomState instead of shadowing it', () => {
		const calls: string[] = [];
		class OverridingTab extends PluginSettingTab {
			update(): void {
				calls.push('update');
			}
			refreshDomState(): void {
				calls.push('refresh');
			}
		}
		const app = new App();
		const tab = new OverridingTab(app, new Plugin(app));

		tab.update();
		tab.refreshDomState();

		expect(calls).toEqual(['update', 'refresh']);
	});

	it('update() stores getSettingDefinitions() in settingItems', () => {
		const {tab} = makeTab();
		const items = [{name: 'Row'}];
		tab.getSettingDefinitions = () => items;

		tab.update();

		expect(tab.settingItems).toBe(items);
	});

	it('getControlValue reads plugin.settings[key]', () => {
		const {tab} = makeTab({port: 23026});

		expect(tab.getControlValue('port')).toBe(23026);
		expect(tab.getControlValue('missing')).toBeUndefined();
	});

	it('setControlValue writes plugin.settings[key] and persists via saveData', async () => {
		const {tab, plugin} = makeTab({port: 1});

		await tab.setControlValue('port', 2);

		expect(plugin.settings?.port).toBe(2);
		expect(plugin.saveData).toHaveBeenCalledWith(plugin.settings);
	});

	it('setControlValue creates plugin.settings when the plugin has none', async () => {
		const {tab, plugin} = makeTab();

		await tab.setControlValue('debug', true);

		expect(plugin.settings).toEqual({debug: true});
	});

	it('has no imperative display() (the declarative tree is the only render path) and a safe hide()', () => {
		const {tab} = makeTab();

		expect('display' in tab).toBe(false);
		expect(() => tab.hide()).not.toThrow();
	});
});

describe('Plugin.addSettingTab', () => {
	it('stays a spy and populates settingItems like Obsidian does on registration', () => {
		const {tab, plugin} = makeTab();
		const items = [{name: 'Row'}];
		tab.getSettingDefinitions = () => items;

		plugin.addSettingTab(tab);

		expect(plugin.addSettingTab).toHaveBeenCalledWith(tab);
		expect(tab.settingItems).toBe(items);
	});
});

describe('SettingPage', () => {
	it('provides containerEl, rootEl, titlebarEl and a title for subclasses', () => {
		const page = new TestPage();
		page.title = 'Key';

		page.display();

		expect(page.containerEl.textContent).toBe('page body');
		expect(page.rootEl.contains(page.containerEl)).toBe(true);
		expect(page.rootEl.contains(page.titlebarEl)).toBe(true);
		expect(page.title).toBe('Key');
	});

	it('has a default hide() that does not throw', () => {
		expect(() => new TestPage().hide()).not.toThrow();
	});
});

describe('addIcon', () => {
	it('is exported as a spy', () => {
		addIcon('kado-gate', '<svg></svg>');

		expect(addIcon).toHaveBeenCalledWith('kado-gate', '<svg></svg>');
	});
});

describe('Setting row elements', () => {
	it('exposes infoEl (nameEl + descEl) and controlEl inside settingEl', () => {
		const setting = new Setting(document.createElement('div'));

		expect(setting.infoEl.contains(setting.nameEl)).toBe(true);
		expect(setting.infoEl.contains(setting.descEl)).toBe(true);
		expect(setting.settingEl.contains(setting.infoEl)).toBe(true);
		expect(setting.settingEl.contains(setting.controlEl)).toBe(true);
	});

	it('setName and setDesc replace the text instead of appending', () => {
		const setting = new Setting(document.createElement('div'));

		setting.setName('First').setName('Second');
		setting.setDesc('one').setDesc('two');

		expect(setting.nameEl.textContent).toBe('Second');
		expect(setting.descEl.textContent).toBe('two');
	});

	it('setDesc accepts a DocumentFragment and replaces prior content', () => {
		const setting = new Setting(document.createElement('div'));
		const fragment = document.createDocumentFragment();
		fragment.append(document.createElement('strong'));
		fragment.firstElementChild!.textContent = 'bold';

		setting.setDesc('old').setDesc(fragment);

		expect(setting.descEl.textContent).toBe('bold');
		expect(setting.descEl.querySelector('strong')).not.toBeNull();
	});

	it('places added controls in controlEl', () => {
		const setting = new Setting(document.createElement('div'));

		setting.addToggle(() => undefined).addButton(() => undefined);

		expect(setting.controlEl.querySelector('[role="switch"]')).not.toBeNull();
		expect(setting.controlEl.querySelector('button')).not.toBeNull();
	});
});
