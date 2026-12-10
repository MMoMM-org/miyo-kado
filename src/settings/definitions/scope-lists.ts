/**
 * Scope-aware list builders (spec 011, ADR-3): the Paths list, the Tag rules
 * row and the Search tags list, shared by the Global security page and every
 * per-key page. A ListScope says where the lists live and how a scope narrows
 * the editors (permission ceiling, folder picker, tag picker, list mode), so
 * both pages draw the same components without duplicating their wiring.
 *
 * Every callback re-reads the target through `scope.read()` (an import may
 * have replaced the arrays since the row was drawn) and ignores a row whose
 * entry no longer exists, so a stale row never writes a sparse index. Adding
 * or removing an entry saves and rebuilds the tree; editing one only saves.
 *
 * A pick-only scope (every API key) keeps the old key tab's rules: a path is
 * shown read-only, "Add path" / "Add search tag" open the restricted picker
 * first and add only what was picked, duplicates are refused with a Notice,
 * and a picker with nothing to offer is replaced by a Notice.
 */

import type {SettingDefinitionList, SettingDefinitionRender, SettingGroupItem} from 'obsidian';
import type {BindingKey} from '../bindings';
import {
	createDefaultPermissions,
	type DataTypePermissions,
	type ListMode,
	type PathPermission,
} from '../../types/canonical';
import {hosted, persist, type DefinitionContext} from './context';
import {renderPathEntry, type PathRule} from '../components/PathEntry';
import {renderTagEntry} from '../components/TagEntry';
import {renderTagRulesSection, type TagRuleLists} from '../components/TagRulesSection';
import {TagPickerModal} from '../components/TagPickerModal';
import {VaultFolderModal} from '../components/VaultFolderModal';

/** The lists a scope edits: SecurityConfig or ApiKeyConfig. */
export interface ScopeTarget extends TagRuleLists {
	paths: PathPermission[];
	tags: string[];
}

export interface ListScope {
	/** Returns the live target; called on every render and callback, never cached. */
	read(): ScopeTarget;
	/** Prepended to every row id, keeping ids unique across pages ('' for global). */
	idPrefix: string;
	/** Search aliases carried by every row. */
	aliases: string[];
	/** List mode the permission matrix displays; omitted → matrix default. */
	listMode?(): ListMode;
	/** Permission ceiling for a path entry; omitted or undefined → unbounded. */
	maxPermissionsFor?(path: string): DataTypePermissions | undefined;
	/** Folder subtrees the picker may offer; omitted → whole vault. */
	folderPrefixes?(): string[];
	/** Tags the search tag picker may offer; omitted → all vault tags. */
	availableTags?(): string[];
	/**
	 * Entries are picked, never typed: read-only paths, add opens the picker
	 * first, duplicates refused, Notice when the picker has nothing to offer.
	 * Omitted → free entry (global scope).
	 */
	pickOnly?: boolean;
}

const NO_PATHS = 'No global paths defined in global security. Add paths there first.';
const NO_TAGS = 'No tags defined in global security. Add tags there first.';
const SEARCH_TAGS_DESC = 'Tags that search may filter by. They do not restrict which notes are accessible — use tag rules for that. Allowed tags from the tag rules are included automatically.';

/** Runs `edit` on the list only while `index` is still inside it, then saves. */
function editAt<T>(ctx: DefinitionContext, list: T[], index: number, structural: boolean, edit: (list: T[]) => void): void {
	if (index < 0 || index >= list.length) return;
	edit(list);
	void persist(ctx, structural);
}

// ── Paths ──

export function pathsList(ctx: DefinitionContext, scope: ListScope): SettingDefinitionList<BindingKey> {
	return {
		type: 'list',
		heading: 'Paths',
		emptyState: 'No paths yet',
		addItem: {
			name: 'Add path',
			action: () => (scope.pickOnly ? pickPath(ctx, scope) : addPath(ctx, scope, '')),
		},
		items: scope.read().paths.map((_, index) => pathRow(ctx, scope, index)),
	};
}

/** Adds `path` with default permissions; a pick-only scope refuses a duplicate. */
function addPath(ctx: DefinitionContext, scope: ListScope, path: string): void {
	const paths = scope.read().paths;
	if (scope.pickOnly && paths.some(p => p.path === path)) {
		ctx.notice(`Path '${path}' is already in this list.`);
		return;
	}
	paths.push({path, permissions: createDefaultPermissions()});
	void persist(ctx, true);
}

