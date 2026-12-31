import { ChannelType, type ChatInputCommandInteraction, type GuildTextBasedChannel, MessageFlags } from 'discord.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ticketCommand } from '../../src/commands/ticket.js';
import { installPanel } from '../../src/tickets/panel.js';

const db = vi.hoisted(() => ({
	findFirst: vi.fn(),
	updateMany: vi.fn(),
	findMany: vi.fn(),
	findUnique: vi.fn(),
	upsert: vi.fn()
}));
vi.mock('../../src/database/prisma.js', () => ({ prisma: { ticket: db, ticketPanel: db, ticketCategory: db } }));
const panel = { channelId: 'c', guildId: 'g', messageId: 'm' };
const message = { id: 'm', delete: vi.fn() };
const channel = { id: 'c', guildId: 'g', type: ChannelType.GuildText, send: vi.fn(), messages: { edit: vi.fn() } };
const setup = () => installPanel(channel as unknown as GuildTextBasedChannel);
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

afterEach(() => {
	vi.unstubAllEnvs();
});
async function repair() {
	vi.stubEnv('GUILD_ID', 'g');
	db.findFirst.mockResolvedValue({
		id: 42,
		guildId: 'g',
		channelId: 'c',
		controlsId: 'original',
		status: 'OPEN',
		priority: 'NORMAL',
		updatedAt: new Date(1)
	});
	await ticketCommand.execute({
		guildId: 'g',
		channel,
		memberPermissions: { has: () => true },
		options: { getSubcommand: () => 'controles' },
		deferReply: vi.fn(),
		editReply: vi.fn()
	} as unknown as ChatInputCommandInteraction);
}
it('edits the original ticket without replacing attachments or embeds', async () => {
	await repair();
	expect(channel.messages.edit.mock.calls[0][0]).toBe('original');
	const payload = channel.messages.edit.mock.calls[0][1];
	expect(payload).not.toHaveProperty('embeds');
	expect(payload).not.toHaveProperty('attachments');
	expect(channel.send).not.toHaveBeenCalled();
});
it('removes a redundant panel when another repair wins', async () => {
	channel.messages.edit.mockRejectedValue({ code: 10008 });
	db.updateMany.mockResolvedValue({ count: 0 });
	await repair();
	expect(db.updateMany.mock.calls[0][0].where).toMatchObject({ controlsId: 'original', updatedAt: new Date(1) });
	expect(message.delete).toHaveBeenCalledOnce();
});
it('keeps a replacement when the database confirms it after a timeout', async () => {
	channel.messages.edit.mockRejectedValue({ code: 10008 });
	db.updateMany.mockRejectedValue(new Error('timeout'));
	db.findUnique.mockResolvedValue({ controlsId: 'm' });
	await repair();
	expect(message.delete).not.toHaveBeenCalled();
});
it('does not replace controls when Discord denies the edit', async () => {
	channel.messages.edit.mockRejectedValue({ code: 50013 });
	await expect(repair()).rejects.toMatchObject({ code: 50013 });
	expect(channel.send).not.toHaveBeenCalled();
});
