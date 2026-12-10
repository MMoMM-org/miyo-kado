/**
 * Tests for ConfirmModal (moved out of tabs/ApiKeyTab.ts for spec 011 T2.3):
 * title and message, Cancel as the default (focused, first) choice, and a
 * Confirm button built with ButtonComponent.setDestructive() instead of the
 * deprecated mod-warning class.
 */

import {describe, it, expect, vi} from 'vitest';
import type {App} from 'obsidian';
import {App as MockApp} from '../../__mocks__/obsidian';
import {ConfirmModal} from '../../../src/settings/components/ConfirmModal';

function open(onConfirm = vi.fn(async () => undefined)): {modal: ConfirmModal; onConfirm: typeof onConfirm} {
	const modal = new ConfirmModal(new MockApp() as unknown as App, 'Delete it?', 'This cannot be undone.', onConfirm);
	document.body.appendChild(modal.contentEl);
	modal.open();
	return {modal, onConfirm};
}

function button(modal: ConfirmModal, text: string): HTMLButtonElement {
	const found = Array.from(modal.contentEl.querySelectorAll('button')).find(b => b.textContent === text);
	if (!found) throw new Error(`no "${text}" button`);
	return found;
}

describe('ConfirmModal', () => {
	it('shows the title and the message', () => {
		const {modal} = open();
		expect(modal.contentEl.querySelector('h3')?.textContent).toBe('Delete it?');
		expect(modal.contentEl.textContent).toContain('This cannot be undone.');
	});

	it('puts Cancel first and focuses it (default = No)', () => {
		const {modal} = open();
		const buttons = Array.from(modal.contentEl.querySelectorAll('button')).map(b => b.textContent);
		expect(buttons).toEqual(['Cancel', 'Confirm']);
		expect(document.activeElement).toBe(button(modal, 'Cancel'));
	});

	it('builds Confirm as a destructive ButtonComponent, not a mod-warning button', () => {
		const {modal} = open();
		const confirm = button(modal, 'Confirm');
		expect(confirm.classList.contains('mod-destructive')).toBe(true);
		expect(confirm.classList.contains('mod-warning')).toBe(false);
	});

	it('Confirm closes the modal and runs onConfirm', () => {
		const {modal, onConfirm} = open();
		button(modal, 'Confirm').click();
		expect(modal.close).toHaveBeenCalled();
		expect(onConfirm).toHaveBeenCalledOnce();
	});

	it('Cancel closes the modal without running onConfirm', () => {
		const {modal, onConfirm} = open();
		button(modal, 'Cancel').click();
		expect(modal.close).toHaveBeenCalled();
		expect(onConfirm).not.toHaveBeenCalled();
	});
});
