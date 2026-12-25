import {
	ChannelType,
	type ChatInputCommandInteraction,
	type GuildTextBasedChannel,
	MessageFlags,
	type StringSelectMenuInteraction
} from 'discord.js';
import { beforeEach, expect, it, vi } from 'vitest';

import { ticketCommand } from '../../src/commands/ticket.js';
import { installPanel, previewCategory } from '../../src/tickets/panel.js';

const db = vi.hoisted(() => ({ findMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() }));
vi.mock('../../src/database/prisma.js', () => ({ prisma: { ticketPanel: db, ticketCategory: db } }));
const panel = { channelId: 'c', guildId: 'g', messageId: 'm' };
const message = { id: 'm', delete: vi.fn() };
const channel = { id: 'c', guildId: 'g', type: ChannelType.GuildText, send: vi.fn(), messages: { edit: vi.fn() } };
const setup = () => installPanel(channel as unknown as GuildTextBasedChannel);
const preview = () =>
	previewCategory({ channelId: 'c', guildId: 'g', message, values: ['BUG'] } as unknown as StringSelectMenuInteraction);
beforeEach(() => {
	vi.resetAllMocks();
	db.findMany.mockResolvedValue([{ type: 'BUG' }, { type: 'OTHER' }]);
	db.findUnique.mockResolvedValue(null);
	channel.send.mockResolvedValue(message);
	message.delete.mockResolvedValue(undefined);
});
it('publie les catégories actives et mémorise le message', async () => {
	await setup();
	const payload = channel.send.mock.calls[0][0];
	expect(payload.components[0].toJSON().components[0].options.map((o: { value: string }) => o.value)).toEqual([
		'BUG',
		'OTHER'
	]);
	expect(db.upsert.mock.calls[0][0].create).toEqual(panel);
});
it('actualise sans doublon et retire un menu vide', async () => {
	db.findUnique.mockResolvedValue(panel);
	db.findMany.mockResolvedValue([]);
	await setup();
	expect(channel.messages.edit).toHaveBeenCalledWith('m', expect.objectContaining({ components: [] }));
	expect(channel.send).not.toHaveBeenCalled();
});
it('remplace un message supprimé', async () => {
	db.findUnique.mockResolvedValue(panel);
	channel.messages.edit.mockRejectedValue({ code: 10008 });
	await setup();
	expect(channel.send).toHaveBeenCalledOnce();
});
it('ne republie pas sur un refus Discord', async () => {
	db.findUnique.mockResolvedValue(panel);
	channel.messages.edit.mockRejectedValue({ code: 50013 });
	await expect(setup()).rejects.toMatchObject({ code: 50013 });
	expect(channel.send).not.toHaveBeenCalled();
});
it('retire le panneau si la sauvegarde échoue', async () => {
	db.upsert.mockRejectedValue(new Error('offline'));
	await expect(setup()).rejects.toThrow('offline');
	expect(message.delete).toHaveBeenCalledOnce();
});
it('sérialise les installations simultanées', async () => {
	await Promise.all([setup(), setup()]);
	expect(channel.send).toHaveBeenCalledOnce();
});
it('revérifie le message et la catégorie à chaque sélection', async () => {
	expect(await preview()).toContain('plus actif');
	db.findUnique.mockResolvedValue(panel);
	expect(await preview()).toContain('Aucun ticket');
	db.findMany.mockResolvedValue([]);
	expect(await preview()).toContain('indisponible');
});
it('réserve la commande aux administrateurs et répond en privé', async () => {
	expect(ticketCommand.data.toJSON().options?.[0].name).toBe('setup');
	const deferReply = vi.fn();
	const editReply = vi.fn();
	await ticketCommand.execute({
		deferReply,
		editReply,
		memberPermissions: { has: () => false },
		channel
	} as unknown as ChatInputCommandInteraction);
	expect(deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });
	expect(editReply).toHaveBeenCalledWith(expect.stringContaining('administrateurs'));
	expect(channel.send).not.toHaveBeenCalled();
});
