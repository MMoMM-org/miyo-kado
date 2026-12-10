/**
 * Tests for the general settings definitions (spec 011, T2.1; PRD F1–F3, F5):
 * order and headings, every row of the General inventory (name, control type,
 * binding key, predicates, validation), the rename opt-in confirmation, the
 * audit log viewer, and the export/import flows including defects 4 and 5.
 */

import {describe, it, expect, beforeEach, vi} from 'vitest';
import type {
	SettingControl,
	SettingDefinitionAction,
	SettingDefinitionBase,
	SettingDefinitionItem,
	SettingDefinitionPage,
	SettingDefinitionRender,
} from 'obsidian';
import {Notice, TFile} from '../../__mocks__/obsidian';
import {
	API_KEYS_HEADING,
	KEYS_REQUIRING_UPDATE,
	buildGeneralDefinitions,
	type GeneralSlots,
} from '../../../src/settings/definitions/general';
import type {BindingKey} from '../../../src/settings/bindings';
import {buildApiKeysList} from '../../../src/settings/definitions/api-key';
import {RenameRiskModal} from '../../../src/settings/components/RenameRiskModal';
import {findGroupByHeading, getByName, isGroup, isPage, isRender, renderRow, walkItems} from '../definition-tree';
import {flush, makeContext, type ContextFixture} from './context-fixture';

type AnyControl = SettingControl & {
	min?: number; max?: number; step?: number | 'any';
	options?: Record<string, string>; placeholder?: string;
};

let fx: ContextFixture;
let items: SettingDefinitionItem[];

/** Stand-ins for the security and Permission test pages (built by their own modules). */
function stubPage(name: string): SettingDefinitionPage<BindingKey> {
	return {type: 'page', name, items: []};
}

function slots(apiKeys = buildApiKeysList(fx.ctx)): GeneralSlots {
	return {securityPage: stubPage('Global security'), apiKeys, permissionTestPage: stubPage('Permission test')};
}

function build(): SettingDefinitionItem[] {
	return buildGeneralDefinitions(fx.ctx, slots()) as SettingDefinitionItem[];
}

beforeEach(() => {
	Notice._reset();
	vi.restoreAllMocks();
	fx = makeContext();
	items = build();
});

function controlOf(name: string): AnyControl {
	const item = getByName(items, name);
	if (!('control' in item) || !item.control) throw new Error(`"${name}" is not a control row`);
	return item.control as AnyControl;
}

function renderItem(name: string): SettingDefinitionRender {
	const item = getByName(items, name);
	if (!isRender(item)) throw new Error(`"${name}" is not a render row`);
	return item;
}

function actionOf(name: string): SettingDefinitionAction {
	const item = getByName(items, name);
	if (!('action' in item) || typeof item.action !== 'function') throw new Error(`"${name}" is not an action row`);
	return item as SettingDefinitionAction;
}

function evaluate(pred: boolean | (() => boolean) | undefined): boolean {
	if (pred === undefined) return true;
	return typeof pred === 'function' ? pred() : pred;
}

function isVisible(name: string): boolean {
	return evaluate((getByName(items, name) as SettingDefinitionBase).visible);
}

function isDisabled(name: string): boolean {
	return evaluate(controlOf(name).disabled ?? false);
}

/** Runs a control's validate hook and normalizes "accepted" to undefined. */
async function validate(name: string, value: unknown): Promise<string | undefined> {
	const hook = controlOf(name).validate as ((v: unknown) => string | void | Promise<string | void>) | undefined;
	if (!hook) throw new Error(`"${name}" has no validate`);
	return (await hook(value)) || undefined;
}

