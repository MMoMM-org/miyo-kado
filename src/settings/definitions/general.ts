/**
 * General settings definitions (spec 011, PRD F2/F3/F5; replaces
 * tabs/GeneralTab.ts at the Phase 3 cut-over): the headingless Status/Enable
 * rows, then the groups Server, API keys, Rename, Audit logging, Developer
 * and Backup & restore (composed from backup.ts).
 *
 * Plain rows are native controls keyed by BindingKey, so the tab's
 * get/setControlValue route them to SettingsBindings, and their `validate`
 * hooks ask the same bindings. Visibility and locks are predicates Obsidian
 * re-evaluates on refreshDomState(), which fixes defect 4 (View audit log
 * lagging the audit toggle). Rows that need a confirmation or live state are
 * render rows or actions. The import action swaps the whole config through
 * `ctx.replaceConfig`, which fixes defect 5 (stale `plugin.settings`).
 *
 * The API keys group is a slot: T2.3's builder supplies the list.
 */

import type {
	SettingDefinitionItem,
	SettingDefinitionList,
	SettingGroupItem,
	ToggleComponent,
} from 'obsidian';
import type {BindingKey} from '../bindings';
import {reportSaveFailure, type DefinitionContext} from './context';
import {RenameRiskModal} from '../components/RenameRiskModal';
import {backupGroup} from './backup';

type Item = SettingDefinitionItem<BindingKey>;
type GroupItem = SettingGroupItem<BindingKey>;

export const API_KEYS_HEADING = 'API keys';

/**
 * Control keys whose change must be followed by `update()`: the Status render
 * row shows the server state and is only redrawn on a rebuild
 * (refreshDomState re-evaluates predicates, not render rows or descriptions).
 */
export const KEYS_REQUIRING_UPDATE: ReadonlySet<BindingKey> = new Set<BindingKey>(['server.enabled']);

export interface GeneralSlots {
	/** The API keys list, built by definitions/api-key.ts (T2.3). */
	apiKeys: SettingDefinitionList<BindingKey>;
}

const SERVER_ALIASES = ['MCP server', 'HTTP'];
const AUDIT_LOG_FAILED = 'Could not open the audit log';
const AUDIT_ALIASES = ['log', 'history'];
const RENAME_DOCS_URL = 'https://github.com/MMoMM-org/miyo-kado/blob/main/docs/api-reference.md#tool-kado-rename';
const DEBUG_DOCS_URL = 'https://github.com/MMoMM-org/miyo-kado/blob/main/docs/debug-logging.md';

/** Placeholder for the API keys slot until T2.3's list builder exists. */
export function apiKeysPlaceholder(): SettingDefinitionList<BindingKey> {
	return {type: 'list', heading: API_KEYS_HEADING, emptyState: 'No API keys yet', items: []};
}

export function buildGeneralDefinitions(ctx: DefinitionContext, slots: GeneralSlots): Item[] {
	return [
		statusRow(ctx),
		{
			name: 'Enable',
			aliases: [...SERVER_ALIASES, 'start', 'stop'],
			control: {type: 'toggle', key: 'server.enabled'},
		},
		serverGroup(ctx),
		slots.apiKeys,
		renameGroup(ctx),
		auditGroup(ctx),
		developerGroup(),
		backupGroup(ctx),
	];
}

/** `validate` hook delegating to the bindings, so the UI and `set` share one rule. */
function validated(ctx: DefinitionContext, key: BindingKey): (value: unknown) => string | undefined {
	return value => ctx.bindings.validate(key, value);
}

// ── Status / Server ──

function statusRow(ctx: DefinitionContext): Item {
	return {
		name: 'Status',
		aliases: [...SERVER_ALIASES, 'running', 'stopped'],
		render: (setting) => {
			const {server} = ctx.host.getConfig();
			setting.setDesc(ctx.host.isServerRunning() ? `Running on ${server.host}:${server.port}` : 'Stopped');
		},
	};
}

