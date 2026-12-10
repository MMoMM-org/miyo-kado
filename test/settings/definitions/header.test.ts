/**
 * Tests for the brand header definition (spec 011, T2.1; PRD F1.3, F2.1):
 * a non-searchable render row that hides its own name/desc area and renders
 * the HeaderSection content instead.
 */

import {describe, it, expect} from 'vitest';
import {buildHeaderDefinition} from '../../../src/settings/definitions/header';
import {isRender, renderRow} from '../definition-tree';
import {makeManifest} from './context-fixture';

describe('buildHeaderDefinition', () => {
	const item = buildHeaderDefinition({manifest: makeManifest()});

	it('is a named, non-searchable render row', () => {
		expect(item.name).toBe('Kado');
		expect(item.searchable).toBe(false);
		expect(isRender(item)).toBe(true);
	});

	it('hides the row info area so the name is not shown twice', () => {
		const {setting} = renderRow(item);
		expect(setting.infoEl.hidden).toBe(true);
	});

	it('renders the HeaderSection identity, tagline and hanko into the row', () => {
		const {setting} = renderRow(item);
		const text = setting.settingEl.textContent ?? '';
		expect(text).toContain('Kado v1.2.3');
		expect(text).toContain('Marcus Breiden');
		expect(setting.settingEl.querySelector('.kado-tagline')).not.toBeNull();
		expect(setting.settingEl.querySelector('img.kado-header-hanko')).not.toBeNull();
		expect(setting.settingEl.classList.contains('kado-settings-header')).toBe(true);
	});

	it('returns no cleanup (static content)', () => {
		expect(renderRow(item).cleanup).toBeUndefined();
	});
});
