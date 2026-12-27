import type { ModalSubmitInteraction, StringSelectMenuInteraction } from 'discord.js';
import { expect, it, vi } from 'vitest';

import { progress, progressionCommands } from '../../src/commands/progression.js';
import { ticketCommand } from '../../src/commands/ticket.js';
import { noticeText } from '../../src/github/notices.js';
import { catalogs, language, messages } from '../../src/i18n/index.js';
import { formPrefix, openForm, submitForm } from '../../src/tickets/forms.js';
import { categories, isPublicType } from '../../src/tickets/panel.js';

const create = vi.hoisted(() => vi.fn(async (_args: unknown) => ({ id: 42 })));
vi.mock('../../src/database/prisma.js', () => ({
	prisma: {
		ticket: { create },
		ticketPanel: { findUnique: async () => ({ guildId: 'g', messageId: 'm' }) },
		ticketCategory: { findMany: async () => Object.keys(categories).map(type => ({ type })) }
	}
}));
const context = { guildId: 'g', channelId: 'c', message: { id: 'm' }, id: '1234567890123456789', user: { id: 'u' } };

it.each(['en-US', 'es-419', 'de', 'fr', 'it', 'en-GB', 'es-ES'])('valide les sept formulaires en %s', async locale => {
	const ui = messages(locale);
	for (const type of Object.keys(categories) as (keyof typeof categories)[]) {
		const showModal = vi.fn();
		await openForm({ ...context, locale, values: [type], showModal } as unknown as StringSelectMenuInteraction);
		const modal = showModal.mock.calls[0][0].toJSON();
		expect(modal.title).toBe(ui[categories[type][1]]);
		expect(modal.custom_id).toBe(formPrefix + type + ':' + context.id);
		expect(modal.components[0].label).toBe(ui.subject);
		expect(modal.components[0].component.placeholder).toBe(ui.summary);
		expect(modal.components[0].description).toBe(isPublicType(type) ? ui.publicWarning : undefined);
	}
});
it.each(Object.entries(catalogs))('vérifie les clés et variables de %s', (_, catalog) => {
	expect(Object.keys(catalog).sort()).toEqual(Object.keys(catalogs.fr).sort());
	for (const key of Object.keys(catalog) as (keyof typeof catalog)[]) {
		expect(catalog[key].trim()).not.toBe('');
		const tokens = (value: string) => value.match(/\{\w+\}|<@USER>|https:\/\/dinorpg.fr|RESET/g)?.sort();
		expect(tokens(catalog[key])).toEqual(tokens(catalogs.fr[key]));
	}
});
it('conserve la langue du ticket et le texte du joueur sans traduire sa saisie', async () => {
	await submitForm({
		...context,
		locale: 'es-419',
		customId: formPrefix + 'BUG:' + context.id,
		fields: { getTextInputValue: () => 'Signaler un bug' }
	} as unknown as ModalSubmitInteraction);
	expect(create).toHaveBeenCalledWith(
		expect.objectContaining({
			data: expect.objectContaining({
				locale: 'es',
				title: 'Signaler un bug',
				description: expect.stringContaining('Pasos para reproducir el error\nSignaler un bug')
			})
		})
	);
	expect(noticeText('CLOSED', 'completed', null, 'es')).toContain('Falta confirmar');
	expect(noticeText('DEPLOYED', null, '1.2.3', 'de')).toContain('verfügbar, Version 1.2.3');
});
it('préserve les commandes et les descriptions localisées', () => {
	for (const cmd of [ticketCommand, ...progressionCommands]) {
		const json = cmd.data.toJSON();
		expect(json.description_localizations?.['en-US']).toBeTruthy();
		expect(json.description_localizations?.de).toBeTruthy();
	}
	expect(ticketCommand.data.toJSON().options?.[0].name).toBe('setup');
	expect(progress(0, 'en-GB').target).toContain('until');
	expect(language('es-419')).toBe('es');
	expect(messages('ja')).toBe(catalogs.fr);
	expect(messages()).toBe(catalogs.fr);
});
