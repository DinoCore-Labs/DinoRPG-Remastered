import { computed, ref } from 'vue';
import { describe, expect, it, vi } from 'vitest';

import { DINOZ_STATUSES } from '@dinorpg/core/models/dinoz/statusDefinition.js';
import { DinozStatusId } from '@dinorpg/core/models/dinoz/statusList.js';

import FR from '../../src/i18n/locales/FR.json';
import EN from '../../src/i18n/locales/EN.json';
import ES from '../../src/i18n/locales/ES.json';
import DE from '../../src/i18n/locales/DE.json';
import { useDinozStatus } from '../../src/composables/useDinozStatus';
import { getImgURL } from '../../src/utils/getImgURL';
import { EmotesStatusIcons } from '../../src/components/richTextEditor/emotes/EmotesStatusIcons';

const messages = { FR, EN, ES, DE };
const locale = ref<keyof typeof messages>('FR');

vi.mock('../../src/i18n', () => ({
	getI18n: () => ({
		global: {
			t: (key: string) => {
				const [, field, id] = key.split('.');
				const status = messages[locale.value].status as Record<string, Record<string, string>>;
				return status[field]?.[id] ?? key;
			}
		}
	})
}));

describe('Dinoz status presentation', () => {
	it('provides an existing asset for every visible status', () => {
		for (const status of DINOZ_STATUSES.filter(status => status.displayed)) {
			expect(status.icon, status.key).toBeTruthy();
			expect(getImgURL('status', status.icon!), status.key).not.toBe('');
		}
	});

	it('provides names and descriptions in all four locales', () => {
		for (const [language, message] of Object.entries(messages)) {
			const status = message.status as Record<string, Record<string, string>>;
			for (const definition of DINOZ_STATUSES.filter(entry => entry.displayed)) {
				expect(status.name[definition.id]?.trim(), language + ':' + definition.key).toBeTruthy();
				expect(status.description[definition.id]?.trim(), language + ':' + definition.key).toBeTruthy();
			}
		}
	});

	it('updates localized information when the language changes', () => {
		const { getStatus } = useDinozStatus();
		const status = computed(() => getStatus(DinozStatusId.BUOY));
		try {
			for (const language of ['FR', 'EN', 'ES', 'DE'] as const) {
				locale.value = language;
				expect(status.value?.name).toBe(messages[language].status.name['1']);
				expect(status.value?.description).toBe(messages[language].status.description['1']);
			}
		} finally {
			locale.value = 'FR';
		}
	});

	it('uses a stable fallback for hidden and unknown statuses', () => {
		const { getStatus, getAdminStatuses } = useDinozStatus();
		expect(getStatus('freturn')).toMatchObject({ name: 'freturn', description: '', icon: null });
		expect(getStatus(99999)).toBeUndefined();
		expect(getAdminStatuses().some(status => status.id === DinozStatusId.FRETURN)).toBe(false);
	});

	it('preserves legacy editor shortcuts', () => {
		expect(EmotesStatusIcons.bckppck).toBe(getImgURL('status', 'fx_bckpck'));
		expect(EmotesStatusIcons.fx_brkpel).toBe(getImgURL('status', 'fx_brkpel'));
		expect(EmotesStatusIcons.brkpel2).toBe(getImgURL('status', 'fx_brkpel2'));
		expect(EmotesStatusIcons.fx_demon).toBe(getImgURL('status', 'fx_demon'));
	});
});
