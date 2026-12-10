/**
 * Backup & restore settings group (spec 011, PRD F5): export the whole config
 * as a JSON file and import it selectively. Split out of general.ts so the
 * import pipeline (replace -> save -> restart -> status bar -> update -> Notice)
 * lives and is tested on its own. The import swaps the config through
 * `ctx.replaceConfig`, which fixes defect 5 (stale `plugin.settings`).
 *
 * Import is a render row with its own button, not an `action` row: Electron
 * shows the file chooser only inside a user activation, and Obsidian runs
 * action rows without a usable one, so the picker must open synchronously in
 * the button's click handler.
 */

import type {ButtonComponent, Setting, SettingDefinitionItem, SettingDefinitionRender} from 'obsidian';
import type {BindingKey} from '../bindings';
import {reportSaveFailure, type DefinitionContext} from './context';
import {ImportConfigModal} from '../components/ImportConfigModal';
import {
	applyImport,
	exportConfig,
	parseImport,
	type ImportChanges,
	type ImportSelection,
	type ParseResult,
} from '../../core/config-portability';
import type {KadoConfig} from '../../types/canonical';

type Item = SettingDefinitionItem<BindingKey>;

export function backupGroup(ctx: DefinitionContext): Item {
	const exportDesc = createFragment((frag) => {
		frag.append('Download the whole configuration as a JSON file. ');
		frag.createEl('strong', {text: 'The file contains your API key secrets — store it securely and never share it.'});
	});
	return {
		type: 'group',
		heading: 'Backup & restore',
		items: [
			{name: 'Export configuration', desc: exportDesc, aliases: ['backup'], action: el => exportConfiguration(ctx, el)},
			importRow(ctx),
		],
	};
}

function importRow(ctx: DefinitionContext): SettingDefinitionRender {
	return {
		name: 'Import configuration',
		desc: 'Restore from an exported file. You choose which sections to apply; nothing changes until you confirm.',
		aliases: ['restore'],
		render: (setting: Setting) => {
			let added: ButtonComponent | undefined;
			setting.addButton((button) => {
				added = button;
				button.setButtonText('Import').onClick(() => importConfiguration(ctx));
			});
			return () => added?.buttonEl.remove();
		},
	};
}

function exportConfiguration(ctx: DefinitionContext, el: HTMLElement): void {
	const envelope = exportConfig(ctx.host.getConfig(), Date.now());
	ctx.files.downloadJson(el, 'kado-config.json', JSON.stringify(envelope, null, 2));
	ctx.notice('Configuration exported — the file contains secret keys, keep it safe');
}

/** Must run synchronously inside the click: the picker needs its user activation. */
function importConfiguration(ctx: DefinitionContext): void {
	ctx.files.pickJsonFile((text) => {
		const parsed = parseImportText(text);
		if (!parsed.ok) {
			ctx.notice(`Import failed: ${parsed.error}`);
			return;
		}
		new ImportConfigModal(ctx.app, {
			summary: parsed.summary,
			onConfirm: selection => void applyImported(ctx, parsed.config, selection).catch(error => reportImportFailure(ctx, error)),
		}).open();
	});
}

function reportImportFailure(ctx: DefinitionContext, error: unknown): void {
	console.debug('[Kado] import follow-up failed', error);
	ctx.notice('Import was saved, but refreshing the settings failed');
}

function parseImportText(text: string): ParseResult {
	try {
		return parseImport(JSON.parse(text));
	} catch {
		return {ok: false, error: 'file is not valid JSON'};
	}
}

/** Replace → save (rolled back on failure) → restart if needed → status bar → update → Notice. */
async function applyImported(ctx: DefinitionContext, incoming: KadoConfig, selection: ImportSelection): Promise<void> {
	const previous = ctx.host.getConfig();
	const {config: merged, changes} = applyImport(previous, incoming, selection);
	ctx.replaceConfig(merged);
	try {
		await ctx.host.saveSettings();
	} catch (error) {
		ctx.replaceConfig(previous);
		reportSaveFailure(ctx, error);
		return;
	}
	if (changes.general) await restartIfRunning(ctx, merged);
	ctx.host.syncServerStatusBar();
	ctx.update();
	ctx.notice(summarizeImportChanges(changes));
}

/** Applies imported server settings live; a failed start is reported, not thrown. */
async function restartIfRunning(ctx: DefinitionContext, merged: KadoConfig): Promise<void> {
	const {host} = ctx;
	if (!host.isServerRunning()) return;
	try {
		await host.stopServer();
		if (merged.server.enabled) await host.startServer(merged.server);
	} catch (error) {
		console.debug('[Kado] server restart after import failed', error);
		ctx.notice('Imported, but the server could not be restarted');
	}
}

/** Builds a human-readable Notice message from the applied import changes. */
function summarizeImportChanges(changes: ImportChanges): string {
	const parts: string[] = [];
	if (changes.general) parts.push('general settings');
	if (changes.security) parts.push('global security');
	if (changes.keysAdded) parts.push(`${changes.keysAdded} key(s) added`);
	if (changes.keysReplaced) parts.push(`${changes.keysReplaced} key(s) replaced`);
	return parts.length > 0 ? `Imported: ${parts.join(', ')}` : 'Nothing was selected to import';
}
