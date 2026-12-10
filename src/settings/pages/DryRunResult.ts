/**
 * DryRunResult — the Permission test verdict readout (#83; split out of
 * DryRunForm.ts in spec 011 T3.2 so the form and the result each have one job).
 *
 * Runs the real permission chain and tag access policy via runDryRun (no
 * duplicated logic, read-only, never writes to the vault) and renders
 * ALLOWED/DENIED, the deciding gate and reason, the note tags used for tag
 * rules (#81) and the search-tag scope line into a static result container,
 * which the form rebuilds on every input change.
 */

import {TFolder} from 'obsidian';
import type {App} from 'obsidian';
import {createDefaultGateChain} from '../../core/permission-chain';
import {runDryRun, toSubtreeProbe} from '../../core/dry-run';
import type {DryRunInput} from '../../core/dry-run';
import type {ApiKeyConfig, KadoConfig} from '../../types/canonical';
import {hasTagRules} from '../../core/tag-access';
import {normalizeFrontmatterTags} from '../../core/note-tags';
import {createNoteTagSource} from '../../obsidian/note-tag-source';
import type {DryRunEnv, DryRunState} from './DryRunForm';

/** Renders the verdict + tag-scope readout into the (static) result container. */
export function renderDryRunResult(resultEl: HTMLElement, env: DryRunEnv, state: DryRunState): void {
	resultEl.empty();
	const config = env.getConfig();
	// The ref resolves to the key at run time; a key removed meanwhile has none.
	const key = config.apiKeys.find((k) => k.ref === state.keyRef);
	if (!key) {
		hint(resultEl, 'The selected API key no longer exists. Choose another key.');
		return;
	}
	const missing = missingInputHint(state);
	if (missing) {
		hint(resultEl, missing);
		if (state.tag.trim() !== '') renderTagScope(resultEl, config, key, state);
		return;
	}
	renderVerdict(resultEl, env, config, key, state);
}

function hint(resultEl: HTMLElement, text: string): void {
	resultEl.createEl('p', {cls: 'setting-item-description', text});
}

/** Path-based operations need a path (and rename a target) before a meaningful verdict. */
function missingInputHint(state: DryRunState): string | null {
	if (state.operation !== 'search' && state.path.trim() === '') return 'Enter a path to see the result.';
	if (state.operation === 'rename' && state.target.trim() === '') return 'Enter a target path to see the result.';
	return null;
}

function renderVerdict(resultEl: HTMLElement, env: DryRunEnv, config: KadoConfig, key: ApiKeyConfig, state: DryRunState): void {
	const enteredPath = state.path.trim();
	const input = probeInput(env, key, state);
	const noteTags = resolveNoteTags(env.app, state, enteredPath);
	input.noteTags = noteTags.tags;
	const result = runDryRun(input, config, createDefaultGateChain());

	if (input.path !== enteredPath) {
		hint(resultEl, `Folder selected — tested as its contents (${input.path}).`);
	}
	const verdict = resultEl.createDiv({cls: `kado-dryrun-verdict ${result.allowed ? 'is-allowed' : 'is-denied'}`});
	verdict.createSpan({cls: 'kado-dryrun-badge', text: result.allowed ? 'ALLOWED' : 'DENIED'});
	if (result.mode) verdict.createSpan({cls: 'kado-dryrun-mode', text: result.mode === 'move' ? 'move' : 'rename'});
	if (!result.allowed && result.gate) {
		resultEl.createEl('p', {cls: 'kado-dryrun-gate', text: `Deciding gate: ${result.gate}`});
	}
	resultEl.createEl('p', {cls: 'kado-dryrun-reason', text: result.reason});

	if (hasTagRules(config, key) && state.operation !== 'search') {
		const list = noteTags.tags && noteTags.tags.length > 0 ? noteTags.tags.map((t) => `#${t}`).join(', ') : 'none';
		hint(resultEl, `Note tags used for tag rules (${noteTags.origin}): ${list}`);
	}
	if (state.tag.trim() !== '') renderTagScope(resultEl, config, key, state, result.tagScope);
}

/**
 * The chain input. A whitelisted folder `X` covers its subtree (`X/**`), which
 * does not match the bare folder path — so folder selections are probed as
 * `X/` (see toSubtreeProbe).
 */
function probeInput(env: DryRunEnv, key: ApiKeyConfig, state: DryRunState): DryRunInput {
	const isFolder = (p: string): boolean => env.app.vault.getAbstractFileByPath(p) instanceof TFolder;
	const enteredTarget = state.target.trim();
	return {
		keyId: key.id,
		operation: state.operation,
		dataType: state.dataType,
		path: toSubtreeProbe(state.path.trim(), isFolder(state.path.trim())),
		target: enteredTarget ? toSubtreeProbe(enteredTarget, isFolder(enteredTarget)) : undefined,
		tag: state.tag.trim() || undefined,
	};
}

/**
 * Note tags for the tag-rule verdict: the user's entry when given, else the
 * note's cached tags; a path that does not exist yet counts as untagged.
 * `undefined` tags = the note exists but is not indexed (fail-closed).
 */
function resolveNoteTags(app: App, state: DryRunState, path: string): {tags: string[] | undefined; origin: string} {
	if (state.noteTags.trim() !== '') return {tags: normalizeFrontmatterTags(state.noteTags), origin: 'entered'};
	if (app.vault.getFileByPath(path) === null) return {tags: [], origin: 'new note'};
	return {tags: createNoteTagSource(app).cachedTags(path) ?? undefined, origin: 'from note'};
}

/** Renders the secondary tag-scope line. */
function renderTagScope(
	resultEl: HTMLElement,
	config: KadoConfig,
	key: ApiKeyConfig,
	state: DryRunState,
	precomputed?: 'in-scope' | 'out-of-scope' | 'not-checked',
): void {
	const scope = precomputed ?? runDryRun(
		{keyId: key.id, operation: state.operation, dataType: state.dataType, path: state.path.trim(), tag: state.tag.trim()},
		config, createDefaultGateChain(),
	).tagScope;
	if (scope === 'not-checked') return;
	const inScope = scope === 'in-scope';
	const line = resultEl.createEl('p', {cls: `kado-dryrun-tagscope ${inScope ? 'is-in' : 'is-out'}`});
	line.setText(`Tag #${state.tag.trim().replace(/^#/, '')}: ${inScope ? 'in scope' : 'out of scope'} for this key`);
}
