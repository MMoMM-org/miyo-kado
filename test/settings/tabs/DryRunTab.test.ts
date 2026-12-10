/**
 * Tests for the Permission test key dropdown (spec 011, T2.3; PRD F4.3): a key
 * switched off on its page is labelled "(disabled)" in the dropdown, an
 * enabled one is not. Guards the label while the key pages move to
 * definitions; the form itself is covered when it becomes a page (T2.4).
 */

import {describe, it, expect} from 'vitest';
import {createDryRunState, renderDryRunTab} from '../../../src/settings/tabs/DryRunTab';
import {makeApiKey, mockKadoPlugin, renderSandbox} from '../helpers';

describe('renderDryRunTab — key dropdown', () => {
	it('labels a disabled key "(disabled)" and an enabled key by its name only', () => {
		const container = renderSandbox();
		const {plugin} = mockKadoPlugin({apiKeys: [
			makeApiKey({id: 'kado_on', ref: 'k_aaaaaaaaaaaa', label: 'Claude', enabled: true}),
			makeApiKey({id: 'kado_off', ref: 'k_bbbbbbbbbbbb', label: 'Tomo', enabled: false}),
		]});

		renderDryRunTab(container, plugin, createDryRunState());

		const labels = Array.from(container.querySelector('select')?.querySelectorAll('option') ?? []).map(o => o.textContent);
		expect(labels).toEqual(['Claude', 'Tomo (disabled)']);
	});

	it('uses key refs as option values, never a secret (ADR-2)', () => {
		const container = renderSandbox();
		const keys = [
			makeApiKey({id: 'kado_on', ref: 'k_aaaaaaaaaaaa', label: 'Claude'}),
			makeApiKey({id: 'kado_off', ref: 'k_bbbbbbbbbbbb', label: 'Tomo'}),
		];
		const {plugin} = mockKadoPlugin({apiKeys: keys});
		const state = createDryRunState();

		renderDryRunTab(container, plugin, state);

		const values = Array.from(container.querySelector('select')?.querySelectorAll('option') ?? []).map(o => o.value);
		expect(values).toEqual(['k_aaaaaaaaaaaa', 'k_bbbbbbbbbbbb']);
		for (const key of keys) expect(values).not.toContain(key.id);
		expect(state.keyRef).toBe('k_aaaaaaaaaaaa');
	});
});
