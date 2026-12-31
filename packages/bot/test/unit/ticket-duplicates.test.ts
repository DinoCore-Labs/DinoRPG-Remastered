import { ChannelType, type ModalSubmitInteraction } from 'discord.js';
import { beforeEach, expect, it, vi } from 'vitest';

import { messages } from '../../src/i18n/index.js';
import { similarity } from '../../src/tickets/duplicates.js';
import { formPrefix, submitForm } from '../../src/tickets/forms.js';

const db = vi.hoisted(() => ({ findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), channel: vi.fn() }));
vi.mock('../../src/database/prisma.js', () => ({
	prisma: {
		ticket: db,
		ticketPanel: db,
		ticketCategory: {
			findMany: async () =>
				['BUG', 'SUGGESTION', 'TRANSLATION', 'SECURITY', 'OTHER', 'REPORT', 'ACCOUNT'].map(type => ({ type }))
		}
	}
}));
vi.mock('../../src/tickets/channel.js', () => ({ ensureChannel: db.channel }));
const ui = messages('fr');
const title = 'Trésor bloqué dans les cavernes';
const id = '1234567890123456789';
const user = { id: 'u' };
const image = { url: 'https://cdn.discordapp.com/attachments/1/2/img.png?private' };
const update = vi.fn(),
	wait = vi.fn(),
	editReply = vi.fn();
