/**
 * Lightweight Obsidian API mock for unit testing.
 * Provides minimal stubs of the classes and functions used in the plugin.
 */

import {vi} from 'vitest';
import type {App as ObsidianApp, PluginManifest, SettingDefinitionItem} from 'obsidian';

// --- Core types ---

export interface TagCache {
	tag: string;
	position?: unknown;
}

/**
 * Minimal HeadingCache stub that mirrors Obsidian's real HeadingCache shape.
 * `position.start.line` is 0-based relative to the whole file (including
 * YAML frontmatter), matching Obsidian's metadataCache contract.
 */
export interface HeadingCache {
	heading: string;
	level: number;
	position: {
		start: {line: number; col: number; offset: number};
		end: {line: number; col: number; offset: number};
	};
}

export interface CachedMetadata {
	tags?: TagCache[];
	frontmatter?: Record<string, unknown>;
	headings?: HeadingCache[];
}

// --- App & Workspace ---

export class Component {
	registerDomEvent = vi.fn();
	registerInterval = vi.fn();
	registerEvent = vi.fn();
}

export class App {
	vault = {
		getRoot: vi.fn(() => new TFolder()),
		getAbstractFileByPath: vi.fn(),
		getFileByPath: vi.fn(),
		read: vi.fn(),
		cachedRead: vi.fn(),
		create: vi.fn(),
		createFolder: vi.fn(async () => new TFolder()),
		modify: vi.fn(),
		// process: atomic read-modify-write. The transform callback receives the
		// current file content as a string and must return the new content.
		// Tests stub this via vi.mocked(app.vault.process).mockImplementation(...)
		// when they need realistic behaviour; otherwise it returns undefined.
		process: vi.fn(),
		delete: vi.fn(),
		trash: vi.fn(),
		readBinary: vi.fn(),
		createBinary: vi.fn(),
		modifyBinary: vi.fn(),
		getMarkdownFiles: vi.fn(() => [] as TFile[]),
		getFiles: vi.fn(() => [] as TFile[]),
		getAllLoadedFiles: vi.fn(() => [] as (TFile | TFolder)[]),
		adapter: {read: vi.fn(), write: vi.fn(), exists: vi.fn(), stat: vi.fn(async () => null), rename: vi.fn(), remove: vi.fn(), getResourcePath: vi.fn((path: string) => `app://test/${path}`)},
		configDir: '.obsidian',
	};
	fileManager = {
		processFrontMatter: vi.fn(),
	};
	workspace = {
		getActiveViewOfType: vi.fn(),
		on: vi.fn(),
		off: vi.fn(),
		getLeavesOfType: vi.fn(() => []),
		openLinkText: vi.fn(async () => {}),
		// Registers a layout-ready callback. Tests do not auto-invoke it, so onload
		// stays side-effect-free (no modal pop) — the real Obsidian calls it.
		onLayoutReady: vi.fn(),
	};
	metadataCache = {
		getFileCache: vi.fn((_file: TFile): CachedMetadata | null => null),
		on: vi.fn(),
	};
}

// --- Plugin ---

export class Plugin extends Component {
	app: App;
	manifest = {id: 'test-plugin', name: 'Test Plugin', version: '0.0.0'};
	private _cleanupFns: Array<() => unknown> = [];

	constructor(app?: App) {
		super();
		this.app = app ?? new App();
	}

	loadData = vi.fn(async () => ({}));
	saveData = vi.fn(async (_data?: unknown) => {});
	addRibbonIcon = vi.fn(() => document.createElement('div'));
	addStatusBarItem = vi.fn(() => makeObsidianEl());
	addCommand = vi.fn();
	/** Spy that, like Obsidian, populates the tab's settingItems on registration. */
	addSettingTab = vi.fn((tab: {update(): void}): void => {
		tab.update();
	});
	registerDomEvent = vi.fn((el: HTMLElement, type: string, cb: (ev: Event) => void) => {
		el.addEventListener(type, cb);
	});
	register = vi.fn((fn: () => unknown) => {
		this._cleanupFns.push(fn);
	});

