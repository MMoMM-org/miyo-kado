/**
 * API key list and per-key pages (spec 011, PRD F2.4/F4; SDD ADR-2, ADR-3,
 * ADR-5).
 *
 * The API keys `list` fills general.ts's slot: "Create API key" plus one
 * `page` per key. A page is identified by the key's `ref`, never its secret,
 * so renaming or regenerating keeps the user on the same page (defects 1–3).
 * Every callback looks the key up by ref at call time, so a page whose key was
 * removed meanwhile writes nowhere.
 *
 * Enabled, access mode and open notes are native controls bound to
 * `key:<ref>.<field>`. Name, secret + Copy, Regenerate and Delete are render
 * rows (the name commits on blur/Enter, so typing keeps focus). Paths, tag
 * rules and search tags come from scope-lists.ts with a pick-only per-key
 * scope bounded by global security. Structural changes save, then `update()`;
 * a failed save is reported and the in-memory change rolled back.
 */

import type {
	ButtonComponent,
	Setting,
	SettingDefinitionItem,
	SettingDefinitionList,
	SettingDefinitionPage,
	SettingDefinitionRender,
	SettingGroupItem,
} from 'obsidian';
import type {BindingKey} from '../bindings';
import type {ApiKeyConfig, SecurityConfig} from '../../types/canonical';
import {generateKeySecret} from '../../core/config-manager';
import {folderPrefixOf} from '../../core/glob-match';
import {findMostSpecificEntry} from '../../core/gates/scope-resolver';
import {reportSaveFailure, type DefinitionContext} from './context';
import {API_KEYS_HEADING} from './general';
import {pathsList, searchTagsList, tagRulesRow, type ListScope, type ScopeTarget} from './scope-lists';
import {ConfirmModal} from '../components/ConfirmModal';
import {openNotesWording} from '../components/OpenNotesSection';

type Item = SettingDefinitionItem<BindingKey>;
type GroupItem = SettingGroupItem<BindingKey>;

/** SDD search aliases; pages and lists have no aliases field, so every row carries them. */
export const API_KEY_ALIASES = ['token', 'key', 'credential', 'bearer', 'MCP', 'secret'];

/**
 * Per-key fields whose change must be followed by `update()`: the label names
 * the page, `enabled` drives the list's "Disabled" display value and the list
 * mode words Access mode and the open-notes toggles (static per build).
 */
const KEY_FIELDS_REQUIRING_UPDATE: ReadonlySet<string> = new Set(['label', 'enabled', 'listMode']);
const KEY_CONTROL = /^key:[^.]+\.([A-Za-z]+)$/;

/** True for a `key:<ref>.<field>` control whose change needs a rebuild (any key). */
export function apiKeyRequiresUpdate(key: BindingKey): boolean {
	const field = KEY_CONTROL.exec(key)?.[1];
	return field !== undefined && KEY_FIELDS_REQUIRING_UPDATE.has(field);
}

const NEW_KEY_LABEL = 'New key';
const CREATED = 'API key created — open it below to set permissions';
const REGENERATED = 'Key regenerated — copy the new value';
const COPY_FAILED = 'Failed to copy to clipboard';
const COPIED_RESET_MS = 1500;

export function buildApiKeysList(ctx: DefinitionContext): SettingDefinitionList<BindingKey> {
	return {
		type: 'list',
		heading: API_KEYS_HEADING,
		emptyState: 'No API keys yet',
		addItem: {name: 'Create API key', action: () => void createKey(ctx)},
		items: ctx.host.getConfig().apiKeys.map(key => keyPage(ctx, key)),
	};
}

// ── Shared helpers ──

function liveKey(ctx: DefinitionContext, ref: string): ApiKeyConfig | undefined {
	return ctx.host.getConfig().apiKeys.find(k => k.ref === ref);
}

function globalSecurity(ctx: DefinitionContext): SecurityConfig {
	return ctx.host.getConfig().security;
}

/** Saves; reports a failure and returns false so the caller can roll back. */
async function saved(ctx: DefinitionContext): Promise<boolean> {
	try {
		await ctx.host.saveSettings();
		return true;
	} catch (error) {
		reportSaveFailure(ctx, error);
		return false;
	}
}

/** Adds a button to a render row; the returned cleanup removes it (rows can be reused). */
function addRowButton(setting: Setting, build: (button: ButtonComponent) => void): () => void {
	let added: ButtonComponent | undefined;
	setting.addButton((button) => {
		added = button;
		build(button);
	});
	return () => added?.buttonEl.remove();
}

// ── Create ──

