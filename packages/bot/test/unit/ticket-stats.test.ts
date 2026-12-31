import {
	type ButtonInteraction,
	ChannelType,
	type ChatInputCommandInteraction,
	type Message,
	MessageFlags
} from 'discord.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { dashboard, statsButton, ticketsCommand } from '../../src/commands/tickets.js';
import { recordReply, statistics, visibleTypes } from '../../src/tickets/stats.js';

const db = vi.hoisted(() => ({
	ticketCategory: { findMany: vi.fn() },
	ticket: { count: vi.fn(), groupBy: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
	ticketHistory: { groupBy: vi.fn() },
	ticketFeedback: { groupBy: vi.fn() },
	$transaction: vi.fn()
}));
vi.mock('../../src/database/prisma.js', () => ({ prisma: db }));
const interaction = () => ({
	isChatInputCommand: () => true,
	options: { getSubcommand: () => 'stats' },
	guildId: 'g',
	locale: 'fr',
	memberPermissions: { has: () => false },
	member: { roles: ['g', 'staff'] },
	deferReply: vi.fn(),
	editReply: vi.fn(),
	deferUpdate: vi.fn(),
	reply: vi.fn()
});
beforeEach(() => {
	vi.resetAllMocks();
	vi.stubEnv('GUILD_ID', 'g');
	db.ticketCategory.findMany.mockResolvedValue([{ type: 'BUG' }]);
	db.$transaction.mockImplementation(async rows => Promise.all(rows));
	db.ticket.groupBy.mockResolvedValue([{ status: 'WAITING_USER', _count: 2 }]);
	db.ticket.count.mockResolvedValue(1);
	db.ticket.findMany.mockResolvedValue([]);
	db.ticketHistory.groupBy.mockResolvedValue([]);
	db.ticketFeedback.groupBy.mockResolvedValue([]);
});
afterEach(() => {
	vi.unstubAllEnvs();
});
it('registers a separate ephemeral staff command scoped to the authorized types', async () => {
	expect(ticketsCommand.data.toJSON()).toMatchObject({
		name: 'tickets',
		options: [{ name: 'stats' }, { name: 'search' }, { name: 'avis' }]
	});
	const i = interaction();
	await ticketsCommand.execute(i as unknown as ChatInputCommandInteraction);
	expect(i.deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });
	expect(db.ticketCategory.findMany.mock.calls[0][0].where).toEqual({ staffRoleId: { in: ['staff'] } });
	const scope = { guildId: 'g', type: { in: ['BUG'] } };
	for (const fn of [db.ticket.groupBy, db.ticket.count, db.ticket.findMany])
		expect(fn.mock.calls[0][0].where).toMatchObject(scope);
	expect(db.ticketHistory.groupBy.mock.calls[0][0].where.ticket).toEqual(scope);
	const embed = i.editReply.mock.calls[0][0].embeds[0].toJSON();
	expect(embed.title).toContain('30 jours');
	expect(embed.description).toContain('Non attribué · 1');
	expect(embed.fields[3].value).toContain('— (0)');
});
it('ignores everyone while allowing administrators all categories', async () => {
	expect(await visibleTypes('g', false, ['g'])).toEqual([]);
	expect(db.ticketCategory.findMany).not.toHaveBeenCalled();
	await visibleTypes('g', true, []);
	expect(db.ticketCategory.findMany.mock.calls[0][0].where).toEqual({});
});
it('clears stale results when a staff role is revoked', async () => {
	const i = { ...interaction(), customId: 'ticketstats:30:1:refresh' };
	db.ticketCategory.findMany.mockResolvedValue([]);
	await statsButton(i as unknown as ButtonInteraction);
	expect(i.deferUpdate).toHaveBeenCalledOnce();
	expect(i.editReply).toHaveBeenCalledWith(expect.objectContaining({ embeds: [], components: [] }));
	expect(db.$transaction).not.toHaveBeenCalled();
});
it('rejects invalid periods and foreign guilds', async () => {
	const i = { ...interaction(), customId: 'ticketstats:999:0:period' };
	await statsButton(i as unknown as ButtonInteraction);
	expect(i.reply).toHaveBeenCalledOnce();
	await ticketsCommand.execute({ ...i, guildId: 'other' } as unknown as ChatInputCommandInteraction);
	expect(db.ticketCategory.findMany).not.toHaveBeenCalled();
});
it.each([7, 30, 90])('uses a rolling %i day window and ignores absent measurements', async days => {
	const now = new Date('2026-12-30T12:00:00Z');
	const row = { createdAt: new Date(+now - 7200000), firstReplyAt: null, history: [] };
	db.ticket.findMany.mockResolvedValue([
		row,
		{ ...row, firstReplyAt: new Date(+now - 3600000), history: [{ createdAt: now }] },
		{ ...row, firstReplyAt: row.createdAt }
	]);
	const data = await statistics('g', ['BUG'], days, now);
	expect(data.reply).toEqual({ count: 2, minutes: 30 });
	expect(data.resolution).toEqual({ count: 1, minutes: 120 });
	const period = { gte: new Date(+now - days * 86400000), lte: now };
	expect(db.ticket.findMany.mock.calls[0][0].where.createdAt).toEqual(period);
	expect(db.ticketHistory.groupBy.mock.calls[0][0].where.createdAt).toEqual(period);
	expect(db.ticket.groupBy.mock.calls[0][0].where.createdAt).toBeUndefined();
});
it('paginates manual activity without pinging moderators', async () => {
	db.ticketHistory.groupBy.mockResolvedValue([
		...Array.from({ length: 11 }, (_, n) => ({ actorId: String(100 + n), action: 'CLAIMED', _count: 3 })),
		{ actorId: '110', action: 'STATUS_CHANGED', _count: 2 },
		{ actorId: '110', action: 'CLOSED', _count: 1 },
		{ actorId: null, action: 'CLOSED', _count: 4 }
	]);
	const data = await statistics('g', ['BUG'], 7);
	expect(data.staff).toHaveLength(11);
	const result = dashboard(data, 'en', 9);
	expect(result.allowedMentions.parse).toEqual([]);
	expect(result.embeds[0].toJSON().fields?.[0].value).toMatch(/<@110>.*3.*2.*1/);
	const ids = result.components.flatMap(r =>
		r.toJSON().components.map(b => ('custom_id' in b ? b.custom_id : undefined))
	);
	expect(new Set(ids).size).toBe(ids.length);
});
it('records only the timestamp of an eligible first staff reply', async () => {
	const message = {
		guildId: 'g',
		channelId: 'ch',
		channel: { type: ChannelType.GuildText },
		member: {
			permissions: { has: () => false },
			roles: {
				cache: new Map([
					['g', {}],
					['staff', {}]
				])
			}
		},
		author: { id: 's' },
		createdTimestamp: 123
	};
	for (const extra of [
		{ author: { bot: true } },
		{ webhookId: 'hook' },
		{ system: true },
		{ guildId: 'other' },
		{ member: null }
	])
		await recordReply({ ...message, ...extra } as unknown as Message);
	expect(db.ticket.updateMany).not.toHaveBeenCalled();
	await recordReply(message as unknown as Message);
	expect(db.ticket.updateMany.mock.calls[0][0]).toMatchObject({
		where: {
			guildId: 'g',
			channelId: 'ch',
			authorId: { not: 's' },
			category: { staffRoleId: { in: ['staff'] } },
			trackStaffReply: true,
			OR: [{ firstReplyAt: null }, { firstReplyAt: { gt: new Date(123) } }]
		},
		data: { firstReplyAt: new Date(123) }
	});
});

