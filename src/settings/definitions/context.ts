/**
 * DefinitionContext — everything the declarative settings builders need
 * (spec 011, Phase 2), passed in so the builders are testable without the
 * settings tab or the plugin. KadoSettingsTab assembles one in Phase 3.
 *
 * Builders read state lazily through it (predicates, render callbacks and
 * actions run long after the tree is built), so it exposes getters and
 * actions, never snapshots.
 */

import type {App, PluginManifest} from 'obsidian';
import type {SettingsBindings, SettingsHost} from '../bindings';
import type {KadoConfig} from '../../types/canonical';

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
	/** Obsidian's "Automatically update internal links"; read on every evaluation. */
	alwaysUpdateLinks(): boolean;
	/** Rebuilds the definition tree (structural changes). */
	update(): void;
	/** Re-evaluates `visible`/`disabled` predicates in place. */
	refreshDomState(): void;
	notice(message: string): void;
	files: JsonFileIo;
}

const SAVE_FAILED = 'Could not save Kado settings';

/** Logs a failed settings save and tells the user; shared by every definition builder. */
export function reportSaveFailure(ctx: DefinitionContext, error: unknown): void {
	console.debug('[Kado] settings save failed', error);
	ctx.notice(SAVE_FAILED);
}
