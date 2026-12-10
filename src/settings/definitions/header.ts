/**
 * Brand header definition (spec 011, PRD F1.3/F2.1): the first item of the
 * settings tab — a render row hosting HeaderSection (name, version, author,
 * documentation link, tagline, hanko). Not searchable; its own name/desc and
 * (empty) control areas are hidden because HeaderSection already shows the
 * plugin name and the hanko takes the right edge of the row.
 */

import type {PluginManifest, SettingDefinitionRender} from 'obsidian';
import {HeaderSection} from '../HeaderSection';

export function buildHeaderDefinition(ctx: {manifest: PluginManifest}): SettingDefinitionRender {
	return {
		name: ctx.manifest.name,
		searchable: false,
		render: (setting) => {
			const rowEl = setting.settingEl;
			const existing = new Set<Element>(Array.from(rowEl.children));
			setting.infoEl.hidden = true;
			setting.controlEl.hidden = true;
			rowEl.addClass('kado-settings-header');
			new HeaderSection({plugin: {manifest: ctx.manifest}}).render(rowEl);
			return () => {
				Array.from(rowEl.children).filter(child => !existing.has(child)).forEach(child => child.remove());
				rowEl.removeClass('kado-settings-header');
				setting.infoEl.hidden = false;
				setting.controlEl.hidden = false;
			};
		},
	};
}
