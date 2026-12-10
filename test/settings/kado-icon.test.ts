/**
 * kado-icon — verifies the 門 gate icon is a self-contained, theme-following
 * vector fragment that satisfies Obsidian's `addIcon` contract (inner SVG in a
 * 0–100 box, filled with currentColor) and registers under a stable ID.
 */

import {describe, it, expect, vi} from 'vitest';
import {KADO_GATE_SVG, KADO_ICON_ID, registerKadoIcon} from '../../src/settings/kado-icon';

function pathData(svg: string): string {
	const match = /\sd="([^"]*)"/.exec(svg);
	if (!match) throw new Error('no d attribute in icon SVG');
	return match[1] ?? '';
}

describe('KADO_GATE_SVG', () => {
	it('is a single <path> element with currentColor fill and no stroke', () => {
		expect(KADO_GATE_SVG).toMatch(/^<path fill="currentColor" stroke="none" d="[^"]+"\/>$/);
	});

	it('contains no <text>, <script> or external reference', () => {
		expect(KADO_GATE_SVG).not.toMatch(/<text|<script|href|url\(|xlink|https?:/i);
	});

	it('uses only absolute commands with coordinates inside the 0–100 box', () => {
		const d = pathData(KADO_GATE_SVG);
		expect(d).toMatch(/^[MLCQZ0-9.\s-]+$/);
		const numbers = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
		expect(numbers.length).toBeGreaterThan(0);
		for (const n of numbers) {
			expect(n).toBeGreaterThanOrEqual(0);
			expect(n).toBeLessThanOrEqual(100);
		}
	});
});

describe('registerKadoIcon', () => {
	it('uses the kado-gate icon ID', () => {
		expect(KADO_ICON_ID).toBe('kado-gate');
	});

	it('registers the gate SVG once through the injected add function', () => {
		const add = vi.fn();

		registerKadoIcon(add);

		expect(add).toHaveBeenCalledTimes(1);
		expect(add).toHaveBeenCalledWith('kado-gate', KADO_GATE_SVG);
	});
});