const everyone = { id: 'g' };
const guild = {
	id: 'g',
	roles: { everyone },
	members: { fetch: async () => user },
	channels: { cache: new Map(), fetch: vi.fn() }
};
function submit(type = 'BUG') {
	return submitForm({
		guildId: 'g',
		channelId: 'panel',
		guild,
		user,
		locale: 'fr',
		message: { id: 'm' },
		customId: formPrefix + type + ':' + id,
		editReply,
		fields: {
			fields: new Map([['screenshots', {}]]),
			getTextInputValue: (key: string) => (key === 'title' ? title : 'details'),
			getUploadedFiles: () => new Map([['img', image]])
		}
	} as unknown as ModalSubmitInteraction);
}
function channel(visible = true, publicRead = true) {
	return {
		guildId: 'g',
		type: ChannelType.GuildText,
		permissionsFor: (member: unknown) => ({ has: () => (member === everyone ? publicRead : visible) })
	};
}
beforeEach(() => {
	vi.resetAllMocks();
	guild.channels.cache.clear();
	guild.channels.fetch.mockResolvedValue(guild.channels.cache);
	guild.channels.cache.set('c', channel());
	db.findMany.mockResolvedValue([{ id: 12, title, channelId: 'c' }]);
	db.findUnique.mockResolvedValue({ guildId: 'g', messageId: 'm' });
	db.create.mockResolvedValue({ id: 42 });
	db.channel.mockResolvedValue('created');
	editReply.mockResolvedValue({ awaitMessageComponent: wait });
	wait.mockResolvedValue({ customId: 'duplicate:create:' + id, update });
});
it('matches normalized and reordered titles without matching generic words', () => {
	expect(similarity(title, 'TRESOR BLOQUE dans les cavernes !')).toBe(1);
	expect(similarity(title, 'Cavernes : trésor bloqué')).toBeGreaterThan(0);
	expect(similarity('Bug de combat', 'Bug de connexion')).toBe(0);
	expect(similarity('Bug', 'BUG')).toBe(0);
});
it.each(['BUG', 'SUGGESTION'])('confirms %s before writing and keeps the original uploads', async type => {
	expect(await submit(type)).toBe('created');
	expect(db.findMany).toHaveBeenCalledWith(
		expect.objectContaining({
			where: expect.objectContaining({
				guildId: 'g',
				type,
				publicAtCreation: true,
				channelId: { not: null },
				status: { in: ['OPEN', 'CLAIMED', 'WAITING_USER', 'IN_PROGRESS'] }
			}),
			select: { id: true, title: true, channelId: true }
		})
	);
	expect(editReply.mock.calls[0][0].content).toContain('https://discord.com/channels/g/c');
	expect(editReply.mock.calls[0][0].allowedMentions.parse).toEqual([]);
	const filter = wait.mock.calls[0][0].filter;
	expect(filter({ user, customId: 'duplicate:create:' + id })).toBe(true);
	expect(filter({ user: { id: 'other' }, customId: 'duplicate:create:' + id })).toBe(false);
	expect(filter({ user, customId: 'duplicate:create:other' })).toBe(false);
	expect(update.mock.invocationCallOrder[0]).toBeLessThan(db.create.mock.invocationCallOrder[0]);
	expect(db.create).toHaveBeenCalledOnce();
	expect(db.channel).toHaveBeenCalledWith(guild, 42, 'fr', false, [image]);
});
it.each(['TRANSLATION', 'SECURITY', 'OTHER', 'REPORT', 'ACCOUNT'])('skips %s entirely', async type => {
	expect(await submit(type)).toBe('created');
	expect(db.findMany).not.toHaveBeenCalled();
});
it('excludes missing, restricted and private channels', async () => {
	guild.channels.cache.set('c', channel(false));
	guild.channels.cache.set('private', channel(true, false));
	db.findMany.mockResolvedValue(['missing', 'c', 'private'].map(channelId => ({ id: 3, title, channelId })));
	expect(await submit()).toBe('created');
	expect(editReply).not.toHaveBeenCalled();
});
it('limits results to the three strongest matches', async () => {
	db.findMany.mockResolvedValue(
		[1, 2, 3, 4].map(n => ({ id: n, title: n === 1 ? 'Trésor bloqué' : title, channelId: 'c' }))
	);
	await submit();
	expect(editReply.mock.calls[0][0].content.match(/discord.com\/channels/g)).toHaveLength(3);
	expect(editReply.mock.calls[0][0].content).not.toContain('[#1]');
});
it('cancels without saving', async () => {
	wait.mockResolvedValue({ customId: 'duplicate:cancel:' + id, update });
	expect(await submit()).toBe(ui.cancelled);
	expect(db.create).not.toHaveBeenCalled();
	expect(db.channel).not.toHaveBeenCalled();
});
it('expires without creating a ticket', async () => {
	wait.mockRejectedValue(new Error('timeout'));
	expect(await submit()).toBe(ui.duplicateExpired);
	expect(db.create).not.toHaveBeenCalled();
});
it('checks the panel again after confirmation', async () => {
	db.findUnique.mockResolvedValueOnce({ guildId: 'g', messageId: 'm' }).mockResolvedValueOnce(null);
	expect(await submit()).toBe(ui.unavailable);
	expect(db.create).not.toHaveBeenCalled();
});

it('checks current permissions before displaying a cached public title', async () => {
	guild.channels.fetch.mockResolvedValueOnce(new Map([['c', channel(true, false)]]));
	expect(await submit()).toBe('created');
	expect(guild.channels.fetch).toHaveBeenCalledOnce();
	expect(editReply).not.toHaveBeenCalled();
});
it('omits candidates when Discord cannot confirm access', async () => {
	guild.channels.fetch.mockRejectedValueOnce(new Error('offline'));
	expect(await submit()).toBe('created');
	expect(editReply).not.toHaveBeenCalled();
});

it('checks all ranked matches with one channel list, including matches behind hidden tickets', async () => {
	db.findMany.mockResolvedValue(
		Array.from({ length: 10 }, (_, i) => ({ id: i + 1, title, channelId: i === 0 ? 'c' : 'hidden' }))
	);
	await submit();
	expect(guild.channels.fetch).toHaveBeenCalledOnce();
	expect(editReply.mock.calls[0][0].content).toContain('[#1]');
	expect(editReply.mock.calls[0][0].content).not.toContain('hidden');
});