	/** Simulate Obsidian calling all registered cleanup functions (for testing onunload). */
	_runCleanup(): void {
		for (const fn of this._cleanupFns) fn();
	}
}

// --- UI Components ---

export class Modal {
	app: App;
	contentEl: HTMLElement;
	titleEl: HTMLElement;
	constructor(app: App) {
		this.app = app;
		this.contentEl = augmentEl(document.createElement('div'));
		this.titleEl = augmentEl(document.createElement('div'));
	}
	setTitle = vi.fn((text: string) => {
		this.titleEl.textContent = text;
		return this;
	});
	open = vi.fn(() => {
		this.onOpen();
	});
	close = vi.fn(() => {
		this.onClose();
	});
	onOpen(): void {}
	onClose(): void {}
}

/**
 * Minimal FuzzySuggestModal mock. Real rendering is internal to Obsidian; tests
 * exercise the subclass contract directly: getItems(), getItemText(), and
 * onChooseItem(). `chooseItem(i)` is a test helper to simulate a selection.
 */
export abstract class FuzzySuggestModal<T> {
	app: App;
	inputEl: HTMLInputElement = document.createElement('input');
	constructor(app: App) {
		this.app = app;
	}
	setPlaceholder(_text: string): void {}
	open = vi.fn();
	close = vi.fn();
	abstract getItems(): T[];
	abstract getItemText(item: T): string;
	abstract onChooseItem(item: T, evt?: MouseEvent | KeyboardEvent): void;
	/** Test helper: simulate the user choosing an item. */
	chooseItem(item: T): void {
		this.onChooseItem(item);
	}
}

/**
 * Minimal AbstractInputSuggest mock. Real popup rendering is internal to
 * Obsidian; tests exercise the subclass contract directly via getSuggestions()
 * and selectSuggestion(). Stores app + the bound input element.
 */
export abstract class AbstractInputSuggest<T> {
	/** Every suggester constructed since the last `_reset()`, so tests can assert they were closed. */
	static _instances: AbstractInputSuggest<unknown>[] = [];
	static _reset(): void {
		AbstractInputSuggest._instances.length = 0;
	}
	app: App;
	protected textInputEl: HTMLInputElement;
	constructor(app: App, textInputEl: HTMLInputElement) {
		this.app = app;
		this.textInputEl = textInputEl;
		AbstractInputSuggest._instances.push(this as AbstractInputSuggest<unknown>);
	}
	close = vi.fn();
	setValue = vi.fn();
	protected abstract getSuggestions(query: string): T[] | Promise<T[]>;
	abstract renderSuggestion(value: T, el: HTMLElement): void;
	abstract selectSuggestion(value: T): void;
}

export class Notice {
	static _instances: Notice[] = [];
	constructor(public message: string, public timeout?: number) {
		Notice._instances.push(this);
	}
	static _reset(): void {
		Notice._instances.length = 0;
	}
}

/** Replaces an element's content with text or a fragment, like Obsidian's setName/setDesc. */
function replaceContent(el: HTMLElement, value: string | DocumentFragment): void {
	el.textContent = '';
	if (typeof value === 'string') el.textContent = value;
	else el.appendChild(value);
}

/**
 * Mirrors Obsidian's row structure: settingEl > infoEl (nameEl, descEl) +
 * controlEl. Controls land in controlEl; declarative `render` rows write into
 * these elements directly. setName/setDesc replace content (no stacking).
 */
export class Setting {
	settingEl = augmentEl(document.createElement('div'));
	infoEl = augmentEl(document.createElement('div'));
	nameEl = augmentEl(document.createElement('div'));
	descEl = augmentEl(document.createElement('div'));
	controlEl = augmentEl(document.createElement('div'));
	private _containerEl: HTMLElement;