describe('order and headings', () => {
	it('starts with the headingless Status and Enable rows', () => {
		expect(isGroup(items[0] as SettingDefinitionItem)).toBe(false);
		expect((items[0] as SettingDefinitionBase).name).toBe('Status');
		expect((items[1] as SettingDefinitionBase).name).toBe('Enable');
	});

	it('then has the groups and pages in order', () => {
		const labels = items.slice(2).map(i => (isPage(i) ? `page:${i.name}` : isGroup(i) ? `group:${i.heading ?? ''}` : 'row'));
		expect(labels).toEqual([
			'group:Server', 'group:Rename', 'page:Global security', 'group:API keys',
			'page:Permission test', 'group:Audit logging', 'group:Developer', 'group:Backup & restore',
		]);
	});

	it('places the page slots it was given, untouched', () => {
		const given = slots();
		const built = buildGeneralDefinitions(fx.ctx, given) as SettingDefinitionItem[];
		expect(built).toContain(given.securityPage);
		expect(built).toContain(given.permissionTestPage);
	});

	it('uses no heading containing "settings", "General" or "Kado"', () => {
		for (const group of walkItems(items).filter(isGroup)) {
			expect(group.heading ?? '').not.toMatch(/settings|General|Kado/i);
		}
	});

	it('composes the Backup & restore group from backup.ts', () => {
		expect((findGroupByHeading(items, 'Backup & restore')?.items ?? []).map(i => (i as {name: string}).name))
			.toEqual(['Export configuration', 'Import configuration']);
	});

	it('places the API keys slot it was given, untouched', () => {
		const list = buildApiKeysList(fx.ctx);
		const built = buildGeneralDefinitions(fx.ctx, slots(list)) as SettingDefinitionItem[];
		expect(built).toContain(list);
		expect(list.heading).toBe(API_KEYS_HEADING);
		expect(list.type).toBe('list');
	});

	it('gives every non-header row a name (searchable)', () => {
		for (const item of walkItems(items).filter(i => !isGroup(i))) {
			expect((item as SettingDefinitionBase).name).toBeTruthy();
		}
	});
});

describe('Status and Enable', () => {
	it('Status shows "Stopped" while the server is stopped', () => {
		const {setting, cleanup} = renderRow(renderItem('Status'));
		expect(setting.descEl.textContent).toBe('Stopped');
		expect(cleanup).toBeUndefined();
	});

	it('Status shows the bound address while running', () => {
		fx.host.running = true;
		const {setting} = renderRow(renderItem('Status'));
		expect(setting.descEl.textContent).toBe('Running on 127.0.0.1:23026');
	});

	it('Enable is a toggle bound to server.enabled', () => {
		expect(controlOf('Enable')).toMatchObject({type: 'toggle', key: 'server.enabled'});
	});

	it('marks server.enabled as needing update() so the Status row re-renders', () => {
		expect(KEYS_REQUIRING_UPDATE.has('server.enabled')).toBe(true);
	});
});

describe('Server group', () => {
	it('Connection type is a dropdown, disabled while running', () => {
		expect(controlOf('Connection type')).toMatchObject({
			type: 'dropdown', key: 'server.connectionType',
			options: {local: 'Local (127.0.0.1)', public: 'Public'},
		});
		expect(isDisabled('Connection type')).toBe(false);
		fx.host.running = true;
		expect(isDisabled('Connection type')).toBe(true);
	});

	it('Bind address is a dropdown visible only when public and stopped', () => {
		expect(controlOf('Bind address')).toMatchObject({
			type: 'dropdown', key: 'server.host',
			options: {'0.0.0.0': '0.0.0.0 (all interfaces)', '127.0.0.1': '127.0.0.1 (localhost)'},
		});
		expect(isVisible('Bind address')).toBe(false);
		fx.host.config.server.connectionType = 'public';
		expect(isVisible('Bind address')).toBe(true);
		fx.host.running = true;
		expect(isVisible('Bind address')).toBe(false);
	});

	it('Port is a 1–65535 whole-number control, disabled while running', async () => {
		expect(controlOf('Port')).toMatchObject({type: 'number', key: 'server.port', min: 1, max: 65535, step: 1});
		expect(isDisabled('Port')).toBe(false);
		expect(await validate('Port', 70000)).toMatch(/1 to 65535/);
		expect(await validate('Port', 8080)).toBeUndefined();
		fx.host.running = true;
		expect(isDisabled('Port')).toBe(true);
		// The lock is the control's `disabled`; validate never flags a stored value as an error on mount.
		expect(await validate('Port', 23026)).toBeUndefined();
	});

	it('rate limit rows are whole-number controls with their minimums', async () => {
		expect(controlOf('Rate limit (requests per window)')).toMatchObject({
			type: 'number', key: 'server.rateLimitMaxRequests', min: 0, step: 1,
		});
		expect(controlOf('Rate limit window (seconds)')).toMatchObject({
			type: 'number', key: 'server.rateLimitWindowSeconds', min: 1, step: 1,
		});
		expect(await validate('Rate limit window (seconds)', 0)).toMatch(/at least 1/);
		expect(await validate('Rate limit (requests per window)', 0)).toBeUndefined();
	});

	it('every Server row carries the server aliases', () => {
		const rows = [...(findGroupByHeading(items, 'Server')?.items ?? []), items[0], items[1]];
		for (const row of rows) {
			expect((row as SettingDefinitionBase).aliases).toEqual(expect.arrayContaining(['MCP server', 'HTTP']));
		}
	});
});

