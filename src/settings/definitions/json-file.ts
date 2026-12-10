/**
 * Browser JSON file I/O for the Backup & restore rows (spec 011): the default
 * JsonFileIo the settings tab passes to the definition builders. Kept apart
 * from the builders so tests can inject a fake instead of driving a real
 * download or file picker.
 */

import type {JsonFileIo} from './context';

/** Triggers a browser download of `contents` as a file (desktop Electron). */
function downloadJson(host: HTMLElement, filename: string, contents: string): void {
	const doc = host.ownerDocument;
	const blob = new Blob([contents], {type: 'application/json'});
	const url = URL.createObjectURL(blob);
	const anchor = createEl('a', {href: url, attr: {download: filename}});
	doc.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
	window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Opens a native file picker for one JSON file; `onError` reports an unreadable file. */
function pickJsonFile(onRead: (text: string) => void, onError: () => void): void {
	const input = createEl('input', {attr: {type: 'file', accept: 'application/json,.json'}});
	input.addEventListener('change', () => {
		const file = input.files?.[0];
		if (!file) return;
		void file.text().then(onRead, onError);
	});
	input.click();
}

/** The real JsonFileIo; `onReadError` is told when a picked file cannot be read. */
export function browserJsonFileIo(onReadError: () => void): JsonFileIo {
	return {
		downloadJson,
		pickJsonFile: onRead => pickJsonFile(onRead, onReadError),
	};
}