	constructor(containerEl: HTMLElement) {
		this._containerEl = containerEl;
		this.settingEl.classList.add('setting-item');
		this.infoEl.classList.add('setting-item-info');
		this.nameEl.classList.add('setting-item-name');
		this.descEl.classList.add('setting-item-description');
		this.controlEl.classList.add('setting-item-control');
		this.infoEl.append(this.nameEl, this.descEl);
		this.settingEl.append(this.infoEl, this.controlEl);
		this._containerEl.appendChild(this.settingEl);
	}

	setName = vi.fn((name: string | DocumentFragment) => {
		replaceContent(this.nameEl, name);
		this.settingEl.setAttribute('data-setting-name', this.nameEl.textContent ?? '');
		return this;
	});
	setDesc = vi.fn((desc: string | DocumentFragment) => {
		replaceContent(this.descEl, desc);
		return this;
	});
	setHeading = vi.fn(() => {
		this.settingEl.classList.add('setting-heading');
		return this;
	});
	addText = vi.fn((cb: (text: TextComponent) => void) => {
		const text = new TextComponent();
		this.controlEl.appendChild(text.inputEl);
		cb(text);
		return this;
	});
	addToggle = vi.fn((cb: (toggle: ToggleComponent) => void) => {
		const toggle = new ToggleComponent();
		this.controlEl.appendChild(toggle.toggleEl);
		cb(toggle);
		return this;
	});
	addDropdown = vi.fn((cb: (dropdown: DropdownComponent) => void) => {
		const dropdown = new DropdownComponent();
		this.controlEl.appendChild(dropdown.selectEl);
		cb(dropdown);
		return this;
	});
	addButton = vi.fn((cb: (button: ButtonComponent) => void) => {
		const button = new ButtonComponent();
		this.controlEl.appendChild(button.buttonEl);
		cb(button);
		return this;
	});
}

// Extend HTMLElement with Obsidian-specific DOM helpers used by setting tabs.
// Exported so unit tests can build augmented containers without instantiating
// a full PluginSettingTab.
export function augmentEl(el: HTMLElement): HTMLElement {
	const any = el as unknown as Record<string, unknown>;

	any['createEl'] = (childTag: string, opts?: {text?: string; cls?: string; type?: string; placeholder?: string; value?: string; href?: string; attr?: Record<string, string>; title?: string}): HTMLElement => {
		const child = augmentEl(document.createElement(childTag));
		if (opts?.text) child.textContent = opts.text;
		if (opts?.cls) child.className = opts.cls;
		if (opts?.type) (child as HTMLInputElement).type = opts.type;
		if (opts?.placeholder) (child as HTMLInputElement).placeholder = opts.placeholder;
		if (opts?.value) (child as HTMLInputElement).value = opts.value;
		if (opts?.href) (child as HTMLAnchorElement).href = opts.href;
		if (opts?.title) child.title = opts.title;
		if (opts?.attr) {
			for (const [k, v] of Object.entries(opts.attr)) child.setAttribute(k, v);
		}
		el.appendChild(child);
		return child;
	};

	any['createDiv'] = (opts?: {cls?: string; text?: string}): HTMLElement => {
		const div = augmentEl(document.createElement('div'));
		if (opts?.cls) div.className = opts.cls;
		if (opts?.text) div.textContent = opts.text;
		el.appendChild(div);
		return div;
	};

	any['createSpan'] = (opts?: {cls?: string; text?: string}): HTMLElement => {
		const span = augmentEl(document.createElement('span'));
		if (opts?.cls) span.className = opts.cls;
		if (opts?.text) span.textContent = opts.text;
		el.appendChild(span);
		return span;
	};

	any['empty'] = (): void => {
		while (el.firstChild) el.removeChild(el.firstChild);
	};

	any['addClass'] = (...classes: string[]): void => {
		el.classList.add(...classes);
	};

	any['removeClass'] = (...classes: string[]): void => {
		el.classList.remove(...classes);
	};

	any['toggleClass'] = (cls: string, force?: boolean): void => {
		el.classList.toggle(cls, force);
	};

	any['setText'] = (text: string): void => {
		el.textContent = text;
	};

	return el;
}