describe('Rename group', () => {
	const INFO = 'Rename tool';
	const OPT_IN = 'Enable rename when auto-update-links is off';
	const TIMEOUT = 'Rename timeout';

	it('shows only the info row while Obsidian updates links automatically', () => {
		fx.state.alwaysUpdateLinks = true;
		expect(isVisible(INFO)).toBe(true);
		expect(isVisible(OPT_IN)).toBe(false);
		expect(isVisible(TIMEOUT)).toBe(false);
	});

	it('shows the opt-in, and the timeout only once opted in, while auto-update is off', () => {
		expect(isVisible(INFO)).toBe(false);
		expect(isVisible(OPT_IN)).toBe(true);
		expect(isVisible(TIMEOUT)).toBe(false);
		fx.host.config.renameWhenLinkUpdateOff = true;
		expect(isVisible(TIMEOUT)).toBe(true);
	});

	it('Rename timeout is a seconds control with min 1, step 1', async () => {
		expect(controlOf(TIMEOUT)).toMatchObject({type: 'number', key: 'renameTimeoutSeconds', min: 1, step: 1});
		expect(await validate(TIMEOUT, 0)).toMatch(/greater than 0/);
	});

	describe('opt-in toggle', () => {
		function setup() {
			const onOpen = vi.spyOn(RenameRiskModal.prototype, 'onOpen');
			const set = vi.spyOn(fx.ctx.bindings, 'set');
			const {setting, cleanup} = renderRow(renderItem(OPT_IN));
			const toggle = setting.controlEl.querySelector<HTMLElement>('[role="switch"]');
			if (!toggle) throw new Error('no toggle');
			const modal = () => onOpen.mock.contexts[0] as RenameRiskModal;
			const button = (text: string) => Array.from(modal().contentEl.querySelectorAll('button'))
				.find(b => b.textContent === text) as HTMLButtonElement;
			return {toggle, set, onOpen, modal, button, cleanup};
		}

		it('renders the toggle with the current value and a cleanup', () => {
			fx.host.config.renameWhenLinkUpdateOff = true;
			const {toggle, cleanup} = setup();
			expect(toggle.getAttribute('aria-checked')).toBe('true');
			expect(cleanup).toBeTypeOf('function');
		});

		it('cleanup removes the toggle; rendering the reused row again leaves exactly one', () => {
			const item = renderItem(OPT_IN);
			const {setting, cleanup} = renderRow(item);
			cleanup?.();
			expect(setting.controlEl.querySelectorAll('[role="switch"]')).toHaveLength(0);
			item.render(setting as unknown as Parameters<typeof item.render>[0], undefined as never);
			expect(setting.controlEl.querySelectorAll('[role="switch"]')).toHaveLength(1);
		});

		it('turning on opens RenameRiskModal and changes nothing before confirm', async () => {
			const {toggle, set, onOpen} = setup();
			toggle.click();
			await flush();
			expect(onOpen).toHaveBeenCalledTimes(1);
			expect(set).not.toHaveBeenCalled();
			expect(fx.calls).not.toContain('saveSettings');
			expect(toggle.getAttribute('aria-checked')).toBe('false');
		});

		it('confirm sets both flags through the binding, saves and refreshes predicates', async () => {
			const {toggle, set, button} = setup();
			toggle.click();
			button('Enable anyway').click();
			await flush();
			expect(set).toHaveBeenCalledWith('renameWhenLinkUpdateOff', true);
			expect(fx.host.config.renameWhenLinkUpdateOff).toBe(true);
			expect(fx.host.config.renameWarningAcknowledged).toBe(true);
			expect(fx.calls).toEqual(['saveSettings', 'refreshDomState']);
			expect(toggle.getAttribute('aria-checked')).toBe('true');
		});

		it('cancel leaves the opt-in off and unsaved', async () => {
			const {toggle, set, button} = setup();
			toggle.click();
			button('Cancel').click();
			await flush();
			expect(set).not.toHaveBeenCalled();
			expect(fx.host.config.renameWhenLinkUpdateOff).toBe(false);
			expect(toggle.getAttribute('aria-checked')).toBe('false');
		});

		it('turning off saves without a modal and refreshes predicates', async () => {
			fx.host.config.renameWhenLinkUpdateOff = true;
			const {toggle, onOpen} = setup();
			toggle.click();
			await flush();
			expect(onOpen).not.toHaveBeenCalled();
			expect(fx.host.config.renameWhenLinkUpdateOff).toBe(false);
			expect(fx.calls).toEqual(['saveSettings', 'refreshDomState']);
		});

		it('a failed save shows a Notice and the toggle reflects the stored value', async () => {
			fx.host.saveSettings = async () => { throw new Error('disk full'); };
			const {toggle, button} = setup();
			toggle.click();
			button('Enable anyway').click();
			await flush();
			expect(fx.notices).toEqual(['Could not save Kado settings']);
			expect(fx.host.config.renameWhenLinkUpdateOff).toBe(false);
			expect(toggle.getAttribute('aria-checked')).toBe('false');
		});
	});
});

