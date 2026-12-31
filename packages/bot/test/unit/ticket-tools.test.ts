import { type ButtonInteraction, ChannelType, type Guild, MessageFlags, PermissionsBitField } from 'discord.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { messages } from '../../src/i18n/index.js';
import { permissions } from '../../src/tickets/channel.js';
import { controls, toolPrefix } from '../../src/tickets/staff.js';
import { handleTool } from '../../src/tickets/tools.js';

const db = vi.hoisted(() => ({
	ticket: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn(), findUniqueOrThrow: vi.fn() },
	ticketNote: { findMany: vi.fn() },
	ticketCategory: { findMany: vi.fn(), findFirst: vi.fn() },
	$transaction: vi.fn()
}));
vi.mock('../../src/database/prisma.js', () => ({ prisma: db }));
vi.mock('../../src/log.js', () => ({ log: vi.fn() }));
const staffRoleId = 'staff';
const category = { type: 'ACCOUNT', staffRoleId, enabled: true, discordCategoryId: null };
const dest = { ...category, type: 'REPORT', staffRoleId: 'reports' };
const t = {
	id: 4,
	guildId: 'g',
	channelId: 'ch',
	controlsId: 'm',
	authorId: 'u',
	assignedToId: 'mod',
	updatedAt: new Date(1),
	status: 'WAITING_USER',
	priority: 'NORMAL',
	locale: 'en',
	type: 'ACCOUNT',
	publicAtCreation: false,
	category
} as const;
const channel = {
	id: 'ch',
	type: ChannelType.GuildText,
	guildId: 'g',
	name: 'compte-0004',
	parentId: null,
	permissionOverwrites: { cache: new Map() },
	permissionsFor: () => ({ has: () => true }),
	send: vi.fn(),
	edit: vi.fn()
};
const guild = {
	id: 'g',
	client: { user: { id: 'bot' } },
	channels: { fetch: vi.fn() },
	members: { fetch: vi.fn() },
	roles: { fetch: vi.fn() }
};
const rules = (role: string) =>
	new Map(
		permissions(guild as unknown as Guild, 'u', role, false).map(r => [
			r.id,
			{
				type: r.type,
				allow: new PermissionsBitField(r.allow ?? []),
				deny: new PermissionsBitField('deny' in r ? r.deny : [])
			}
		])
	);