function serverGroup(ctx: DefinitionContext): Item {
	const running = (): boolean => ctx.host.isServerRunning();
	return {
		type: 'group',
		heading: 'Server',
		items: [
			{
				name: 'Connection type',
				desc: 'Locked while the server is running.',
				aliases: SERVER_ALIASES,
				control: {
					type: 'dropdown', key: 'server.connectionType', disabled: running,
					options: {local: 'Local (127.0.0.1)', public: 'Public'},
				},
			},
			{
				name: 'Bind address',
				aliases: SERVER_ALIASES,
				visible: () => ctx.host.getConfig().server.connectionType === 'public' && !running(),
				control: {
					type: 'dropdown', key: 'server.host',
					options: {'0.0.0.0': '0.0.0.0 (all interfaces)', '127.0.0.1': '127.0.0.1 (localhost)'},
				},
			},
			...portAndRateLimitRows(ctx, running),
		],
	};
}

function portAndRateLimitRows(ctx: DefinitionContext, running: () => boolean): GroupItem[] {
	return [
		{
			name: 'Port',
			desc: '1–65535. Locked while the server is running.',
			aliases: SERVER_ALIASES,
			control: {
				type: 'number', key: 'server.port', min: 1, max: 65535, step: 1,
				disabled: running, validate: validated(ctx, 'server.port'),
			},
		},
		{
			name: 'Rate limit (requests per window)',
			desc: 'Max requests per IP within each window. 0 = disabled.',
			aliases: SERVER_ALIASES,
			control: {
				type: 'number', key: 'server.rateLimitMaxRequests', min: 0, step: 1,
				validate: validated(ctx, 'server.rateLimitMaxRequests'),
			},
		},
		{
			name: 'Rate limit window (seconds)',
			desc: 'Length of each rate-limit window before the counter resets',
			aliases: SERVER_ALIASES,
			control: {
				type: 'number', key: 'server.rateLimitWindowSeconds', min: 1, step: 1,
				validate: validated(ctx, 'server.rateLimitWindowSeconds'),
			},
		},
	];
}

// ── Rename ──

const RENAME_OPT_IN = 'Enable rename when auto-update-links is off';

function renameGroup(ctx: DefinitionContext): Item {
	const autoUpdate = (): boolean => ctx.alwaysUpdateLinks();
	return {
		type: 'group',
		heading: 'Rename',
		items: [
			{
				name: 'Rename tool',
				desc: 'Obsidian updates internal links automatically. Renaming is enabled.',
				visible: autoUpdate,
			},
			{
				name: RENAME_OPT_IN,
				desc: renameRiskDesc(),
				visible: () => !autoUpdate(),
				render: (setting) => {
					setting.addToggle(toggle => bindRenameOptIn(ctx, toggle));
				},
			},
			{
				name: 'Rename timeout',
				desc: 'Seconds to wait for the link-update dialog before the call returns (the file is already renamed by then; default 60).',
				visible: () => !autoUpdate() && ctx.host.getConfig().renameWhenLinkUpdateOff,
				control: {
					type: 'number', key: 'renameTimeoutSeconds', min: 1, step: 1,
					validate: validated(ctx, 'renameTimeoutSeconds'),
				},
			},
		],
	};
}

function renameRiskDesc(): DocumentFragment {
	return createFragment((frag) => {
		frag.append('While auto-update-links is off, kado-rename is not exposed. Turn on to expose it anyway — renaming works, but each rename prompts a link-update dialog and inbound links update only when you answer it. ');
		frag.createEl('a', {text: 'Details', href: RENAME_DOCS_URL, attr: {target: '_blank'}});
		frag.append('.');
	});
}

/**
 * Turning the opt-in on needs RenameRiskModal's confirmation first: the toggle
 * snaps back until then, and only the confirm writes (the binding also sets
 * renameWarningAcknowledged). `syncing` ignores the change events Obsidian's
 * setValue fires, so showing a value never re-enters the handler.
 */