function makeObsidianEl(tag = 'div'): HTMLElement {
	return augmentEl(document.createElement(tag));
}

/**
 * Declarative settings surface (Obsidian 1.13+, spec 011 ADR-6). Tests assert
 * on getSettingDefinitions() data, since the mock cannot render the real UI.
 * `update` and `refreshDomState` are prototype methods so subclass overrides
 * run; tests observe them with vi.spyOn(tab, 'update').
 */
export class SettingTab {
	icon = '';
	app: App;
	containerEl = makeObsidianEl('div');
	settingItems: SettingDefinitionItem[] = [];

	constructor(app: App) {
		this.app = app;
	}

	update(): void {
		this.settingItems = this.getSettingDefinitions();
	}
	refreshDomState(): void {}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [];
	}
	/** The real default reads vault config; the mock App has none. */
	getControlValue(_key: string): unknown {
		return undefined;
	}
	setControlValue(_key: string, _value: unknown): void | Promise<void> {}
	/** Legacy imperative rendering; stays until spec 011 T3.2 retires it. */
	display(): void {}
	hide(): void {}
}

/** Reads and persists the plugin's conventional `settings` object, like Obsidian. */
export class PluginSettingTab extends SettingTab {
	plugin: Plugin;
	constructor(app: App, plugin: Plugin) {
		super(app);
		this.plugin = plugin;
	}
	getControlValue(key: string): unknown {
		return (this.plugin as PluginWithSettings).settings?.[key];
	}
	setControlValue(key: string, value: unknown): Promise<void> {
		const holder = this.plugin as PluginWithSettings;
		holder.settings ??= {};
		holder.settings[key] = value;
		return this.plugin.saveData(holder.settings);
	}
}

type PluginWithSettings = Plugin & {settings?: Record<string, unknown>};

/** Sub-page base class; subclasses render into containerEl from display(). */
export abstract class SettingPage {
	rootEl = makeObsidianEl('div');
	titlebarEl = makeObsidianEl('div');
	containerEl = makeObsidianEl('div');
	title = '';
	constructor() {
		this.rootEl.append(this.titlebarEl, this.containerEl);
	}
	abstract display(): void;
	hide(): void {}
}

/** Group passed to declarative `render` callbacks; rows go into listEl. */
export class SettingGroup {
	groupEl = makeObsidianEl('div');
	headingEl = makeObsidianEl('div');
	listEl = makeObsidianEl('div');
	constructor(containerEl: HTMLElement) {
		this.groupEl.append(this.headingEl, this.listEl);
		containerEl.appendChild(this.groupEl);
	}
	setHeading = vi.fn((text: string | DocumentFragment) => {
		replaceContent(this.headingEl, text);
		return this;
	});
	addClass = vi.fn((...classes: string[]) => {
		this.groupEl.classList.add(...classes);
		return this;
	});
	addSetting = vi.fn((cb: (setting: Setting) => void) => {
		cb(new Setting(this.listEl));
		return this;
	});
}

export const addIcon = vi.fn((_iconId: string, _svgContent: string): void => {});

// --- UI Primitives ---

/**
 * TextComponent — exposes `inputEl` so tests can set value and fire events
 * directly. Bound via `addText(cb => cb.onChange(...))` in production code.
 */
class TextComponent {
	inputEl: HTMLInputElement;
	_onChange?: (value: string) => void;

	constructor() {
		this.inputEl = document.createElement('input');
		this.inputEl.type = 'text';
	}