function interaction(key: string, submit = false, value = 'REPORT') {
	return {
		customId: toolPrefix + '4:' + key + (submit ? ':1' : ''),
		guild,
		guildId: 'g',
		channelId: 'ch',
		locale: 'fr',
		user: { id: 'mod' },
		member: { roles: ['staff', 'reports'] },
		memberPermissions: { has: () => false },
		message: { id: 'm', edit: vi.fn(), embeds: [] },
		isModalSubmit: () => submit,
		isButton: () => !submit,
		deferred: false,
		deferReply: vi.fn(async function (this: { deferred: boolean }) {
			this.deferred = true;
		}),
		reply: vi.fn(),
		showModal: vi.fn(),
		editReply: vi.fn(),
		fields: {
			getSelectedUsers: () => ({ first: () => ({ id: 'target' }) }),
			getTextInputValue: () => value,
			getStringSelectValues: () => [value]
		}
	};
}
const run = (i: ReturnType<typeof interaction>) => handleTool(i as unknown as ButtonInteraction);
beforeEach(() => {
	vi.resetAllMocks();
	vi.stubEnv('GUILD_ID', 'g');
	db.ticket.findFirst.mockResolvedValue(t);
	db.ticket.update.mockResolvedValue(t);
	db.ticket.updateMany.mockResolvedValue({ count: 1 });
	db.ticket.findUniqueOrThrow.mockResolvedValue(t);
	db.ticketCategory.findFirst.mockResolvedValue(dest);
	db.ticketCategory.findMany.mockResolvedValue([
		dest,
		{ ...dest, type: 'BUG' },
		{ ...dest, type: 'SECURITY', staffRoleId: 'other' }
	]);
	db.$transaction.mockImplementation(async fn => fn(db));
	guild.channels.fetch.mockResolvedValue(channel);
	guild.roles.fetch.mockResolvedValue({ managed: false });
	guild.members.fetch.mockResolvedValue({
		permissions: { has: () => false },
		roles: { cache: new Map([['staff', {}]]) }
	});
	channel.permissionOverwrites.cache = rules('staff');
	channel.send.mockResolvedValue({ createdAt: new Date(5) });
});
afterEach(() => {
	vi.unstubAllEnvs();
});
it('keeps the ticket controls within Discord limits', () => {
	const rows = controls(t).components;
	expect(rows).toHaveLength(4);
	expect(rows[3].toJSON().components).toHaveLength(5);
});
it.each(['quickReply', 'newNote', 'transferTicket', 'moveTicket'])(
	'builds a valid %s modal bound to the current version',
	async key => {
		const i = interaction(key);
		await run(i);
		const modal = i.showModal.mock.calls[0][0].toJSON();
		expect(modal.custom_id).toBe(i.customId + ':1');
		const options = modal.components[0].component.options;
		if (key === 'moveTicket') expect(options.map((o: { value: string }) => o.value)).toEqual(['REPORT']);
		if (key === 'quickReply') expect(options[0].label).toBe(messages('en').replyDetails);
	}
);
it('denies the author, other roles and stale controls access to notes', async () => {
	for (const patch of [{ member: { roles: ['other'] } }, { user: { id: 'u' } }, { message: { id: 'old' } }]) {
		const i = interaction('staffNotes');
		Object.assign(i, patch);
		await run(i);
		expect(i.deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });
	}
	expect(db.ticketNote.findMany).not.toHaveBeenCalled();
});
it('stores notes separately and returns them only in a private file', async () => {
	const i = interaction('newNote', true, 'internal');
	await run(i);
	expect(db.ticket.update.mock.calls[0][0].data).toEqual({
		notes: { create: { actorId: 'mod', type: 'ACCOUNT', body: 'internal' } }
	});
	expect(i.message.edit).not.toHaveBeenCalled();
	db.ticketNote.findMany.mockResolvedValue([{ createdAt: new Date(), actorId: 'mod', body: 'internal' }]);
	const read = interaction('staffNotes');
	await run(read);
	expect(db.ticketNote.findMany.mock.calls[0][0].where).toMatchObject({
		ticketId: 4,
		type: 'ACCOUNT',
		ticket: { guildId: 'g', type: 'ACCOUNT' }
	});
	expect(read.editReply.mock.calls[0][0].files[0].attachment.toString()).toContain('internal');
	expect(channel.send).not.toHaveBeenCalled();
});
it('rejects modal submissions after a change of state', async () => {
	db.ticket.findFirst.mockResolvedValue({ ...t, updatedAt: new Date(2) });
	await run(interaction('newNote', true));
	expect(db.ticket.update).not.toHaveBeenCalled();
});
it('preserves waiting timers and records the recipient on transfer', async () => {
	await run(interaction('transferTicket', true));
	const { where, data } = db.ticket.update.mock.calls[0][0];
	expect(where).toMatchObject({ assignedToId: 'mod', updatedAt: t.updatedAt, channelId: 'ch' });
	expect(data).toMatchObject({
		status: 'WAITING_USER',
		assignedToId: 'target',
		history: { create: { action: 'TRANSFERRED', targetId: 'target' } }
	});
	expect(data.followUpSince).toBeUndefined();
});
it('rejects transfers to users outside the staff role', async () => {
	guild.members.fetch.mockResolvedValue({ permissions: { has: () => false }, roles: { cache: new Map() } });
	await run(interaction('transferTicket', true));
	expect(db.ticket.update).not.toHaveBeenCalled();
});
it('sends only an approved template in the language of the ticket', async () => {
	await run(interaction('quickReply', true, 'anything'));
	expect(channel.send).not.toHaveBeenCalled();
	await run(interaction('quickReply', true, 'replyImage'));
	expect(channel.send).toHaveBeenCalledWith(
		expect.objectContaining({
			content: '<@u> ' + messages('en').replyImage,
			allowedMentions: { parse: [], users: ['u'] }
		})
	);
	expect(db.ticket.updateMany.mock.calls[0][0].data.firstReplyAt).toEqual(new Date(5));
});
it('rejects public destinations, linked tickets, and modified channel permissions', async () => {
	await run(interaction('moveTicket', true, 'BUG'));
	for (const patch of [{ githubIssue: {} }, { githubPendingAt: new Date() }, { suggestionCard: {} }]) {
		db.ticket.findFirst.mockResolvedValueOnce({ ...t, ...patch });
		await run(interaction('moveTicket', true));
	}
	channel.permissionOverwrites.cache.clear();
	await run(interaction('moveTicket', true));
	expect(db.ticket.update).not.toHaveBeenCalled();
	expect(channel.edit).not.toHaveBeenCalled();
});
it('rebuilds private permissions and clears assignment on a category change', async () => {
	channel.edit.mockResolvedValue({ ...channel, permissionOverwrites: { cache: rules('reports') } });
	db.ticket.update.mockResolvedValue({ ...t, type: 'REPORT', status: 'OPEN', assignedToId: null });
	await run(interaction('moveTicket', true));
	expect(channel.edit.mock.calls[0][0]).toMatchObject({ name: 'signalement-0004', lockPermissions: false });
	expect(db.ticket.update.mock.calls[0][0].data).toMatchObject({
		type: 'REPORT',
		status: 'OPEN',
		assignedToId: null,
		followUpSince: null,
		history: { create: { action: 'RECLASSIFIED' } }
	});
});
it('restores previous permissions if the database commit fails', async () => {
	db.ticket.findUniqueOrThrow.mockResolvedValue({ ...t, updatedAt: new Date(2) });
	const moved = { ...channel, name: 'signalement-0004', permissionOverwrites: { cache: rules('reports') } };
	channel.edit.mockResolvedValue(moved);
	guild.channels.fetch.mockResolvedValueOnce(channel).mockResolvedValueOnce(moved);
	db.$transaction.mockImplementation(async fn => {
		await fn(db);
		throw new Error('rollback');
	});
	await run(interaction('moveTicket', true));
	expect(channel.edit.mock.calls[1][0]).toMatchObject({
		name: 'compte-0004',
		permissionOverwrites: permissions(guild as unknown as Guild, 'u', 'staff', false)
	});
});

