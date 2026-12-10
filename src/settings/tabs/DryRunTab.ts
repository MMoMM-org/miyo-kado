/**
 * DryRunTab — the "Permission test" form renderer (#83), shared by the old
 * settings tab and the declarative Permission test page (spec 011, ADR-3).
 *
 * Lets the user pick a key + operation + data type + path (+ optional note tags
 * and search tag) and see, live, whether that request would be ALLOWED or
 * DENIED, which gate decided and why — running the real permission chain and
 * tag access policy via runDryRun (no duplicated logic, read-only, never writes
 * to the vault). Note tags default to the note's cached tags (#81).
 *
 * Form state lives outside the form (passed in as `state`, owned by the
 * settings tab) so it survives re-renders, page switches and switching the
 * selected key. The key is selected by its non-secret `ref` (ADR-2), so no
 * secret reaches the DOM; the secret is looked up only when the chain runs.
 * Recomputation writes into a static result container — never a full
 * redisplay — so text inputs keep focus. mountDryRunForm returns a disposer
 * that closes the path/tag suggesters of the current render.
 */

import {Setting, TFolder} from 'obsidian';
import type {App} from 'obsidian';
import type KadoPlugin from '../../main';
import {createDefaultGateChain} from '../../core/permission-chain';
import {runDryRun, toSubtreeProbe} from '../../core/dry-run';
import type {DryRunInput, DryRunOperation} from '../../core/dry-run';
import type {ApiKeyConfig, KadoConfig, ReadDataType} from '../../types/canonical';
import {hasTagRules} from '../../core/tag-access';
import {normalizeFrontmatterTags} from '../../core/note-tags';
import {createNoteTagSource} from '../../obsidian/note-tag-source';
import {PathInputSuggest} from '../components/PathInputSuggest';
import {TagInputSuggest} from '../components/TagInputSuggest';

/** Persisted form state for the dry-run form (held on the settings tab instance). */
export interface DryRunState {
	/** The selected key's non-secret ref (ADR-2), never its secret id. */
	keyRef?: string;
	operation: DryRunOperation;
	dataType: ReadDataType;
	path: string;
	target: string;
	tag: string;
	/** User-entered note tags (comma/space separated). Empty = use the note's own tags. */
	noteTags: string;
}

/** What the form reads: the app (vault, suggesters) and the live config. */
export interface DryRunEnv {
	app: App;
	getConfig(): KadoConfig;
}

export interface DryRunFormOptions {
	/** Draws a "Permission test" heading; off on the page, whose titlebar already names it. */
	heading: boolean;
}

/** Fresh default dry-run form state. */
export function createDryRunState(): DryRunState {
	return {operation: 'read', dataType: 'note', path: '', target: '', tag: '', noteTags: ''};
}

const OPERATIONS: {value: DryRunOperation; label: string}[] = [
	{value: 'read', label: 'Read'},
	{value: 'create', label: 'Create'},
	{value: 'update', label: 'Update'},
	{value: 'delete', label: 'Delete'},
	{value: 'rename', label: 'Rename / move'},
	{value: 'search', label: 'Search'},
];

/** Data-type options valid for each operation (search uses none). */
function dataTypesFor(operation: DryRunOperation): {value: ReadDataType; label: string}[] {
	const all: {value: ReadDataType; label: string}[] = [
		{value: 'note', label: 'Note'},
		{value: 'frontmatter', label: 'Frontmatter'},
		{value: 'file', label: 'File (binary)'},
		{value: 'dataview-inline-field', label: 'Dataview inline field'},
		{value: 'tags', label: 'Tags'},
	];
	switch (operation) {
		case 'read': return all;
		case 'create':
		case 'update': return all.filter((d) => d.value !== 'tags');
		case 'delete': return all.filter((d) => d.value === 'note' || d.value === 'frontmatter' || d.value === 'file');
		case 'rename': return all.filter((d) => d.value === 'note' || d.value === 'file');
		case 'search': return [];
	}
}


/** A suggester the form must close when it is redrawn or disposed. */
interface Closeable {
	close(): void;
}

/** One mounted form: where it draws, what it reads, and its re-render hooks. */
interface DryRunForm {
	containerEl: HTMLElement;
	env: DryRunEnv;
	state: DryRunState;
	options: DryRunFormOptions;
	track(suggester: Closeable): void;
	/** Structural redraw (operation switch alters data-type options + visible fields). */
	rerender(): void;
	/** Rebuilds only the result container; assigned once it exists. */
	recompute(): void;
}

/**
 * Draws the form into `containerEl` and returns a disposer that closes the
 * suggesters of the current render. A redraw closes the previous ones first.
 */
export function mountDryRunForm(
	containerEl: HTMLElement,
	env: DryRunEnv,
	state: DryRunState,
	options: DryRunFormOptions = {heading: false},
): () => void {
	const suggesters: Closeable[] = [];
	const dispose = (): void => {
		for (const suggester of suggesters.splice(0)) suggester.close();
	};
	const form: DryRunForm = {
		containerEl, env, state, options,
		track: (suggester) => suggesters.push(suggester),
		rerender: () => {
			dispose();
			drawForm(form);
		},
		recompute: () => {},
	};
	drawForm(form);
	return dispose;
}

/** The old settings tab's entry point (removed with the tab at the Phase 3 cut-over). */
export function renderDryRunTab(containerEl: HTMLElement, plugin: KadoPlugin, state: DryRunState): void {
	const env: DryRunEnv = {app: plugin.app, getConfig: () => plugin.configManager.getConfig()};
	mountDryRunForm(containerEl, env, state, {heading: true});
}

