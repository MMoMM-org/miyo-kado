/**
 * ConfirmModal — a yes/no confirmation for destructive key actions (regenerate,
 * delete). Moved out of tabs/ApiKeyTab.ts (spec 011, T2.3) so the old tab and
 * the declarative key pages share it. Cancel comes first and has focus, so
 * the default answer is No; Confirm is a destructive ButtonComponent.
 */

import {ButtonComponent, Modal, type App} from 'obsidian';

const TITLE_ID = 'kado-confirm-title';

export class ConfirmModal extends Modal {
	private readonly title: string;
	private readonly message: string;
	private readonly onConfirm: () => Promise<void>;

	constructor(app: App, title: string, message: string, onConfirm: () => Promise<void>) {
		super(app);
		this.title = title;
		this.message = message;
		this.onConfirm = onConfirm;
	}

	onOpen(): void {
		const {contentEl} = this;
		contentEl.empty();
		contentEl.createEl('h3', {text: this.title, attr: {id: TITLE_ID}});
		contentEl.closest('[role="dialog"]')?.setAttribute('aria-labelledby', TITLE_ID);
		contentEl.createEl('p', {text: this.message});

		const buttonRow = contentEl.createDiv({cls: 'kado-confirm-buttons'});
		const cancel = new ButtonComponent(buttonRow)
			.setButtonText('Cancel')
			.onClick(() => this.close());
		new ButtonComponent(buttonRow)
			.setButtonText('Confirm')
			.setDestructive()
			.onClick(() => {
				this.close();
				void this.onConfirm();
			});
		cancel.buttonEl.focus();
	}
}
