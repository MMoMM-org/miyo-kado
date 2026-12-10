/**
 * Test helper for declarative settings (spec 011, ADR-6): walks the tree
 * returned by getSettingDefinitions(), finds items by name/id/heading, and runs
 * `render` rows or `page` factories in a sandbox. The mock cannot render
 * Obsidian's real settings UI, so tests assert on this tree instead.
 */

import type {
	Setting as ObsidianSetting,
	SettingDefinitionGroup,
	SettingDefinitionItem,
	SettingDefinitionPage,
	SettingDefinitionRender,
	SettingGroup as ObsidianSettingGroup,
} from 'obsidian';
import {augmentEl, Setting, SettingGroup, SettingPage} from '../__mocks__/obsidian';

export function isGroup(item: SettingDefinitionItem): item is SettingDefinitionGroup {
	return 'type' in item && (item.type === 'group' || item.type === 'list');
}

export function isPage(item: SettingDefinitionItem): item is SettingDefinitionPage {
	return 'type' in item && item.type === 'page';
}

export function isRender(item: SettingDefinitionItem): item is SettingDefinitionRender {
	return 'render' in item && typeof item.render === 'function';
}

function childrenOf(item: SettingDefinitionItem): readonly SettingDefinitionItem[] {
	if (isGroup(item) || isPage(item)) return item.items ?? [];
	return [];
}

/**
 * Flattens the tree depth-first: each item, then the items of groups, lists
 * and declarative pages. Never calls `page` factories (see openPage).
 */
export function walkItems(items: readonly SettingDefinitionItem[]): SettingDefinitionItem[] {
	return items.flatMap((item) => [item, ...walkItems(childrenOf(item))]);
}

/**
 * First definition or page (depth-first, whole tree) whose `name` matches.
 * Names repeat across per-key pages, so scope with `page.items` for those.
 */
export function findByName(items: readonly SettingDefinitionItem[], name: string): SettingDefinitionItem | undefined {
	return walkItems(items).find((item) => 'name' in item && item.name === name);
}

/**
 * First item of any kind (depth-first, whole tree) whose `id` matches.
 * Scope with `page.items` for per-key pages.
 */
export function findById(items: readonly SettingDefinitionItem[], id: string): SettingDefinitionItem | undefined {
	return walkItems(items).find((item) => item.id === id);
}

/**
 * First group or list (depth-first, whole tree) whose `heading` matches.
 * Scope with `page.items` for per-key pages.
 */
export function findGroupByHeading(items: readonly SettingDefinitionItem[], heading: string): SettingDefinitionGroup | undefined {
	return walkItems(items).filter(isGroup).find((group) => group.heading === heading);
}

/** Like findByName but throws unless exactly one item matches, to catch ambiguous fixtures. */
export function getByName(items: readonly SettingDefinitionItem[], name: string): SettingDefinitionItem {
	const matches = walkItems(items).filter((item) => 'name' in item && item.name === name);
	if (matches.length !== 1) {
		throw new Error(`Expected exactly one item named "${name}", found ${matches.length}`);
	}
	return matches[0] as SettingDefinitionItem;
}

export interface RenderedRow {
	/** Detached container holding the sandbox group and row. */
	containerEl: HTMLElement;
	setting: Setting;
	group: SettingGroup;
	/** What the render callback returned; undefined when it set up nothing to tear down. */
	cleanup: (() => void) | undefined;
}

/**
 * Runs a `render` row the way Obsidian does: a fresh row named after the
 * definition inside a group, then the callback. Returns the row and its cleanup.
 */
export function renderRow(item: SettingDefinitionRender): RenderedRow {
	const containerEl = augmentEl(document.createElement('div'));
	const group = new SettingGroup(containerEl);
	const setting = new Setting(group.listEl);
	// Mirrors Obsidian rendering the row's name/desc before render (to be confirmed in the live check).
	setting.setName(item.name);
	if (item.desc !== undefined) setting.setDesc(item.desc);
	const result = item.render(
		setting as unknown as ObsidianSetting,
		group as unknown as ObsidianSettingGroup,
	);
	return {containerEl, setting, group, cleanup: result ?? undefined};
}

/** Calls a page item's factory, displays the page and returns it. */
export function openPage(item: SettingDefinitionPage): SettingPage {
	if (!item.page) throw new Error(`Page "${item.name}" has no page factory`);
	const page = item.page() as unknown as SettingPage;
	page.display();
	return page;
}