function drawForm(form: DryRunForm): void {
	const {containerEl, state} = form;
	containerEl.empty();
	drawIntro(form);
	const keys = form.env.getConfig().apiKeys;
	if (keys.length === 0) {
		containerEl.createEl('p', {cls: 'setting-item-description', text: 'Create an API key first to test its permissions.'});
		return;
	}
	// Default the selected key to the first one if unset or stale.
	if (!keys.some((k) => k.ref === state.keyRef)) state.keyRef = keys[0]!.ref;

	drawKeyRow(form, keys);
	drawOperationRow(form);
	drawDataTypeRow(form);
	if (state.operation !== 'search') drawPathRow(form);
	if (state.operation === 'rename') drawTargetRow(form);
	if (state.operation !== 'search') drawNoteTagsRow(form);
	drawSearchTagRow(form);

	const resultEl = containerEl.createDiv({cls: 'kado-dryrun-result'});
	form.recompute = () => renderResult(resultEl, form.env, state);
	form.recompute();
}

function drawIntro(form: DryRunForm): void {
	if (form.options.heading) new Setting(form.containerEl).setName('Permission test').setHeading();
	form.containerEl.createEl('p', {
		cls: 'setting-item-description',
		text: 'Simulate a request against the real permission chain — no vault access, nothing is written. '
			+ 'See whether a key would be allowed, which gate decides, and why.',
	});
}

function drawKeyRow(form: DryRunForm, keys: readonly ApiKeyConfig[]): void {
	new Setting(form.containerEl)
		.setName('API key')
		.setDesc('Switching keys keeps the path, tag and operation below.')
		.addDropdown((drop) => {
			for (const key of keys) {
				drop.addOption(key.ref, `${key.label}${key.enabled ? '' : ' (disabled)'}`);
			}
			drop.setValue(form.state.keyRef!);
			drop.onChange((value) => {
				form.state.keyRef = value;
				form.recompute();
			});
		});
}

function drawOperationRow(form: DryRunForm): void {
	const {state} = form;
	new Setting(form.containerEl)
		.setName('Operation')
		.addDropdown((drop) => {
			for (const op of OPERATIONS) drop.addOption(op.value, op.label);
			drop.setValue(state.operation);
			drop.onChange((value) => {
				state.operation = value as DryRunOperation;
				// Keep dataType valid for the new operation.
				const valid = dataTypesFor(state.operation).map((d) => d.value);
				if (valid.length > 0 && !valid.includes(state.dataType)) state.dataType = valid[0]!;
				form.rerender();
			});
		});
}

/** Data type (hidden for search, which has none). */
function drawDataTypeRow(form: DryRunForm): void {
	const dataTypes = dataTypesFor(form.state.operation);
	if (dataTypes.length === 0) return;
	new Setting(form.containerEl)
		.setName('Data type')
		.addDropdown((drop) => {
			for (const d of dataTypes) drop.addOption(d.value, d.label);
			drop.setValue(form.state.dataType);
			drop.onChange((value) => {
				form.state.dataType = value as ReadDataType;
				form.recompute();
			});
		});
}

/** Path (the source for rename). */
function drawPathRow(form: DryRunForm): void {
	const {state} = form;
	const pathSetting = new Setting(form.containerEl)
		.setName(state.operation === 'rename' ? 'Source path' : 'Path')
		.addText((text) => {
			text.setPlaceholder('Folder/Note.md').setValue(state.path);
			const set = (value: string): void => {
				state.path = value;
				form.recompute();
			};
			text.onChange(set);
			form.track(new PathInputSuggest(form.env.app, text.inputEl, set));
		});
	pathSetting.descEl.setText('Type to fuzzy-search files and folders.');
}

function drawTargetRow(form: DryRunForm): void {
	const {state} = form;
	new Setting(form.containerEl)
		.setName('Target path')
		.setDesc('Same folder ⇒ rename (needs update); different folder ⇒ move (needs delete on source + create on target).')
		.addText((text) => {
			text.setPlaceholder('Folder/New name.md').setValue(state.target);
			const set = (value: string): void => {
				state.target = value;
				form.recompute();
			};
			text.onChange(set);
			form.track(new PathInputSuggest(form.env.app, text.inputEl, set));
		});
}

/** Note tags for tag access rules (#81). */
function drawNoteTagsRow(form: DryRunForm): void {
	new Setting(form.containerEl)
		.setName('Note tags (optional)')
		.setDesc('Tags the note carries, for tag rules. Leave empty to use the note\'s current tags; enter them for a note that does not exist yet.')
		.addText((text) => {
			text.setPlaceholder('Comma-separated tags').setValue(form.state.noteTags);
			text.onChange((value) => {
				form.state.noteTags = value;
				form.recompute();
			});
		});
}

/** Search tag (optional, independent readout). */
function drawSearchTagRow(form: DryRunForm): void {
	new Setting(form.containerEl)
		.setName('Search tag (optional)')
		.setDesc('Independent check: may this key filter kado-search by this tag?')
		.addText((text) => {
			text.setPlaceholder('Project').setValue(form.state.tag);
			const set = (value: string): void => {
				form.state.tag = value;
				form.recompute();
			};
			text.onChange(set);
			form.track(new TagInputSuggest(form.env.app, text.inputEl, set));
		});
}

/** Renders the verdict + tag-scope readout into the (static) result container. */
function renderResult(resultEl: HTMLElement, env: DryRunEnv, state: DryRunState): void {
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
