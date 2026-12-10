/**
 * Global security page definition (spec 011, PRD F2.4/F3; replaces
 * tabs/GlobalSecurityTab.ts at the Phase 3 cut-over): Access mode, the
 * blacklist zero-rules warning, Open notes, Paths, Tag rules and Search tags,
 * in that order.
 *
 * Access mode and the open-notes toggles are native controls keyed by
 * BindingKey. Their descriptions depend on the list mode and are computed when
 * the tree is built, so `security.listMode` is in
 * SECURITY_KEYS_REQUIRING_UPDATE. The path, tag rule and search tag editors
 * are render rows reusing the existing components (ADR-3); they write into the
 * config arrays and save through `persist`: adding or removing an entry
 * rebuilds the tree, editing one only saves, so typing keeps focus.
 */

import type {
	Setting,
	SettingDefinitionItem,
	SettingDefinitionList,
	SettingDefinitionPage,
	SettingDefinitionRender,
	SettingGroupItem,
} from 'obsidian';
import type {BindingKey} from '../bindings';
import {createDefaultPermissions, type SecurityConfig} from '../../types/canonical';
import {reportSaveFailure, type DefinitionContext} from './context';
import {openNotesWording} from '../components/OpenNotesSection';
import {renderPathEntry, type PathRule} from '../components/PathEntry';
import {renderTagEntry} from '../components/TagEntry';
import {renderTagRulesSection} from '../components/TagRulesSection';

type Item = SettingDefinitionItem<BindingKey>;

/**
 * Control keys whose change must be followed by `update()`: the list mode
 * words Access mode and the open-notes toggles (descriptions are static per
 * build) and drives the page status and warning row.
 */
export const SECURITY_KEYS_REQUIRING_UPDATE: ReadonlySet<BindingKey> = new Set<BindingKey>(['security.listMode']);

/** SDD search aliases; pages have no aliases field, so every row carries them. */
const ALIASES = ['whitelist', 'blacklist', 'paths'];
const WARNING = 'Blacklist with no rules grants full access';
const SEARCH_TAGS_DESC = 'Tags that search may filter by. They do not restrict which notes are accessible — use tag rules for that. Allowed tags from the tag rules are included automatically.';

export function buildSecurityPage(ctx: DefinitionContext): SettingDefinitionPage<BindingKey> {
	return {
		type: 'page',
		name: 'Global security',
		status: () => (isOpenBlacklist(security(ctx)) ? 'warning' : null),
		items: [
			accessModeRow(ctx),
			warningRow(ctx),
			openNotesGroup(ctx),
			pathsList(ctx),
			tagRulesRow(ctx),
			searchTagsList(ctx),
		],
	};
}

function security(ctx: DefinitionContext): SecurityConfig {
	return ctx.host.getConfig().security;
}

/** Parity with the old tab: blacklist mode with no paths and no search tags. */
function isOpenBlacklist(scope: SecurityConfig): boolean {
	return scope.listMode === 'blacklist' && scope.paths.length === 0 && scope.tags.length === 0;
}

/** Saves the config (reporting a failure); a structural change then rebuilds the tree. */
async function persist(ctx: DefinitionContext, structural: boolean): Promise<void> {
	try {
		await ctx.host.saveSettings();
	} catch (error) {
		reportSaveFailure(ctx, error);
	}
	if (structural) ctx.update();
}

/**
 * Draws a component into its own element under the row, with the row's
 * name/desc hidden (the component labels itself). The cleanup removes both,
 * so a row Obsidian reuses is never drawn twice or left without its info.
 */
function hosted(setting: Setting, draw: (el: HTMLElement) => void): () => void {
	setting.infoEl.hidden = true;
	const el = setting.settingEl.createDiv();
	draw(el);
	return () => {
		el.remove();
		setting.infoEl.hidden = false;
	};
}

// ── Access mode / Open notes ──

function accessModeRow(ctx: DefinitionContext): Item {
	const desc = security(ctx).listMode === 'whitelist'
		? 'Only listed paths and tags are accessible'
		: 'Everything except listed paths and tags is accessible';
	return {name: 'Access mode', desc, aliases: ALIASES, control: {type: 'toggle', key: 'security.listMode'}};
}

