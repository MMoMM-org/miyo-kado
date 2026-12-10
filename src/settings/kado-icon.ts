/**
 * kado-icon — the 門 (mon, "gate") glyph as Kado's sidebar/settings icon.
 *
 * Why this file exists: Obsidian's declarative settings tab shows an icon next
 * to the plugin (spec 011, PRD F2.3, SDD ADR-4). A `<text>門</text>` element
 * would depend on an installed CJK font and render differently per OS, so the
 * glyph ships as a self-contained vector outline registered via `addIcon`,
 * filled with `currentColor` so it follows the active theme.
 *
 * Attribution: the outline is the U+9580 glyph (CID 42843) of Noto Sans JP
 * Regular, Version 2.004, "© 2014-2021 Adobe (http://www.adobe.com/).",
 * licensed under the SIL Open Font License 1.1 (OFL-1.1). Full notice and
 * licence text: THIRD_PARTY_NOTICES.md at the repo root.
 * Source: https://github.com/notofonts/noto-cjk —
 * Sans/SubsetOTF/JP/NotoSansJP-Regular.otf (licence: Sans/LICENSE).
 * The path sets stroke="none" because Obsidian's .svg-icon CSS strokes icons
 * with currentColor, which would thicken this filled glyph.
 *
 * How the path was produced (one-off, not part of the build): fontTools
 * RecordingPen through a TransformPen that scales the glyph's bounding box
 * uniformly into 4–96 of a 0–100 box, centres it, and flips y (font units are
 * y-up, SVG is y-down); coordinates rounded to one decimal, absolute
 * commands only. Rendered back via FreeType to verify the shape.
 */

import {addIcon} from 'obsidian';

export const KADO_ICON_ID = 'kado-gate';

/*! 門 outline from Noto Sans JP (© 2014-2021 Adobe, http://www.adobe.com/), SIL Open Font License 1.1 — https://openfontlicense.org — full notice and licence: THIRD_PARTY_NOTICES.md */
const KADO_GATE_PATH_DATA = [
	'M36.9 25.9L36.9 36L14.5 36L14.5 25.9Z',
	'M36.9 19.9L14.5 19.9L14.5 10.6L36.9 10.6Z',
	'M85.3 25.9L85.3 36.1L61.8 36.1L61.8 25.9Z',
	'M85.3 19.9L61.8 19.9L61.8 10.6L85.3 10.6Z',
	'M89.5 4L54.3 4L54.3 42.8L85.3 42.8L85.3 85.1C85.3 87.1 84.7 87.8 82.6 87.8C80.5 87.9 73.3 88 66 87.7C67.2 89.9 68.5 93.7 69 95.9C78.5 95.9 84.8 95.7 88.5 94.4C92 93 93.3 90.5 93.3 85.1L93.3 4Z',
	'M6.7 4L6.7 96L14.5 96L14.5 42.7L44.4 42.7L44.4 4Z',
].join('');

/** Inner SVG for Obsidian's `0 0 100 100` icon viewBox. */
export const KADO_GATE_SVG = `<path fill="currentColor" stroke="none" d="${KADO_GATE_PATH_DATA}"/>`;

export function registerKadoIcon(add: (id: string, svg: string) => void = addIcon): void {
	add(KADO_ICON_ID, KADO_GATE_SVG);
}
