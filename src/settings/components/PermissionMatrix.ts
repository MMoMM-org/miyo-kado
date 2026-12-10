/**
 * PermissionMatrix — renders a 4×4 resource × CRUD dot grid.
 *
 * Reusable across the global and per-key path rows (definitions/scope-lists.ts). Supports:
 * - Interactive mode: dots toggle permissions on click
 * - Constrained mode: dots disabled where maxPermissions disallows
 * - Read-only mode: all dots non-interactive (for effective permissions)
 */

import type {DataTypePermissions, ListMode} from '../../types/canonical';

const RESOURCES = ['note', 'frontmatter', 'dataviewInlineField', 'file'] as const;
type ResourceKey = typeof RESOURCES[number];

const RESOURCE_LABELS: Record<ResourceKey, string> = {
	note: 'Notes',
	frontmatter: 'Frontmatter',
	dataviewInlineField: 'Dataview',
	file: 'Files',
};

const CRUD_OPS = ['create', 'read', 'update', 'delete'] as const;
type CrudKey = typeof CRUD_OPS[number];
const CRUD_LABELS: Record<CrudKey, string> = {create: 'C', read: 'R', update: 'U', delete: 'D'};

export interface PermissionMatrixOptions {
	/** Ceiling from global area — dots disabled where this is false. */
	maxPermissions?: DataTypePermissions;
	/** When true, all dots are non-interactive. */
	readOnly?: boolean;
	/**
	 * Controls dot display meaning:
	 * - 'whitelist' (default): true → checkmark, false → empty
	 * - 'blacklist': true → empty (not blocked), false → red X (blocked)
	 */
	listMode?: ListMode;
	/** Called when any permission changes. */
	onChange: () => void;
}

function buildDotClass(isOn: boolean, isAllowed: boolean, isBlacklist: boolean): string {
	if (!isAllowed) {
		const stateClass = isBlacklist ? (isOn ? '' : ' is-blocked') : (isOn ? ' is-active' : '');
		return `kado-dot is-disabled${stateClass}`;
	}
	if (isBlacklist) {
		return isOn ? 'kado-dot' : 'kado-dot is-blocked';
	}
	return isOn ? 'kado-dot is-active' : 'kado-dot';
}

export function renderPermissionMatrix(
	containerEl: HTMLElement,
	permissions: DataTypePermissions,
	options: PermissionMatrixOptions,
): void {
	const fieldset = containerEl.createEl('fieldset', {cls: 'kado-perm-fieldset'});
	fieldset.createEl('legend', {cls: 'kado-perm-legend sr-only', text: 'Data type permissions'});
	const grid = fieldset.createDiv({cls: 'kado-perm-matrix'});

	// Header row: corner spacer + C R U D — appended directly as grid items
	// (no row wrapper; `display: contents` is only partially supported in some
	//  Obsidian/Electron builds, so we lay out each grid item directly).
	grid.createDiv({cls: 'kado-perm-label'});
	for (const op of CRUD_OPS) {
		grid.createDiv({cls: 'kado-perm-col-label', text: CRUD_LABELS[op], title: op});
	}

	// One row per resource — same flat-grid pattern: label + 4 cells.
	for (const resource of RESOURCES) {
		grid.createDiv({cls: 'kado-perm-label', text: RESOURCE_LABELS[resource]});

		const flags = permissions[resource];
		const maxFlags = options.maxPermissions?.[resource];

		for (const op of CRUD_OPS) {
			const cell = grid.createDiv({cls: 'kado-perm-cell'});
			const isOn = flags[op];
			const isAllowed = !maxFlags || maxFlags[op];
			const isBlacklist = options.listMode === 'blacklist';

			// In blacklist mode: true → empty (not blocked), false → is-blocked (X)
			// In whitelist mode: true → is-active (checkmark), false → empty
			const dotClass = buildDotClass(isOn, isAllowed, isBlacklist);

			const dot = cell.createDiv({
				cls: dotClass,
				title: `${op} — ${RESOURCE_LABELS[resource]}`,
			});
			dot.setAttribute('role', 'checkbox');
			dot.setAttribute('aria-checked', String(isOn));
			dot.setAttribute('aria-label', `${op} ${RESOURCE_LABELS[resource]}`);

			if (!isAllowed) {
				dot.setAttribute('aria-disabled', 'true');
				dot.setAttribute('tabindex', '-1');
			} else {
				dot.setAttribute('tabindex', '0');
			}

			if (!options.readOnly && isAllowed) {
				const toggle = (): void => {
					flags[op] = !flags[op];
					dot.className = buildDotClass(flags[op], true, isBlacklist);
					dot.setAttribute('aria-checked', String(flags[op]));
					options.onChange();
				};
				dot.addEventListener('click', toggle);
				dot.addEventListener('keydown', (e: KeyboardEvent) => {
					if (e.key === 'Enter' || e.key === ' ') {
						e.preventDefault();
						toggle();
					}
				});
			}
		}
	}
}
