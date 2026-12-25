import { MessageFlags, type ModalSubmitInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { beforeEach, expect, it, vi } from 'vitest';

import { formPrefix, openForm, submitForm } from '../../src/tickets/forms.js';

const db = vi.hoisted(() => ({ findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), findFirst: vi.fn() }));
vi.mock('../../src/database/prisma.js', () => ({ prisma: { ticketPanel: db, ticketCategory: db, ticket: db } }));
const types = ['BUG', 'SUGGESTION', 'TRANSLATION', 'ACCOUNT', 'REPORT', 'SECURITY', 'OTHER'];
const context = { guildId: 'g', channelId: 'c', message: { id: 'm' }, id: '1234567890123456789', user: { id: 'u' } };
const showModal = vi.fn(),
	reply = vi.fn();
const open = (type: string) =>
	openForm({ ...context, values: [type], showModal, reply } as unknown as StringSelectMenuInteraction);
const submit = (type: string, answer = ' réponse ') =>
	submitForm({
		...context,
		customId: formPrefix + type + ':' + context.id,
		fields: { getTextInputValue: (key: string) => (key === 'title' ? ' Sujet ' : answer) }
	} as unknown as ModalSubmitInteraction);
beforeEach(() => {
	vi.resetAllMocks();
	db.findUnique.mockResolvedValue({ guildId: 'g', messageId: 'm' });
	db.findMany.mockResolvedValue(types.map(type => ({ type })));
	db.create.mockResolvedValue({ id: 42 });
});
it.each(types)('ouvre et enregistre %s', async type => {
	await open(type);
	const json = showModal.mock.calls[0][0].toJSON();
	expect(json.custom_id).toBe(formPrefix + type + ':' + context.id);
	const visible = ['BUG', 'SUGGESTION', 'TRANSLATION'].includes(type);
	expect(Boolean(json.components[0].description)).toBe(visible);
	expect(json.components.length).toBeLessThanOrEqual(5);
	expect(json.components.length).toBeGreaterThan(1);
	expect(await submit(type)).toContain('#42');
	expect(db.create.mock.calls[0][0].data).toMatchObject({
		title: 'Sujet',
		publicAtCreation: visible,
		type,
		description: expect.stringContaining('réponse'),
		authorId: 'u',
		history: { create: { action: 'CREATED', toStatus: 'OPEN' } }
	});
});
it('refuse un panneau périmé', async () => {
	db.findUnique.mockResolvedValue(null);
	await open('BUG');
	expect(reply).toHaveBeenCalledWith(expect.objectContaining({ flags: MessageFlags.Ephemeral }));
	expect(showModal).not.toHaveBeenCalled();
});
it('vérifie la catégorie à la soumission', async () => {
	await open('ACCOUNT');
	db.findMany.mockResolvedValue([]);
	await submit('ACCOUNT');
	expect(db.create).not.toHaveBeenCalled();
});
it.each(['   ', 'x'.repeat(1501)])('refuse une réponse invalide', async answer => {
	await submit('OTHER', answer);
	expect(db.create).not.toHaveBeenCalled();
});
it('retrouve le ticket lors du rejeu du formulaire', async () => {
	db.create.mockRejectedValue({ code: 'P2002' });
	db.findFirst.mockResolvedValue({ id: 12 });
	expect(await submit('BUG')).toContain('#12');
	expect(db.findFirst.mock.calls[0][0].where).toEqual({
		guildId: 'g',
		authorId: 'u',
		type: 'BUG',
		submissionId: context.id
	});
});