function bindRenameOptIn(ctx: DefinitionContext, toggle: ToggleComponent): void {
	let syncing = false;
	const show = (on: boolean): void => {
		syncing = true;
		toggle.setValue(on);
		syncing = false;
	};
	const commit = async (on: boolean): Promise<void> => {
		try {
			await ctx.bindings.set('renameWhenLinkUpdateOff', on);
			ctx.refreshDomState();
		} catch (error) {
			reportSaveFailure(ctx, error);
		}
		show(ctx.host.getConfig().renameWhenLinkUpdateOff);
	};
	show(ctx.host.getConfig().renameWhenLinkUpdateOff);
	toggle.onChange((on) => {
		if (syncing) return;
		if (!on) {
			void commit(false);
			return;
		}
		show(false);
		new RenameRiskModal(ctx.app, {onConfirm: () => void commit(true)}).open();
	});
}

// ── Audit logging / Developer ──

function auditGroup(ctx: DefinitionContext): Item {
	return {
		type: 'group',
		heading: 'Audit logging',
		items: [
			{name: 'Enable audit logging', aliases: AUDIT_ALIASES, control: {type: 'toggle', key: 'audit.enabled'}},
			{
				name: 'Log directory',
				aliases: AUDIT_ALIASES,
				control: {type: 'folder', key: 'audit.logDirectory', placeholder: 'Logs', validate: validated(ctx, 'audit.logDirectory')},
			},
			{
				name: 'Log filename',
				aliases: AUDIT_ALIASES,
				control: {type: 'text', key: 'audit.logFileName', placeholder: 'Kado-audit.log'},
			},
			...auditLimitRows(ctx),
			{
				name: 'View audit log',
				aliases: AUDIT_ALIASES,
				visible: () => ctx.host.getConfig().audit.enabled,
				action: () => void openAuditLog(ctx).catch(error => reportAuditLogFailure(ctx, error)),
			},
		],
	};
}

function auditLimitRows(ctx: DefinitionContext): GroupItem[] {
	return [
		{
			name: 'Max log size',
			desc: 'Size in megabytes at which the log rotates.',
			aliases: AUDIT_ALIASES,
			control: {type: 'number', key: 'audit.maxSizeMb', min: 1, step: 1, validate: validated(ctx, 'audit.maxSizeMb')},
		},
		{
			name: 'Max retained logs',
			desc: 'Number of rotated log files to keep',
			aliases: AUDIT_ALIASES,
			control: {type: 'number', key: 'audit.maxRetainedLogs', min: 1, step: 1, validate: validated(ctx, 'audit.maxRetainedLogs')},
		},
	];
}

async function openAuditLog(ctx: DefinitionContext): Promise<void> {
	const {logDirectory, logFileName} = ctx.host.getConfig().audit;
	const logPath = `${logDirectory}/${logFileName}`;
	if (ctx.app.vault.getFileByPath(logPath)) {
		await ctx.app.workspace.openLinkText(logPath, '');
	} else {
		ctx.notice('Audit log file not found');
	}
}

function reportAuditLogFailure(ctx: DefinitionContext, error: unknown): void {
	console.debug('[Kado] opening the audit log failed', error);
	ctx.notice(AUDIT_LOG_FAILED);
}

function developerGroup(): Item {
	const desc = createFragment((frag) => {
		frag.append('Emit debug messages to the developer console (off by default). Requires the developer tools "Verbose" log level — see ');
		frag.createEl('a', {text: 'Setup guide', href: DEBUG_DOCS_URL, attr: {target: '_blank'}});
		frag.append('.');
	});
	return {
		type: 'group',
		heading: 'Developer',
		items: [{name: 'Debug logging', desc, aliases: ['verbose', 'console'], control: {type: 'toggle', key: 'debugLogging'}}],
	};
}
