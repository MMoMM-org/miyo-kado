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

	it('hides the empty control area so the hanko sits at the right edge', () => {
		const {setting, cleanup} = renderRow(item);
		expect(setting.controlEl.hidden).toBe(true);
		cleanup?.();
		expect(setting.controlEl.hidden).toBe(false);
	});

	it('places the header text before the hanko, after the hidden row areas', () => {
		const {setting} = renderRow(item);
		const children = Array.from(setting.settingEl.children);
		const text = children.findIndex(el => el.classList.contains('kado-header-text'));
		const hanko = children.findIndex(el => el.classList.contains('kado-header-hanko'));
		expect(text).toBeGreaterThan(children.indexOf(setting.controlEl));
		expect(hanko).toBe(children.length - 1);
		expect(text).toBeLessThan(hanko);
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

	it('returns a cleanup that removes the class, the content and the hidden info area', () => {
		const {setting, cleanup} = renderRow(item);
		const before = setting.settingEl.children.length;
		expect(cleanup).toBeTypeOf('function');
		cleanup?.();
		expect(setting.settingEl.classList.contains('kado-settings-header')).toBe(false);
		expect(setting.infoEl.hidden).toBe(false);
		expect(setting.settingEl.querySelector('.kado-tagline')).toBeNull();
		expect(setting.settingEl.querySelector('img.kado-header-hanko')).toBeNull();
		expect(setting.settingEl.children.length).toBeLessThan(before);
	});

	it('renders exactly one header when the row is reused (render, cleanup, render)', () => {
		const {setting, cleanup} = renderRow(item);
		cleanup?.();
		const again = item.render(setting as unknown as Parameters<typeof item.render>[0], undefined as never);
		expect(setting.settingEl.querySelectorAll('.kado-tagline')).toHaveLength(1);
		expect(setting.settingEl.querySelectorAll('img.kado-header-hanko')).toHaveLength(1);
		expect(setting.settingEl.classList.contains('kado-settings-header')).toBe(true);
		expect(setting.infoEl.hidden).toBe(true);
		expect(again).toBeTypeOf('function');
	});
});