it('does not send a quick reply if the ticket changed while fetching Discord', async () => {
	db.ticket.findFirst.mockResolvedValueOnce(t).mockResolvedValueOnce(null);
	await run(interaction('quickReply', true, 'replyReview'));
	expect(db.ticket.findFirst.mock.calls[1][0].where).toMatchObject({
		controlsId: 'm',
		updatedAt: t.updatedAt,
		assignedToId: 'mod'
	});
	expect(channel.send).not.toHaveBeenCalled();
});
it('reports a competing staff action without editing the summary', async () => {
	db.ticket.update.mockRejectedValueOnce({ code: 'P2025' });
	const i = interaction('newNote', true, 'private');
	await run(i);
	expect(i.editReply).toHaveBeenCalledWith(messages('fr').changed);
	expect(i.message.edit).not.toHaveBeenCalled();
});
it('does not overwrite later manual permissions after a failed move', async () => {
	const moved = { ...channel, name: 'signalement-0004', permissionOverwrites: { cache: rules('reports') } };
	channel.edit.mockResolvedValue(moved);
	guild.channels.fetch
		.mockResolvedValueOnce(channel)
		.mockResolvedValueOnce({ ...moved, permissionOverwrites: { cache: rules('custom') } });
	db.$transaction.mockImplementation(async fn => {
		await fn(db);
		throw new Error('rollback');
	});
	await run(interaction('moveTicket', true));
	expect(channel.edit).toHaveBeenCalledOnce();
});
