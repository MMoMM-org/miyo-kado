/**
 * Permission test page (spec 011, PRD F2.4/F3.4; SDD ADR-3): the settings
 * sub-page where a user simulates an operation against the permission chain.
 *
 * An imperative SettingPage hosting the existing dry-run form renderer
 * (pages/DryRunForm.ts), because its live verdict does not fit a list of
 * definitions. Obsidian calls the `page` factory on every open, so the form
 * state is not kept on the page: the settings tab owns one DryRunState and
 * passes it in, and a reopened page shows the same values and result.
 * hide() closes the path/tag suggesters of the current render.
 */

import {SettingPage} from 'obsidian';
import type {SettingDefinitionPage} from 'obsidian';
import type {BindingKey} from '../bindings';
import type {DefinitionContext} from '../definitions/context';
import {mountDryRunForm, type DryRunEnv, type DryRunState} from './DryRunForm';

const PAGE_NAME = 'Permission test';
/**
 * Pages have no aliases field and a factory page has no rows to carry them,
 * so the SDD search words ("dry run", "simulate", "check access") live in the
 * entry's description.
 */
const PAGE_DESC = 'Dry run: simulate a request to check access for a key';

export class PermissionTestPage extends SettingPage {
	private dispose: (() => void) | null = null;

	constructor(private readonly env: DryRunEnv, private readonly state: DryRunState) {
		super();
		this.title = PAGE_NAME;
	}

	display(): void {
		this.closeForm();
		this.dispose = mountDryRunForm(this.containerEl, this.env, this.state);
	}

	hide(): void {
		this.closeForm();
		super.hide();
	}

	private closeForm(): void {
		this.dispose?.();
		this.dispose = null;
	}
}

/** The Permission test page entry; `state` is owned by the settings tab and outlives every page instance. */
export function buildPermissionTestPage(ctx: DefinitionContext, state: DryRunState): SettingDefinitionPage<BindingKey> {
	const env: DryRunEnv = {app: ctx.app, getConfig: () => ctx.host.getConfig()};
	return {
		type: 'page',
		name: PAGE_NAME,
		desc: PAGE_DESC,
		page: () => new PermissionTestPage(env, state),
	};
}