function pickPath(ctx: DefinitionContext, scope: ListScope): void {
	const prefixes = scope.folderPrefixes?.();
	if (prefixes?.length === 0) {
		ctx.notice(NO_PATHS);
		return;
	}
	new VaultFolderModal(ctx.app, path => addPath(ctx, scope, path), prefixes).open();
}

function pathRow(ctx: DefinitionContext, scope: ListScope, index: number): SettingGroupItem<BindingKey> {
	return {
		id: `${scope.idPrefix}path-${index}`,
		name: 'Path',
		aliases: scope.aliases,
		render: setting => hosted(setting, (el) => {
			const stored = scope.read().paths[index];
			if (stored) drawPathEntry(ctx, scope, index, el, stored);
		}),
	};
}

function drawPathEntry(ctx: DefinitionContext, scope: ListScope, index: number, el: HTMLElement, stored: PathPermission): void {
	const rule: PathRule = {path: stored.path, permissions: stored.permissions};
	renderPathEntry(el, rule, {
		app: ctx.app,
		maxPermissions: scope.maxPermissionsFor?.(stored.path),
		restrictToPrefixes: scope.folderPrefixes?.(),
		listMode: scope.listMode?.(),
		readOnlyPath: scope.pickOnly,
		onChange: () => editAt(ctx, scope.read().paths, index, false, (paths) => {
			const entry = paths[index];
			if (!entry) return;
			entry.path = rule.path;
			entry.permissions = rule.permissions;
		}),
		onRemove: () => editAt(ctx, scope.read().paths, index, true, paths => paths.splice(index, 1)),
	});
}

// ── Tag rules ──

export function tagRulesRow(ctx: DefinitionContext, scope: ListScope): SettingDefinitionRender {
	return {
		id: `${scope.idPrefix}tag-rules`,
		name: 'Tag rules',
		aliases: [...scope.aliases, 'tags', 'allow', 'deny'],
		render: setting => hosted(setting, (el) => {
			renderTagRulesSection(el, liveTagRules(scope), {
				app: ctx.app,
				onSave: () => void persist(ctx, false),
				onRedisplay: () => ctx.update(),
			});
		}),
	};
}

/** A view whose lists are re-read from the scope on every access. */
function liveTagRules(scope: ListScope): TagRuleLists {
	return {
		get tagAllow() { return scope.read().tagAllow; },
		get tagDeny() { return scope.read().tagDeny; },
	};
}

// ── Search tags ──

export function searchTagsList(ctx: DefinitionContext, scope: ListScope): SettingDefinitionList<BindingKey> {
	const aliases = [...scope.aliases, 'tags'];
	return {
		type: 'list',
		heading: 'Search tags',
		addItem: {
			name: 'Add search tag',
			action: () => (scope.pickOnly ? pickSearchTag(ctx, scope) : addSearchTag(ctx, scope, '')),
		},
		items: [
			{id: `${scope.idPrefix}search-tags-about`, name: 'About search tags', desc: SEARCH_TAGS_DESC, aliases},
			...scope.read().tags.map((_, index) => searchTagRow(ctx, scope, index)),
		],
	};
}

/** Adds `tag`; a pick-only scope refuses a duplicate. */
function addSearchTag(ctx: DefinitionContext, scope: ListScope, tag: string): void {
	const tags = scope.read().tags;
	if (scope.pickOnly && tags.includes(tag)) {
		ctx.notice(`Tag '#${tag}' is already in this list.`);
		return;
	}
	tags.push(tag);
	void persist(ctx, true);
}

function pickSearchTag(ctx: DefinitionContext, scope: ListScope): void {
	const available = scope.availableTags?.();
	if (available?.length === 0) {
		ctx.notice(NO_TAGS);
		return;
	}
	new TagPickerModal(ctx.app, tag => addSearchTag(ctx, scope, tag), available).open();
}

function searchTagRow(ctx: DefinitionContext, scope: ListScope, index: number): SettingGroupItem<BindingKey> {
	return {
		id: `${scope.idPrefix}search-tag-${index}`,
		name: 'Search tag',
		aliases: [...scope.aliases, 'tags'],
		render: setting => hosted(setting, (el) => {
			renderTagEntry(el, scope.read().tags[index] ?? '', {
				app: ctx.app,
				availableTags: scope.availableTags?.(),
				onChange: tag => editAt(ctx, scope.read().tags, index, false, (tags) => { tags[index] = tag; }),
				onRemove: () => editAt(ctx, scope.read().tags, index, true, tags => tags.splice(index, 1)),
			});
		}),
	};
}
