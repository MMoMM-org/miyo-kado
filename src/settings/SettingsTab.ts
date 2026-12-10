/**
 * KadoSettingsTab — the declarative settings tab (spec 011, ADR-1/ADR-5).
 *
 * A thin shell over the definition builders: it assembles one
 * DefinitionContext, returns the header and the general definitions (with
 * the security page, key list and Permission test page in their slots) from
 * getSettingDefinitions(), and routes every control value through
 * SettingsBindings (validate → write → save → effect). It never draws rows
 * itself; Obsidian renders the tree and re-evaluates predicates on
 * refreshDomState(). Structural changes (server state, list mode, key label/
 * enabled/mode, key creation, import) rebuild the tree with update().
 */

import {App, Notice, PluginSettingTab} from 'obsidian';
import type {SettingDefinitionItem} from 'obsidian';
import type KadoPlugin from '../main';
import {SettingsBindings, type BindingKey, type SettingsHost} from './bindings';
import {reportSaveFailure, type DefinitionContext} from './definitions/context';
import {buildHeaderDefinition} from './definitions/header';
import {buildGeneralDefinitions, KEYS_REQUIRING_UPDATE} from './definitions/general';
import {buildSecurityPage, SECURITY_KEYS_REQUIRING_UPDATE} from './definitions/security';
import {apiKeyRequiresUpdate, buildApiKeysList} from './definitions/api-key';
import {browserJsonFileIo} from './definitions/json-file';
import {buildPermissionTestPage} from './pages/PermissionTestPage';
import {createDryRunState, type DryRunState} from './pages/DryRunForm';
import {KADO_ICON_ID} from './kado-icon';

const READ_FAILED = 'Import failed: could not read the file';

/**
 * Marks an error thrown by the plugin's save, so the tab can tell it apart from a rejected value.
 * persist() in definitions/context.ts logs this wrapper, not the original error; that is in `.reason`.
 */
class SaveFailure extends Error {
	constructor(readonly reason: unknown) {
		super('Could not save Kado settings');
	}
}

/** True when a change to `key` alters rows that only a rebuild redraws (render rows, descs, page names). */
function requiresUpdate(key: BindingKey): boolean {
	return KEYS_REQUIRING_UPDATE.has(key) || SECURITY_KEYS_REQUIRING_UPDATE.has(key) || apiKeyRequiresUpdate(key);
}

export class KadoSettingsTab extends PluginSettingTab {
	icon = KADO_ICON_ID;
	/** Permission test form state; outlives page instances and update() rebuilds. */
	readonly dryRunState: DryRunState = createDryRunState();
	private readonly ctx: DefinitionContext;

	constructor(app: App, private readonly kado: KadoPlugin) {
		super(app, kado);
		const host = this.createHost();
		this.ctx = {
			app,
			manifest: kado.manifest,
			host,
			bindings: new SettingsBindings(host),
			replaceConfig: config => kado.replaceConfig(config),
			createApiKey: label => kado.configManager.generateApiKey(label),
			alwaysUpdateLinks: () => kado.alwaysUpdateLinks(),
			update: () => this.update(),
			refreshDomState: () => this.refreshDomState(),
			openSettings: () => kado.openSettings(),
			notice: message => { new Notice(message); },
			files: browserJsonFileIo(() => { new Notice(READ_FAILED); }),
		};
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const ctx = this.ctx;
		return [
			buildHeaderDefinition(ctx),
			...buildGeneralDefinitions(ctx, {
				securityPage: buildSecurityPage(ctx),
				apiKeys: buildApiKeysList(ctx),
				permissionTestPage: buildPermissionTestPage(ctx, this.dryRunState),
			}),
		];
	}

	getControlValue(key: string): unknown {
		return this.ctx.bindings.get(key as BindingKey);
	}

	/**
	 * Writes through the bindings. A rejected value shows its own message, a
	 * failed save the shared save-failure notice; either way nothing invalid
	 * is stored, and the tree is rebuilt so the controls show the stored values.
	 */
	async setControlValue(key: string, value: unknown): Promise<void> {
		const bindingKey = key as BindingKey;
		try {
			await this.ctx.bindings.set(bindingKey, value);
		} catch (error) {
			if (error instanceof SaveFailure) reportSaveFailure(this.ctx, error.reason);
			else this.ctx.notice(error instanceof Error ? error.message : String(error));
			this.update();
			return;
		}
		if (requiresUpdate(bindingKey)) this.update();
	}

	/** The plugin as SettingsHost, with save errors tagged (read lazily, so test stubs apply). */
	private createHost(): SettingsHost {
		const kado = this.kado;
		return {
			getConfig: () => kado.getConfig(),
			saveSettings: async () => {
				try {
					await kado.saveSettings();
				} catch (error) {
					throw new SaveFailure(error);
				}
			},
			startServer: server => kado.startServer(server),
			stopServer: () => kado.stopServer(),
			isServerRunning: () => kado.isServerRunning(),
			syncServerStatusBar: () => kado.syncServerStatusBar(),
		};
	}
}
