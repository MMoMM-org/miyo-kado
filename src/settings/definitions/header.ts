/**
 * Brand header definition (spec 011, PRD F1.3/F2.1): the first item of the
 * settings tab — a render row hosting HeaderSection (name, version, author,
 * documentation link, tagline, hanko). Not searchable; its own name/desc area
 * is hidden because HeaderSection already shows the plugin name.
 */

import type {PluginManifest, SettingDefinitionRender} from 'obsidian';
import {HeaderSection} from '../HeaderSection';

export function buildHeaderDefinition(ctx: {manifest: PluginManifest}): SettingDefinitionRender {
	return {
		name: ctx.manifest.name,
		searchable: false,
		render: (setting) => {
			setting.infoEl.hidden = true;
			setting.settingEl.addClass('kado-settings-header');
			new HeaderSection({plugin: {manifest: ctx.manifest}}).render(setting.settingEl);
		},
	};
}
