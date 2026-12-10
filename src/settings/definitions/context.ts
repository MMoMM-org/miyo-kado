/**
 * DefinitionContext — everything the declarative settings builders need
 * (spec 011, Phase 2), passed in so the builders are testable without the
 * settings tab or the plugin. KadoSettingsTab assembles one in Phase 3.
 *
 * Builders read state lazily through it (predicates, render callbacks and
 * actions run long after the tree is built), so it exposes getters and
 * actions, never snapshots.
 */

import type {App, PluginManifest, Setting} from 'obsidian';
import type {SettingsBindings, SettingsHost} from '../bindings';
import type {ApiKeyConfig, KadoConfig} from '../../types/canonical';

/** Browser file I/O for backup & restore; injectable so tests need no real download or picker. */
export interface JsonFileIo {
	/** Downloads `contents` as `filename`; `host` supplies the owning document. */
	downloadJson(host: HTMLElement, filename: string, contents: string): void;
	/** Lets the user pick one JSON file and passes its text to `onRead`; a cancelled pick never calls it. */
	pickJsonFile(onRead: (text: string) => void): void;
}

export interface DefinitionContext {
	/** For modals and vault/workspace access. */
	app: App;
	manifest: PluginManifest;
	/** Config getter, persistence and server/status-bar actions (same host the bindings use). */
	host: SettingsHost;
	/** The single read/validate/write/effect path for controls. */
	bindings: SettingsBindings;
	/**
	 * Swaps in a whole new config object (import): ConfigManager.replaceConfig
	 * AND `plugin.settings` reassignment (defect 5). Does not save.
	 */
	replaceConfig(config: KadoConfig): void;
	/**
	 * Adds a new API key to the live config (ConfigManager.generateApiKey: new
	 * secret, unique ref) and returns it. Does not save.
	 */
	createApiKey(label: string): ApiKeyConfig;
	/** Obsidian's "Automatically update internal links"; read on every evaluation. */
	alwaysUpdateLinks(): boolean;
	/** Rebuilds the definition tree (structural changes). */
	update(): void;
	/** Re-evaluates `visible`/`disabled` predicates in place. */
	refreshDomState(): void;
	/**
	 * Reopens Kado's settings tab at its top level. Obsidian has no public API
	 * to leave a settings page, so a deleted key's page is left this way.
	 */
	openSettings(): void;
	notice(message: string): void;
	files: JsonFileIo;
}

const SAVE_FAILED = 'Could not save Kado settings';

/** Logs a failed settings save and tells the user; shared by every definition builder. */
export function reportSaveFailure(ctx: DefinitionContext, error: unknown): void {
	console.debug('[Kado] settings save failed', error);
	ctx.notice(SAVE_FAILED);
}

/** Saves the config (reporting a failure); a structural change then rebuilds the tree. */
export async function persist(ctx: DefinitionContext, structural: boolean): Promise<void> {
	try {
		await ctx.host.saveSettings();
	} catch (error) {
		reportSaveFailure(ctx, error);
	}
	if (structural) ctx.update();
}

/**
 * Draws a component into its own element under a render row, with the row's
 * name/desc hidden (the component labels itself). The cleanup removes both,
 * so a row Obsidian reuses is never drawn twice or left without its info.
 */
export function hosted(setting: Setting, draw: (el: HTMLElement) => void): () => void {
	setting.infoEl.hidden = true;
	const el = setting.settingEl.createDiv();
	draw(el);
	return () => {
		el.remove();
		setting.infoEl.hidden = false;
	};
}