describe('Audit logging group', () => {
	it('binds each audit row with its control type', () => {
		expect(controlOf('Enable audit logging')).toMatchObject({type: 'toggle', key: 'audit.enabled'});
		expect(controlOf('Log filename')).toMatchObject({type: 'text', key: 'audit.logFileName', placeholder: 'Kado-audit.log'});
		expect(controlOf('Max log size')).toMatchObject({type: 'number', key: 'audit.maxSizeMb', min: 1, step: 1});
		expect(controlOf('Max retained logs')).toMatchObject({type: 'number', key: 'audit.maxRetainedLogs', min: 1, step: 1});
	});

	it('Log directory is a folder control with path validation', async () => {
		expect(controlOf('Log directory')).toMatchObject({type: 'folder', key: 'audit.logDirectory'});
		expect(await validate('Log directory', '../outside')).toMatch(/vault-relative/);
		expect(await validate('Log directory', '/abs')).toMatch(/vault-relative/);
		expect(await validate('Log directory', 'Logs')).toBeUndefined();
	});

	it('Max log size rejects 0 and fractional sizes cannot be entered (step 1)', async () => {
		expect(await validate('Max log size', 0)).toMatch(/greater than 0/);
		expect(controlOf('Max log size').step).toBe(1);
	});

	it('View audit log follows audit.enabled without a re-render (defect 4)', () => {
		expect(isVisible('View audit log')).toBe(true);
		fx.host.config.audit.enabled = false;
		expect(isVisible('View audit log')).toBe(false);
	});

	it('View audit log opens the log file when it exists', async () => {
		vi.mocked(fx.app.vault.getFileByPath).mockReturnValue(new TFile());
		actionOf('View audit log').action(document.createElement('div'), 0);
		await flush();
		expect(fx.app.vault.getFileByPath).toHaveBeenCalledWith('logs/kado-audit.log');
		expect(fx.app.workspace.openLinkText).toHaveBeenCalledWith('logs/kado-audit.log', '');
	});

	it('View audit log shows a Notice when the file is missing', async () => {
		vi.mocked(fx.app.vault.getFileByPath).mockReturnValue(null);
		actionOf('View audit log').action(document.createElement('div'), 0);
		await flush();
		expect(fx.notices).toEqual(['Audit log file not found']);
		expect(fx.app.workspace.openLinkText).not.toHaveBeenCalled();
	});

	it('View audit log shows a dedicated Notice when opening rejects, without an unhandled rejection', async () => {
		const unhandled = vi.fn();
		process.on('unhandledRejection', unhandled);
		const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
		vi.mocked(fx.app.vault.getFileByPath).mockReturnValue(new TFile());
		vi.mocked(fx.app.workspace.openLinkText).mockRejectedValue(new Error('boom'));
		actionOf('View audit log').action(document.createElement('div'), 0);
		await flush();
		await new Promise(resolve => setTimeout(resolve, 0));
		process.off('unhandledRejection', unhandled);
		expect(fx.notices).toEqual(['Could not open the audit log']);
		expect(debug).toHaveBeenCalled();
		expect(unhandled).not.toHaveBeenCalled();
	});

	it('every audit row carries the audit aliases', () => {
		for (const row of findGroupByHeading(items, 'Audit logging')?.items ?? []) {
			expect((row as SettingDefinitionBase).aliases).toEqual(expect.arrayContaining(['log', 'history']));
		}
	});
});

describe('Developer group', () => {
	it('Debug logging is a toggle with the setup-guide link', () => {
		expect(controlOf('Debug logging')).toMatchObject({type: 'toggle', key: 'debugLogging'});
		const desc = (getByName(items, 'Debug logging') as SettingDefinitionBase).desc as DocumentFragment;
		expect(desc.querySelector('a')?.getAttribute('href')).toContain('debug-logging.md');
	});
});
