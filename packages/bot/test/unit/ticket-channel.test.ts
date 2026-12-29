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

async function interrupted(type = 'ACCOUNT') {
	db.findFirst.mockResolvedValue({ ...ticket, type, publicAtCreation: type === 'BUG', controlsId: null });
	send.mockRejectedValueOnce(new Error('interrupted'));
	await run();
	const channel = await create.mock.results[0].value;
	Object.assign(channel, {
		guildId: 'g',
		type: ChannelType.GuildText,
		permissionsFor: () => ({ has: () => true }),
		messages: { fetch: vi.fn(async () => ({ size: 0, find: () => undefined })) }
	});
	fetchParent.mockImplementation(async id => (id === 'parent' ? { type: ChannelType.GuildCategory } : channel));
	db.findFirst.mockResolvedValue({
		...ticket,
		type,
		publicAtCreation: type === 'BUG',
		channelId: 'new',
		controlsId: null
	});
	db.updateMany.mockClear();
	send.mockClear().mockResolvedValue({ id: 'recovered' });
	return channel;
}
const retry = () => ensureChannel(guild, 42, 'fr', true);
it.each(['BUG', 'ACCOUNT'])('répare un résumé interrompu dans le salon %s', async type => {
	await interrupted(type);
	await Promise.all([retry(), retry()]);
	expect(create).toHaveBeenCalledOnce();
	expect(send).toHaveBeenCalledOnce();
	expect(send.mock.calls[0][0]).toMatchObject({
		nonce: 'ticket-summary-42',
		enforceNonce: true,
		allowedMentions: { parse: [] }
	});
	expect(db.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { controlsId: 'recovered' } }));
});
it('récupère le message si Discord a déjà accepté le résumé', async () => {
	const channel = await interrupted();
	const message = { id: 'sent', author: { id: 'bot' }, embeds: [{ author: { name: 'Ticket #42 · Test' } }] };
	channel.messages.fetch.mockResolvedValue([message]);
	await retry();
	expect(send).not.toHaveBeenCalled();
	expect(db.updateMany.mock.calls[0][0].data.controlsId).toBe('sent');
});
it('ne republie pas lorsque la recherche est incomplète', async () => {
	const channel = await interrupted();
	channel.messages.fetch.mockResolvedValue({ size: 100, find: () => undefined });
	expect(await retry()).toContain('Résumé indisponible');
	expect(send).not.toHaveBeenCalled();
});
it('ne divulgue rien en cas de changement des permissions', async () => {
	const channel = await interrupted();
	channel.permissionOverwrites.cache.get('g').deny = new PermissionsBitField();
	await retry();
	expect(send).not.toHaveBeenCalled();
	expect(remove).not.toHaveBeenCalled();
});
it('refuse une permission supplémentaire inattendue', async () => {
	const channel = await interrupted('BUG');
	channel.permissionOverwrites.cache.get('g').allow.add(P.ManageChannels);
	await retry();
	expect(send).not.toHaveBeenCalled();
});
it('ne rejoue pas le résumé pendant une soumission en double', async () => {
	await interrupted();
	await run();
	expect(send).not.toHaveBeenCalled();
});
it('abandonne la reprise si le ticket change pendant la vérification', async () => {
	await interrupted();
	db.findFirst
		.mockResolvedValueOnce({ ...ticket, channelId: 'new', type: 'ACCOUNT', publicAtCreation: false })
		.mockResolvedValueOnce(null);
	await retry();
	expect(send).not.toHaveBeenCalled();
});
const png = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
	'base64'
);
const image = {
	url: 'https://cdn.discordapp.com/attachments/123/456/photo.png?ex=secret',
	contentType: 'image/png',
	size: png.length
};
it.each(['BUG', 'SUGGESTION', 'TRANSLATION', 'ACCOUNT', 'REPORT', 'SECURITY', 'OTHER'])(
	'joint plusieurs captures au résumé %s après vérification des droits',
	async type => {
		db.findFirst.mockResolvedValue({
			...ticket,
			type,
			publicAtCreation: ['BUG', 'SUGGESTION', 'TRANSLATION'].includes(type)
		});
		const download = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(new Uint8Array(png)));
		send.mockResolvedValue({ id: 'msg' });
		await ensureChannel(guild, 42, 'fr', false, [image, image]);
		expect(download).toHaveBeenCalledTimes(2);
		expect(send.mock.calls[0][0].files).toEqual([
			{ name: 'capture-1.png', attachment: png },
			{ name: 'capture-2.png', attachment: png }
		]);
		expect(JSON.stringify(send.mock.calls[0][0])).not.toContain('secret');
	}
);
it('préserve le texte si les images sont illisibles', async () => {
	vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('oops'));
	expect(await ensureChannel(guild, 42, 'fr', false, [image])).toContain('Captures non jointes');
	expect(send.mock.calls[0][0].files).toBeUndefined();
});
it('ne télécharge rien si les permissions du salon privé sont incorrectes', async () => {
	create.mockResolvedValueOnce({ id: 'unsafe', permissionOverwrites: { cache: new Map() }, delete: remove, send });
	db.findFirst.mockResolvedValue({ ...ticket, type: 'ACCOUNT', publicAtCreation: false });
	const download = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error());
	await ensureChannel(guild, 42, 'fr', false, [image]);
	expect(download).not.toHaveBeenCalled();
	expect(send).not.toHaveBeenCalled();
	expect(remove).toHaveBeenCalledOnce();
});
