/**
 * TagRulesSection — editor for tag access rules (#81), shared by the global
 * security tab and the API key tab.
 *
 * Renders two tag lists — "Only notes tagged" (tagAllow) and "Never notes
 * tagged" (tagDeny) — with the deny-wins / untagged-blocked hint. Edits mutate
 * the lists in place and save; only structural changes (add/remove)
 * redisplay, so typing never loses focus. Each callback re-reads its list from
 * `rules` (which may be a live view whose arrays an import replaced) and
 * ignores an entry that no longer exists.
 */

import type {App} from 'obsidian';
import {renderTagEntry} from './TagEntry';

/** The two rule lists of a scope (SecurityConfig or ApiKeyConfig). */
export interface TagRuleLists {
	tagAllow: string[];
	tagDeny: string[];
}

export interface TagRulesSectionOptions {
	app: App;
	/** Persists the config after any change. */
	onSave: () => void;
	/** Re-renders after structural changes (entry added/removed). */
	onRedisplay: () => void;
}

interface RuleListSpec {
	key: keyof TagRuleLists;
	label: string;
	addText: string;
	badge: {text: string; title: string};
}

export function renderTagRulesSection(parentEl: HTMLElement, rules: TagRuleLists, options: TagRulesSectionOptions): void {
	const containerEl = parentEl.createDiv({cls: 'kado-tag-rules'});
	containerEl.createDiv({cls: 'kado-section-label', text: 'Tag rules'});
	containerEl.createEl('p', {
		cls: 'setting-item-description',
		text: 'Applies to notes only — files use path rules. Deny wins. '
			+ 'Untagged notes are blocked when "Only notes tagged" is set; an empty list means no restriction.',
	});

	const specs: RuleListSpec[] = [
		{key: 'tagAllow', label: 'Only notes tagged', addText: '+ add allowed tag', badge: {text: 'Allow', title: 'A note must carry one of these tags'}},
		{key: 'tagDeny', label: 'Never notes tagged', addText: '+ add denied tag', badge: {text: 'Deny', title: 'Notes carrying this tag are denied'}},
	];
	for (const spec of specs) renderRuleList(containerEl, rules, spec, options);
}

function renderRuleList(containerEl: HTMLElement, rules: TagRuleLists, spec: RuleListSpec, options: TagRulesSectionOptions): void {
	containerEl.createDiv({cls: 'kado-tag-rule-label', text: spec.label});
	const listEl = containerEl.createDiv();
	const initial = rules[spec.key];
	for (let i = 0; i < initial.length; i++) {
		renderTagEntry(listEl, initial[i] ?? '', {
			app: options.app,
			badge: spec.badge,
			onChange: (newTag) => {
				const list = rules[spec.key];
				if (i >= list.length) return;
				list[i] = newTag;
				options.onSave();
			},
			onRemove: () => {
				const list = rules[spec.key];
				if (i >= list.length) return;
				list.splice(i, 1);
				options.onSave();
				options.onRedisplay();
			},
		});
	}
	const addBtn = containerEl.createEl('button', {cls: 'kado-add-btn', text: spec.addText});
	addBtn.addEventListener('click', () => {
		rules[spec.key].push('');
		options.onSave();
		options.onRedisplay();
	});
}
