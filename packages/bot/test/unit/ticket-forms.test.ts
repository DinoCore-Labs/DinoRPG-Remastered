import { MessageFlags, type ModalSubmitInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { beforeEach, expect, it, vi } from 'vitest';

import { formPrefix, openForm, submitForm } from '../../src/tickets/forms.js';

const db = vi.hoisted(() => ({ findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), findFirst: vi.fn() }));
vi.mock('../../src/database/prisma.js', () => ({
	prisma: { ticketPanel: db, ticketCategory: db, ticket: { ...db, findMany: async () => [] } }
}));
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
it.each(types)('propose les captures facultatives pour %s', async type => {
	await open(type);
	const modal = showModal.mock.calls[0][0].toJSON();
	const uploads = modal.components.filter((row: { component: { type: number } }) => row.component.type === 19);
	expect(uploads).toHaveLength(1);
	expect(uploads[0].component).toMatchObject({
		custom_id: 'screenshots',
		required: false,
		min_values: 0,
		max_values: 5
	});
});
it('conserve le champ appareil d’un formulaire déjà ouvert', async () => {
	await submitForm({
		...context,
		customId: formPrefix + 'BUG:' + context.id,
		fields: {
			fields: new Map([['device', {}]]),
			getTextInputValue: (key: string) => (key === 'device' ? 'Firefox Linux' : 'Test')
		}
	} as unknown as ModalSubmitInteraction);
	expect(db.create.mock.calls[0][0].data.description).toContain('Firefox Linux');
});
it.each(types.flatMap(type => [0, 1, 5].map(n => ({ type, n }))))(
	'transmet $n image(s) pour $type sans stocker les URL Discord en base',
	async ({ type, n }) => {
		const items = Array.from({ length: n }, (_, k) => ({
			url: 'https://cdn.discordapp.com/attachments/1/2/' + k + '.png?secret',
			size: 99,
			contentType: 'image/png'
		}));
		const uploads = new Map(items.map((item, k) => [String(k), item]));
		const guild = { id: 'g' };
		const channel = vi.spyOn(await import('../../src/tickets/channel.js'), 'ensureChannel').mockResolvedValue('ok');
		const result = await submitForm({
			...context,
			guild,
			locale: 'fr',
			customId: formPrefix + type + ':' + context.id,
			fields: {
				fields: new Map([['screenshots', {}]]),
				getTextInputValue: () => 'Test',
				getUploadedFiles: () => (n ? uploads : null)
			}
		} as unknown as ModalSubmitInteraction);
		expect(result).toBe('ok');
		expect(channel).toHaveBeenCalledWith(guild, 42, 'fr', false, items);
		expect(JSON.stringify(db.create.mock.calls)).not.toMatch(/cdn[.]discordapp[.]com|[?]secret/);
	}
);

it('conserve les réponses des anciens formulaires de traduction', async () => {
	await submitForm({
		...context,
		customId: formPrefix + 'TRANSLATION:' + context.id,
		fields: {
			fields: new Map([
				['language', {}],
				['location', {}]
			]),
			getTextInputValue: (key: string) => key
		}
	} as unknown as ModalSubmitInteraction);
	const description = db.create.mock.calls[0][0].data.description;
	for (const key of ['language', 'location', 'original', 'replacement']) expect(description).toContain('\n' + key);
});