it('scopes ticket search to staff categories and combines player and number filters', async () => {
	const i = {
		...interaction(),
		options: {
			getSubcommand: () => 'search',
			getInteger: (k: string) => (k === 'numero' ? 42 : 1),
			getUser: () => ({ id: 'u' })
		}
	};
	db.ticket.findMany.mockResolvedValue([
		{ id: 42, type: 'BUG', status: 'OPEN', channelId: 'ch', createdAt: new Date() }
	]);
	await ticketsCommand.execute(i as unknown as ChatInputCommandInteraction);
	expect(db.ticket.findMany.mock.calls[0][0]).toMatchObject({
		where: { guildId: 'g', type: { in: ['BUG'] }, authorId: 'u', id: 42 },
		take: 11,
		skip: 0
	});
	expect(i.editReply.mock.calls[0][0].content).toContain('<#ch>');
	expect(db.$transaction).not.toHaveBeenCalled();
});

it('weights scores by review count, retaining unassigned tickets only in category and overall averages', async () => {
	const now = new Date();
	db.ticketFeedback.groupBy.mockResolvedValue([
		{ type: 'BUG', moderatorId: 'mod', _sum: { rating: 9 }, _count: 2 },
		{ type: 'BUG', moderatorId: null, _sum: { rating: 2 }, _count: 1 },
		{ type: 'OTHER', moderatorId: 'mod', _sum: { rating: 1 }, _count: 1 }
	]);
	const data = await statistics('g', ['BUG', 'OTHER'], 7, now);
	expect(db.ticketFeedback.groupBy.mock.calls[0][0].where).toEqual({
		ticket: { guildId: 'g' },
		type: { in: ['BUG', 'OTHER'] },
		createdAt: { gte: new Date(+now - 7 * 86400000), lte: now }
	});
	expect(data.feedback.overall).toEqual({ total: 12, count: 4 });
	expect(data.feedback.byType.get('BUG')).toEqual({ total: 11, count: 3 });
	expect(data.feedback.byModerator.get('mod')).toEqual({ total: 10, count: 3 });
	expect(data.staff).toHaveLength(1);
	expect(dashboard(data, 'fr', 0).embeds[0].toJSON().fields?.[4].name).toContain('3/5 (4)');
	expect(dashboard(data, 'fr', 1).embeds[0].toJSON().fields?.[0].value).toContain('3,33/5 (3)');
});