	setValue = vi.fn((v: string) => {
		this.inputEl.value = v;
		return this;
	});
	setPlaceholder = vi.fn((p: string) => {
		this.inputEl.placeholder = p;
		return this;
	});
	onChange = vi.fn((cb: (value: string) => void) => {
		this._onChange = cb;
		this.inputEl.addEventListener('input', () => cb(this.inputEl.value));
		return this;
	});
}

/**
 * ToggleComponent — exposes `toggleEl` so tests can click to flip state.
 */
class ToggleComponent {
	toggleEl: HTMLElement;
	_value = false;
	_onChange?: (value: boolean) => void;

	constructor() {
		this.toggleEl = document.createElement('div');
		this.toggleEl.setAttribute('role', 'switch');
		this.toggleEl.addEventListener('click', () => {
			this._value = !this._value;
			this.toggleEl.setAttribute('aria-checked', String(this._value));
			this._onChange?.(this._value);
		});
	}

	setValue = vi.fn((v: boolean) => {
		this._value = v;
		this.toggleEl.setAttribute('aria-checked', String(v));
		return this;
	});
	onChange = vi.fn((cb: (value: boolean) => void) => {
		this._onChange = cb;
		return this;
	});
}

/**
 * ButtonComponent — exposes `buttonEl` so tests can dispatch real clicks.
 */
export class ButtonComponent {
	buttonEl: HTMLButtonElement;
	_onClick?: () => void;

	/** Like Obsidian, appends the button to `containerEl` when one is given. */
	constructor(containerEl?: HTMLElement) {
		this.buttonEl = document.createElement('button');
		this.buttonEl.addEventListener('click', () => this._onClick?.());
		containerEl?.appendChild(this.buttonEl);
	}

	setButtonText = vi.fn((text: string) => {
		this.buttonEl.textContent = text;
		return this;
	});
	setCta = vi.fn(() => {
		this.buttonEl.classList.add('mod-cta');
		return this;
	});
	setWarning = vi.fn(() => {
		this.buttonEl.classList.add('mod-warning');
		return this;
	});
	/** Obsidian 1.13+ replacement for setWarning; class name assumed from Obsidian's mod-* convention. */
	setDestructive = vi.fn(() => {
		this.buttonEl.classList.add('mod-destructive');
		return this;
	});
	setIcon = vi.fn(() => this);
	setTooltip = vi.fn((text: string) => {
		this.buttonEl.setAttribute('aria-label', text);
		return this;
	});
	onClick = vi.fn((cb: () => void) => {
		this._onClick = cb;
		return this;
	});
}

/**
 * DropdownComponent — exposes `selectEl` (an HTMLSelectElement) so tests can
 * set the value and dispatch a change event.
 */
class DropdownComponent {
	selectEl: HTMLSelectElement;
	_onChange?: (value: string) => void;

	constructor() {
		this.selectEl = document.createElement('select');
		this.selectEl.addEventListener('change', () => {
			this._onChange?.(this.selectEl.value);
		});
	}

	addOption = vi.fn((value: string, display: string) => {
		const opt = document.createElement('option');
		opt.value = value;
		opt.textContent = display;
		this.selectEl.appendChild(opt);
		return this;
	});
	setValue = vi.fn((v: string) => {
		this.selectEl.value = v;
		return this;
	});
	onChange = vi.fn((cb: (value: string) => void) => {
		this._onChange = cb;
		return this;
	});
}

// --- Views ---

/** Minimal stub — tests construct plain objects shaped like WorkspaceLeaf. */
export class WorkspaceLeaf {
	view = {
		getViewType: vi.fn(() => 'markdown'),
		file: null as TFile | null,
	};
}

export class MarkdownView {
	editor = {
		replaceSelection: vi.fn(),
		getValue: vi.fn(() => ''),
		setValue: vi.fn(),
		getSelection: vi.fn(() => ''),
	};
	file: TFile | null = null;
	data = '';
	getViewData = vi.fn((): string => this.data);
	save = vi.fn(async (): Promise<void> => {});
}

