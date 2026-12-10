/**
 * Global security page definition (spec 011, PRD F2.4/F3): Access mode, the
 * blacklist zero-rules warning, Open notes, Paths, Tag rules and Search tags,
 * in that order.
 *
 * Access mode (a whitelist/blacklist dropdown) and the open-notes toggles are
 * native controls keyed by BindingKey. The open-notes descriptions and the
 * warning depend on the list mode and are computed when the tree is built, so
 * `security.listMode` is in SECURITY_KEYS_REQUIRING_UPDATE. Access mode's own
 * description is static: Obsidian does not redraw the description of the row
 * the user just changed, so the dropdown options name the mode instead.
 *
 * The path, tag rule and search tag editors are render rows reusing the
 * existing components (ADR-3); they write into the config arrays through the
 * shared scope-aware builders (scope-lists.ts) with the unrestricted global
 * scope.
 */

import type {SettingDefinitionItem, SettingDefinitionPage, SettingDefinitionRender} from 'obsidian';
import type {BindingKey} from '../bindings';
import type {ListMode, SecurityConfig} from '../../types/canonical';
import {hosted, type DefinitionContext} from './context';
import {pathsList, searchTagsList, tagRulesRow, type ListScope} from './scope-lists';
import {openNotesWording} from '../components/OpenNotesSection';

type Item = SettingDefinitionItem<BindingKey>;

/**
 * Control keys whose change must be followed by `update()`: the list mode
 * words the open-notes toggles (descriptions are static per build) and drives
 * the page status and warning row.
 */
export const SECURITY_KEYS_REQUIRING_UPDATE: ReadonlySet<BindingKey> = new Set<BindingKey>(['security.listMode']);

/** SDD search aliases; pages have no aliases field, so every row carries them. */
const ALIASES = ['whitelist', 'blacklist', 'paths'];
const WARNING = 'Blacklist with no rules grants full access';

/** Access mode dropdown options (global page and key pages), keyed by ListMode. */
export const ACCESS_MODE_OPTIONS: Record<ListMode, string> = {
	whitelist: 'Whitelist: only listed paths and tags',
	blacklist: 'Blacklist: everything except listed paths and tags',
};

export function buildSecurityPage(ctx: DefinitionContext): SettingDefinitionPage<BindingKey> {
	return {
		type: 'page',
		name: 'Global security',
		status: () => (isOpenBlacklist(security(ctx)) ? 'warning' : null),
		items: [
			accessModeRow(),
			warningRow(ctx),
			openNotesGroup(ctx),
			...scopeLists(ctx, globalScope(ctx)),
		],
	};
}

function scopeLists(ctx: DefinitionContext, scope: ListScope): Item[] {
	return [pathsList(ctx, scope), tagRulesRow(ctx, scope), searchTagsList(ctx, scope)];
}

function security(ctx: DefinitionContext): SecurityConfig {
	return ctx.host.getConfig().security;
}

/** An open blacklist: blacklist mode with no paths and no search tags. */
function isOpenBlacklist(scope: SecurityConfig): boolean {
	return scope.listMode === 'blacklist' && scope.paths.length === 0 && scope.tags.length === 0;
}

/** The global scope: unbounded matrix, unrestricted pickers, ids without prefix. */
function globalScope(ctx: DefinitionContext): ListScope {
	return {read: () => security(ctx), idPrefix: '', aliases: ALIASES};
}

// ── Access mode / Open notes ──

function accessModeRow(): Item {
	return {
		name: 'Access mode',
		desc: 'Which paths and tags a client may access',
		aliases: ALIASES,
		control: {type: 'dropdown', key: 'security.listMode', options: ACCESS_MODE_OPTIONS},
	};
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
