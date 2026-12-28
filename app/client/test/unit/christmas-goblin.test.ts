import { goblinDialogs } from '@dinorpg/core/models/dialogs/data/goblin.dialog.js';
import { describe, expect, it } from 'vitest';
import { createI18n } from 'vue-i18n';

import de from '../../src/i18n/locales/DE.json';
import en from '../../src/i18n/locales/EN.json';
import es from '../../src/i18n/locales/ES.json';
import fr from '../../src/i18n/locales/FR.json';

describe('Christmas goblins translations', () => {
	it.each(Object.entries({ fr, en, es, de }))('contains every goblin translation in %s', (locale, messages) => {
		const i18n = createI18n({
			legacy: false,
			locale,
			fallbackLocale: false,
			messages: {
				[locale]: messages
			}
		});

		const keys = new Set<string>();

		for (const dialog of goblinDialogs) {
			keys.add(dialog.name);

			for (const phase of Object.values(dialog.phases)) {
				keys.add(phase.text);
			}

			for (const link of Object.values(dialog.links)) {
				keys.add(link.text);
			}
		}

		expect(keys.size).toBe(19);

		for (const key of keys) {
			expect(i18n.global.te(key, locale), `Missing translation ${locale}.${key}`).toBe(true);

			expect(i18n.global.t(key).trim().length).toBeGreaterThan(0);
		}
	});
});