export class Editor {
	replaceSelection = vi.fn();
	getValue = vi.fn(() => '');
	setValue = vi.fn();
	getSelection = vi.fn(() => '');
}

// --- File System ---

export class TFile {
	path = 'test.md';
	name = 'test.md';
	basename = 'test';
	extension = 'md';
	vault = {};
	parent: TFolder | null = null;
	stat = {ctime: 1000, mtime: 2000, size: 100};
}

export class TFolder {
	path = 'test-folder';
	name = 'test-folder';
	children: (TFile | TFolder)[] = [];
}

// --- Events ---

export class Events {
	on = vi.fn();
	off = vi.fn();
	trigger = vi.fn();
}

// --- Utilities ---

export function normalizePath(path: string): string {
	return path.replace(/\\/g, '/').replace(/\/+/g, '/');
}

export const getAllTags = vi.fn((_cache: CachedMetadata): string[] | null => null);

/**
 * Minimal YAML parser covering the flat `key: value` frontmatter subset used by
 * the dirty-editor guard tests: scalars, quoted strings, and inline `[a, b]` /
 * empty `[]` sequences. Order-insensitive object output mirrors how Obsidian's
 * real parseYaml collapses serialization differences (key order, quoting) to the
 * same structure. Not a general YAML implementation.
 */
export function parseYaml(input: string): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const raw of input.split('\n')) {
		const line = raw.trimEnd();
		if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
		const sep = line.indexOf(':');
		if (sep === -1) continue;
		const key = line.slice(0, sep).trim();
		const value = line.slice(sep + 1).trim();
		out[key] = parseScalarOrSeq(value);
	}
	return out;
}

function parseScalarOrSeq(value: string): unknown {
	if (value === '') return null;
	if (value.startsWith('[') && value.endsWith(']')) {
		const inner = value.slice(1, -1).trim();
		if (inner === '') return [];
		return inner.split(',').map((item) => unquote(item.trim()));
	}
	return unquote(value);
}

function unquote(value: string): string {
	if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
		return value.slice(1, -1);
	}
	return value;
}

// --- Factories ---

export function createMockTFile(overrides?: Partial<{
	path: string;
	name: string;
	basename: string;
	extension: string;
	stat: Partial<{ctime: number; mtime: number; size: number}>;
}>): TFile {
	const file = new TFile();
	if (overrides?.path !== undefined) file.path = overrides.path;
	if (overrides?.name !== undefined) file.name = overrides.name;
	if (overrides?.basename !== undefined) file.basename = overrides.basename;
	if (overrides?.extension !== undefined) file.extension = overrides.extension;
	if (overrides?.stat) {
		file.stat = {
			ctime: overrides.stat.ctime ?? 1000,
			mtime: overrides.stat.mtime ?? 2000,
			size: overrides.stat.size ?? 100,
		};
	}
	return file;
}

export function createMockCachedMetadata(overrides?: Partial<{
	tags: TagCache[];
	frontmatter: Record<string, unknown>;
}>): CachedMetadata {
	return {
		tags: overrides?.tags ?? [],
		frontmatter: overrides?.frontmatter ?? {},
	};
}

/**
 * Hands the mock App to production code typed against the real `obsidian` App.
 * The mock implements only what the plugin uses, so it is not structurally
 * assignable; this is the single sanctioned cast point for tests (#134).
 */
export function asApp(app: App): ObsidianApp {
	return app as unknown as ObsidianApp;
}

/**
 * Manifest for constructing the plugin in tests. The real Plugin constructor
 * takes (app, manifest); the mock ignores the manifest and keeps its own.
 */
export const TEST_PLUGIN_MANIFEST: PluginManifest = {
	id: 'miyo-kado',
	name: 'MiYo Kado',
	version: '0.0.0-test',
	minAppVersion: '1.5.7',
	author: 'test',
	description: 'test manifest',
};
