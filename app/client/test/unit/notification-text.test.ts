import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { createI18n } from 'vue-i18n';

import NotificationText from '../../src/components/tools/NotificationText.vue';
import de from '../../src/i18n/locales/DE.json';
import en from '../../src/i18n/locales/EN.json';
import es from '../../src/i18n/locales/ES.json';
import fr from '../../src/i18n/locales/FR.json';

vi.mock('../../src/utils/getImgURL', () => ({ getImgURL: () => '/icon.webp' }));

function render(type: string, text: string) {
	return mount(NotificationText, { props: { type, text } });
}

describe('NotificationText', () => {
	it.each(Object.entries({ fr, en, es, de }))('renders forum data literally in %s', (locale, messages) => {
		const i18n = createI18n({
			legacy: false,
			locale,
			messages: { [locale]: { notifications: messages.notifications } }
		});
		const name = '<b>Alex</b> & Zoé';
		const topic = '[FR] <img src=x> **guide** :gold: && <br>';
		const text = i18n.global.t('notifications.forumTopicReply', { name, topic });
		const wrapper = render('forumTopicReply', text);
		expect(wrapper.element.textContent).toBe(text);
		expect(wrapper.text()).toContain(name);
		expect(wrapper.text()).toContain(topic);
		expect(wrapper.element.childElementCount).toBe(0);
	});

	it.each(['newClanJoinRequest', 'unknown'])('defaults to plain text for %s', type => {
		const text = 'A & B <strong>Test</strong> :ticket:';
		const wrapper = render(type, text);
		expect(wrapper.element.textContent).toBe(text);
		expect(wrapper.element.childElementCount).toBe(0);
	});

	it('preserves reward icons and breaks while displaying raw tags as text', () => {
		const wrapper = render('xmasReward', 'A & B<br><br>2 :ticket: <img src=x>');
		expect(wrapper.findAll('br')).toHaveLength(2);
		expect(wrapper.findAll('img')).toHaveLength(1);
		expect(wrapper.get('img').attributes('alt')).toBe('ticket');
		expect(wrapper.text()).toContain('A & B');
		expect(wrapper.text()).toContain('<img src=x>');
	});

	it('keeps the ticket icon in the English auction notification', () => {
		const wrapper = render('marketOfferWin', en.notifications.marketOfferWin.replace('{price}', '42'));
		expect(wrapper.get('img').attributes('alt')).toBe('ticket');
		expect(wrapper.text()).toContain('42');
	});
});