function warningRow(ctx: DefinitionContext): SettingDefinitionRender {
	return {
		id: 'blacklist-warning',
		name: WARNING,
		aliases: ALIASES,
		visible: () => isOpenBlacklist(security(ctx)),
		render: setting => hosted(setting, (el) => {
			const warning = el.createDiv({cls: 'kado-listmode-warning'});
			warning.setAttribute('role', 'alert');
			warning.createSpan({text: '⚠ ', attr: {'aria-hidden': 'true'}});
			warning.createSpan({text: WARNING});
		}),
	};
}

function openNotesGroup(ctx: DefinitionContext): Item {
	const wording = openNotesWording(security(ctx).listMode, 'global');
	return {
		type: 'group',
		heading: 'Open notes',
		items: [
			{name: 'Active note', desc: wording.active, aliases: ALIASES, control: {type: 'toggle', key: 'security.allowActiveNote'}},
			{name: 'Other open notes', desc: wording.other, aliases: ALIASES, control: {type: 'toggle', key: 'security.allowOtherNotes'}},
		],
	};
}

// ── Paths ──

function pathsList(ctx: DefinitionContext): SettingDefinitionList<BindingKey> {
	return {
		type: 'list',
		heading: 'Paths',
		emptyState: 'No paths yet',
		addItem: {
			name: 'Add path',
			action: () => {
				security(ctx).paths.push({path: '', permissions: createDefaultPermissions()});
				void persist(ctx, true);
			},
		},
		items: security(ctx).paths.map((_, index) => pathRow(ctx, index)),
	};
}

function pathRow(ctx: DefinitionContext, index: number): SettingGroupItem<BindingKey> {
	return {
		id: `path-${index}`,
		name: 'Path',
		aliases: ALIASES,
		render: setting => hosted(setting, (el) => {
			const paths = security(ctx).paths;
			const stored = paths[index];
			const rule: PathRule = {path: stored?.path ?? '', permissions: stored?.permissions ?? createDefaultPermissions()};
			renderPathEntry(el, rule, {
				app: ctx.app,
				onChange: () => {
					paths[index] = {path: rule.path, permissions: rule.permissions};
					void persist(ctx, false);
				},
				onRemove: () => {
					paths.splice(index, 1);
					void persist(ctx, true);
				},
			});
		}),
	};
}

// ── Tag rules / Search tags ──

function tagRulesRow(ctx: DefinitionContext): SettingDefinitionRender {
	return {
		id: 'tag-rules',
		name: 'Tag rules',
		aliases: [...ALIASES, 'tags', 'allow', 'deny'],
		render: setting => hosted(setting, (el) => {
			renderTagRulesSection(el, security(ctx), {
				app: ctx.app,
				onSave: () => void persist(ctx, false),
				onRedisplay: () => ctx.update(),
			});
		}),
	};
}

function searchTagsList(ctx: DefinitionContext): SettingDefinitionList<BindingKey> {
	return {
		type: 'list',
		heading: 'Search tags',
		addItem: {
			name: 'Add search tag',
			action: () => {
				security(ctx).tags.push('');
				void persist(ctx, true);
			},
		},
		items: [
			{id: 'search-tags-about', name: 'About search tags', desc: SEARCH_TAGS_DESC, aliases: [...ALIASES, 'tags']},
			...security(ctx).tags.map((_, index) => searchTagRow(ctx, index)),
		],
	};
}

function searchTagRow(ctx: DefinitionContext, index: number): SettingGroupItem<BindingKey> {
	return {
		id: `search-tag-${index}`,
		name: 'Search tag',
		aliases: [...ALIASES, 'tags'],
		render: setting => hosted(setting, (el) => {
			const tags = security(ctx).tags;
			renderTagEntry(el, tags[index] ?? '', {
				app: ctx.app,
				onChange: (tag) => {
					tags[index] = tag;
					void persist(ctx, false);
				},
				onRemove: () => {
					tags.splice(index, 1);
					void persist(ctx, true);
				},
			});
		}),
	};
}
