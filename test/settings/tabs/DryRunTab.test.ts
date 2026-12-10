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
});
