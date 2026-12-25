import {
	ChannelType,
	type Guild,
	type OverwriteResolvable,
	OverwriteType,
	PermissionFlagsBits as P,
	PermissionsBitField
} from 'discord.js';
import { beforeEach, expect, it, vi } from 'vitest';

import { ensureChannel } from '../../src/tickets/channel.js';

const db = vi.hoisted(() => ({ findFirst: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() }));
vi.mock('../../src/database/prisma.js', () => ({ prisma: { ticket: db } }));
const ticket = {
	id: 42,
	guildId: 'g',
	authorId: 'user',
	type: 'BUG',
	publicAtCreation: true,
	status: 'OPEN',
	channelId: null,
	category: { staffRoleId: 'staff', discordCategoryId: 'parent' },
	title: 'Sujet',
	description: '@everyone',
	createdAt: new Date()
};
const send = vi.fn(),
	remove = vi.fn(),
	create = vi.fn(),
	fetchRole = vi.fn(),
	fetchParent = vi.fn();
const guild = {
	id: 'g',
	client: { user: { id: 'bot' } },
	roles: { fetch: fetchRole },
	channels: { create, fetch: fetchParent }
} as unknown as Guild;
const run = () => ensureChannel(guild, 42);
beforeEach(() => {
	vi.resetAllMocks();
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
	db.findFirst.mockResolvedValue(ticket);
	db.updateMany.mockResolvedValue({ count: 1 });
	fetchRole.mockResolvedValue({ id: 'staff' });
	fetchParent.mockResolvedValue({ type: ChannelType.GuildCategory });
	remove.mockResolvedValue(undefined);
	create.mockImplementation(async ({ permissionOverwrites }) => {
		const cache = new Map(
			permissionOverwrites.map((o: OverwriteResolvable) => [
				o.id,
				{ type: o.type, allow: new PermissionsBitField(o.allow), deny: new PermissionsBitField(o.deny) }
			])
		);
		return { id: 'new', send, delete: remove, permissionOverwrites: { cache } };
	});
});
it('crée le salon public et publie le résumé sans notification', async () => {
	expect(await run()).toContain('<#new>');
	const options = create.mock.calls[0][0];
	expect(options.name).toBe('bug-0042');
	expect(options.parent).toBe('parent');
	expect(options.permissionOverwrites).toEqual([
		{
			id: 'g',
			type: OverwriteType.Role,
			allow: [P.ViewChannel, P.ReadMessageHistory],
			deny: expect.arrayContaining([P.SendMessages, P.AttachFiles])
		},
		...['bot', 'user', 'staff'].map(id => ({
			id,
			type: id === 'staff' ? OverwriteType.Role : OverwriteType.Member,
			allow: expect.arrayContaining([P.ViewChannel, P.SendMessages, P.ReadMessageHistory])
		}))
	]);
	expect(db.updateMany.mock.calls[0][0].data).toEqual({ channelId: 'new' });
	expect(send.mock.calls[0][0].allowedMentions).toEqual({ parse: [] });
	expect(send.mock.calls[0][0].embeds[0].toJSON().description).toBe('@everyone');
});
it('fonctionne sans rôle et catégorie configurés', async () => {
	db.findFirst.mockResolvedValue({ ...ticket, category: { staffRoleId: null, discordCategoryId: null } });
	expect(await run()).toContain('<#new>');
	expect(create.mock.calls[0][0].permissionOverwrites).toHaveLength(3);
});
it('refuse @everyone comme staff', async () => {
	db.findFirst.mockResolvedValue({ ...ticket, category: { staffRoleId: 'g', discordCategoryId: null } });
	expect(await run()).toContain('indisponible');
	expect(create).not.toHaveBeenCalled();
});
it('refuse une catégorie Discord invalide', async () => {
	fetchParent.mockResolvedValue(null);
	await run();
	expect(create).not.toHaveBeenCalled();
});
it('ne publie rien si les permissions sont incomplètes', async () => {
	create.mockResolvedValue({ id: 'unsafe', permissionOverwrites: { cache: new Map() }, delete: remove, send });
	await run();
	expect(remove).toHaveBeenCalledOnce();
	expect(send).not.toHaveBeenCalled();
});
it('regroupe les demandes simultanées', async () => {
	await Promise.all([run(), run()]);
	expect(create).toHaveBeenCalledOnce();
});
it('renvoie le salon déjà lié', async () => {
	db.findFirst.mockResolvedValue({ ...ticket, channelId: 'old' });
	expect(await run()).toContain('<#old>');
	expect(create).not.toHaveBeenCalled();
});
it('ignore les tickets fermés', async () => {
	db.findFirst.mockResolvedValue({ ...ticket, status: 'CLOSED' });
	await run();
	expect(create).not.toHaveBeenCalled();
});
it('permet une nouvelle tentative après refus Discord', async () => {
	create.mockRejectedValueOnce(new Error('denied'));
	expect(await run()).toContain('#42');
	expect(db.updateMany).not.toHaveBeenCalled();
	expect(await run()).toContain('<#new>');
});
it('supprime le salon concurrent sans publier', async () => {
	db.updateMany.mockResolvedValue({ count: 0 });
	db.findUnique.mockResolvedValue({ channelId: 'winner' });
	expect(await run()).toContain('<#winner>');
	expect(remove).toHaveBeenCalledOnce();
	expect(send).not.toHaveBeenCalled();
});
it('conserve le lien si le résumé échoue', async () => {
	send.mockRejectedValueOnce(new Error('denied'));
	expect(await run()).toContain('<#new>');
	expect(remove).not.toHaveBeenCalled();
});

it.each(['BUG', 'SUGGESTION', 'TRANSLATION'])('autorise uniquement la lecture pour %s', async type => {
	db.findFirst.mockResolvedValue({ ...ticket, type });
	await run();
	const rule = create.mock.calls[0][0].permissionOverwrites[0];
	expect(rule.allow).toEqual([P.ViewChannel, P.ReadMessageHistory]);
	expect(rule.deny).toEqual(
		expect.arrayContaining([
			P.SendMessages,
			P.AttachFiles,
			P.CreatePublicThreads,
			P.CreatePrivateThreads,
			P.SendMessagesInThreads
		])
	);
	expect(send).toHaveBeenCalledOnce();
});
it.each(['ACCOUNT', 'REPORT', 'SECURITY', 'OTHER', 'BUG'])(
	'protège les catégories privées et les anciens tickets %s',
	async type => {
		db.findFirst.mockResolvedValue({ ...ticket, type, publicAtCreation: type !== 'BUG' });
		await run();
		expect(create.mock.calls[0][0].permissionOverwrites[0]).toEqual({
			id: 'g',
			type: OverwriteType.Role,
			deny: [P.ViewChannel]
		});
		expect(send).toHaveBeenCalledOnce();
	}
);