async function createKey(ctx: DefinitionContext): Promise<void> {
	const {ref} = ctx.createApiKey(NEW_KEY_LABEL);
	const ok = await saved(ctx);
	if (!ok) {
		const config = ctx.host.getConfig();
		config.apiKeys = config.apiKeys.filter(k => k.ref !== ref);
	}
	ctx.host.syncServerStatusBar();
	if (ok) ctx.notice(CREATED);
	ctx.update();
}

// ── Key page ──

function keyPage(ctx: DefinitionContext, key: ApiKeyConfig): SettingDefinitionPage<BindingKey> {
	const {ref} = key;
	return {
		type: 'page',
		id: ref,
		name: key.label || 'Unnamed key',
		...(key.enabled ? {} : {displayValue: 'Disabled'}),
		items: [
			managementGroup(ctx, ref),
			permissionsGroup(ctx, key),
			...scopeLists(ctx, keyScope(ctx, ref)),
			dangerZone(ctx, ref),
		],
	};
}

function scopeLists(ctx: DefinitionContext, scope: ListScope): Item[] {
	return [pathsList(ctx, scope), tagRulesRow(ctx, scope), searchTagsList(ctx, scope)];
}

/** Writes to a removed key land here and are dropped. */
function detachedTarget(): ScopeTarget {
	return {paths: [], tags: [], tagAllow: [], tagDeny: []};
}

/**
 * The key's lists, bounded by global security: the matrix is capped by the
 * most specific global path covering the key path as a folder subtree
 * (trailing slash, so 'X' is covered by 'X/**'), the folder picker offers the
 * global paths' folder prefixes and the tag picker the global search tags.
 */
function keyScope(ctx: DefinitionContext, ref: string): ListScope {
	return {
		read: () => liveKey(ctx, ref) ?? detachedTarget(),
		idPrefix: `${ref}-`,
		aliases: API_KEY_ALIASES,
		listMode: () => liveKey(ctx, ref)?.listMode ?? 'whitelist',
		maxPermissionsFor: (path) => {
			const probe = path.endsWith('/') ? path : `${path}/`;
			return findMostSpecificEntry(globalSecurity(ctx).paths, probe)?.permissions;
		},
		folderPrefixes: () => [...new Set(globalSecurity(ctx).paths.map(p => folderPrefixOf(p.path)))],
		availableTags: () => globalSecurity(ctx).tags,
		pickOnly: true,
	};
}

// ── Key management: name, enabled, secret, regenerate ──

function managementGroup(ctx: DefinitionContext, ref: string): Item {
	return {
		type: 'group',
		heading: 'Key management',
		items: [
			nameRow(ctx, ref),
			{
				name: 'Enabled',
				desc: 'Requests with a switched-off key are refused.',
				aliases: API_KEY_ALIASES,
				control: {type: 'toggle', key: `key:${ref}.enabled`},
			},
			secretRow(ctx, ref),
			regenerateRow(ctx, ref),
		],
	};
}

function nameRow(ctx: DefinitionContext, ref: string): SettingDefinitionRender {
	return {
		id: `${ref}-name`,
		name: 'Key name',
		aliases: API_KEY_ALIASES,
		render: (setting) => {
			let input: HTMLInputElement | undefined;
			setting.addText((text) => {
				input = text.inputEl;
				text.setValue(liveKey(ctx, ref)?.label ?? '');
			});
			if (input) bindLabelCommit(ctx, ref, input);
			return () => input?.remove();
		},
	};
}

/** Commits the label on blur or Enter (never per keystroke), then rebuilds. */
function bindLabelCommit(ctx: DefinitionContext, ref: string, input: HTMLInputElement): void {
	const commit = async (): Promise<void> => {
		if (input.value === liveKey(ctx, ref)?.label) return;
		try {
			await ctx.bindings.set(`key:${ref}.label`, input.value);
			ctx.update();
		} catch (error) {
			reportSaveFailure(ctx, error);
			input.value = liveKey(ctx, ref)?.label ?? '';
		}
	};
	input.addEventListener('blur', () => void commit());
	input.addEventListener('keydown', (event) => {
		if (event.key === 'Enter') void commit();
	});
}

/** The secret lives only in this row's DOM, never in a definition field. */
function secretRow(ctx: DefinitionContext, ref: string): SettingDefinitionRender {
	return {
		id: `${ref}-secret`,
		name: 'API key',
		aliases: API_KEY_ALIASES,
		render: (setting) => {
			const display = setting.descEl.createSpan({cls: 'kado-key-display', text: liveKey(ctx, ref)?.id ?? ''});
			const timer = {handle: null as number | null};
			const removeButton = addRowButton(setting, (button) => {
				button.setButtonText('Copy');
				button.buttonEl.setAttribute('aria-live', 'polite');
				button.onClick(() => copySecret(ctx, ref, button, timer));
			});
			return () => {
				if (timer.handle !== null) window.clearTimeout(timer.handle);
				display.remove();
				removeButton();
			};
		},
	};
}

function copySecret(ctx: DefinitionContext, ref: string, button: ButtonComponent, timer: {handle: number | null}): void {
	const secret = liveKey(ctx, ref)?.id;
	if (secret === undefined) return;
	navigator.clipboard.writeText(secret).then(
		() => {
			button.setButtonText('Copied!');
			if (timer.handle !== null) window.clearTimeout(timer.handle);
			timer.handle = window.setTimeout(() => {
				timer.handle = null;
				button.setButtonText('Copy');
			}, COPIED_RESET_MS);
		},
		() => ctx.notice(COPY_FAILED),
	);
}

function regenerateRow(ctx: DefinitionContext, ref: string): SettingDefinitionRender {
	return {
		id: `${ref}-regenerate`,
		name: 'Regenerate key',
		desc: 'Replaces the secret. Old key is immediately invalidated.',
		aliases: API_KEY_ALIASES,
		render: setting => addRowButton(setting, (button) => {
			button.setButtonText('Regenerate').setDestructive().onClick(() => {
				new ConfirmModal(
					ctx.app,
					'Regenerate API key?',
					'The old key will be invalidated immediately. Connected clients will need the new key.',
					() => regenerate(ctx, ref),
				).open();
			});
		}),
	};
}

/** New secret, same ref: the page stays open and shows the new value. */
async function regenerate(ctx: DefinitionContext, ref: string): Promise<void> {
	const key = liveKey(ctx, ref);
	if (!key) return;
	const previous = key.id;
	key.id = generateKeySecret();
	if (await saved(ctx)) ctx.notice(REGENERATED);
	else key.id = previous;
	ctx.update();
}

// ── Permissions: access mode, open notes ──

function permissionsGroup(ctx: DefinitionContext, key: ApiKeyConfig): Item {
	const {ref, listMode} = key;
	const wording = openNotesWording(listMode, 'key');
	const modeDesc = listMode === 'whitelist'
		? 'Only listed paths and tags are accessible for this key'
		: 'Everything except listed paths and tags is accessible for this key';
	const rows: GroupItem[] = [
		{name: 'Access mode', desc: modeDesc, aliases: API_KEY_ALIASES, control: {type: 'toggle', key: `key:${ref}.listMode`}},
		{name: 'Active note', desc: wording.active, aliases: API_KEY_ALIASES, control: {type: 'toggle', key: `key:${ref}.allowActiveNote`}},
		{name: 'Other open notes', desc: wording.other, aliases: API_KEY_ALIASES, control: {type: 'toggle', key: `key:${ref}.allowOtherNotes`}},
	];
	return {type: 'group', heading: 'Permissions', items: rows};
}

// ── Danger zone ──

function dangerZone(ctx: DefinitionContext, ref: string): Item {
	return {
		type: 'group',
		heading: 'Danger zone',
		cls: 'kado-danger-zone',
		items: [{
			id: `${ref}-delete`,
			name: 'Delete API key',
			desc: 'This cannot be undone.',
			aliases: API_KEY_ALIASES,
			render: setting => addRowButton(setting, (button) => {
				button.setButtonText('Delete key').setDestructive().onClick(() => {
					new ConfirmModal(
						ctx.app,
						`Delete API key '${liveKey(ctx, ref)?.label ?? ''}'?`,
						'This cannot be undone. All permissions for this key will be lost.',
						() => deleteKey(ctx, ref),
					).open();
				});
			}),
		}],
	};
}

/**
 * Removes the key, then reopens Kado's settings: Obsidian would otherwise
 * leave the user on the deleted key's empty page. A failed save restores the
 * key and stays on its page. A key already removed meanwhile needs no save,
 * status bar sync, rebuild or navigation.
 */
async function deleteKey(ctx: DefinitionContext, ref: string): Promise<void> {
	if (!liveKey(ctx, ref)) return;
	const config = ctx.host.getConfig();
	const before = config.apiKeys;
	config.apiKeys = before.filter(k => k.ref !== ref);
	const ok = await saved(ctx);
	if (!ok) config.apiKeys = before;
	ctx.host.syncServerStatusBar();
	ctx.update();
	if (ok) ctx.openSettings();
}
