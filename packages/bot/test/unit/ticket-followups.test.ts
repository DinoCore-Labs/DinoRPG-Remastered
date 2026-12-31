import { ChannelType, type Client, Collection, type Message } from 'discord.js';
import { beforeEach, expect, it, vi } from 'vitest';

import { due, policy, timers, type Tracked } from '../../src/tickets/deadlines.js';
import { onReply, sweep } from '../../src/tickets/followups.js';

const db = vi.hoisted(() => ({
	ticket: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
	$transaction: vi.fn()
}));
vi.mock('../../src/database/prisma.js', () => ({ prisma: db }));
vi.mock('../../src/tickets/staff.js', () => ({ controls: () => ({}) }));
vi.mock('../../src/log.js', () => ({ log: vi.fn() }));

const h = 3600000;
const config = policy({});
const waiting = {
	type: 'BUG',
	status: 'WAITING_USER',
	followUpSince: new Date(0),
	remindedAt: null,
	warnedAt: null,
	githubPendingAt: null,
	githubIssue: null
} satisfies Tracked;
const reminded = { ...waiting, remindedAt: new Date(48 * h) };
const warned = { ...reminded, warnedAt: new Date(120 * h) };
const resolved = { ...waiting, status: 'RESOLVED' } satisfies Tracked;

it('preserves the full interval between successfully sent messages', () => {
	expect(due(waiting, config, 48 * h - 1)).toBeUndefined();
	expect(due(waiting, config, 48 * h)).toBe('remind');
	expect(due(reminded, config, 120 * h)).toBe('warn');
	expect(due(warned, config, 168 * h - 1)).toBeUndefined();
	expect(due(warned, config, 168 * h)).toBe('close');
	expect(due(waiting, config, 200 * h)).toBe('remind');
	expect(due({ ...reminded, remindedAt: new Date(190 * h) }, config, 200 * h)).toBeUndefined();
	expect(due({ ...warned, warnedAt: new Date(190 * h) }, config, 200 * h)).toBeUndefined();
});
it('limits automation to configured categories and valid delays', () => {
	expect(config.types).toEqual(['BUG', 'SUGGESTION', 'TRANSLATION', 'OTHER']);
	expect(policy({ TICKET_FOLLOWUP_TYPES: '' }).types).toEqual([]);
	expect(policy({ TICKET_FOLLOWUP_TYPES: ' account, bug ' }).types).toEqual(['BUG', 'ACCOUNT']);
	expect(() => policy({ TICKET_FOLLOWUP_TYPES: 'typo' })).toThrow();
	expect(() => policy({ TICKET_WARNING_HOURS: '48' })).toThrow();
	expect(() => policy({ TICKET_ARCHIVE_HOURS: '-1' })).toThrow();
	expect(due({ ...warned, type: 'REPORT' }, config, 200 * h)).toBeUndefined();
	expect(due({ ...warned, githubPendingAt: new Date() }, config, 200 * h)).toBeUndefined();
});
it('resets timers only on status changes', () => {
	expect(timers('WAITING_USER', 'WAITING_USER')).toEqual({});
	expect(timers('OPEN', 'WAITING_USER')).toMatchObject({
		followUpSince: expect.any(Date),
		remindedAt: null,
		warnedAt: null
	});
	expect(timers('RESOLVED', 'OPEN')).toEqual({ followUpSince: null, remindedAt: null, warnedAt: null });
});
it('waits for deployment notification on the latest revision', () => {
	expect(due(resolved, config, 72 * h)).toBe('archive');
	const notice = { kind: 'DEPLOYED', revision: 2, sentAt: new Date(100 * h) };
	const link = { issueState: 'closed', revision: 2, closeReason: 'completed', notices: [notice] };
	const check = (githubIssue: Tracked['githubIssue'], hours = 172) =>
		due({ ...resolved, githubIssue }, config, hours * h);
	expect(check(link, 171)).toBeUndefined();
	expect(check(link)).toBe('archive');
	expect(check({ ...link, issueState: 'open' })).toBeUndefined();
	expect(check({ ...link, revision: 3 })).toBeUndefined();
	expect(check({ ...link, notices: [{ ...notice, sentAt: null }] })).toBeUndefined();
	expect(check({ ...link, closeReason: 'not_planned', notices: [{ ...notice, kind: 'CLOSED' }] })).toBe('archive');
});

const ticket = {
	...waiting,
	authorId: 'u',
	assignedToId: 's',
	channelId: 'ch',
	id: 42,
	controlsId: 'm',
	locale: 'fr',
	category: { staffRoleId: 'staff' },
	updatedAt: new Date(0)
};
const channel = {
	type: ChannelType.GuildText,
	guildId: 'g',
	guild: { id: 'g' },
	id: 'ch',
	client: { user: { id: 'bot' } },
	permissionsFor: () => ({ has: () => true }),
	messages: { fetch: vi.fn(), edit: vi.fn() },
	permissionOverwrites: {
		cache: new Map([['g', { id: 'g', type: 0, allow: { bitfield: 0n }, deny: { bitfield: 0n } }]]),
		set: vi.fn()
	},
	send: vi.fn()
};
const client = { user: { id: 'bot' }, channels: { fetch: async () => channel } } as unknown as Client;
const reply = { guildId: 'g', channelId: 'ch', channel, author: { id: 'u', bot: false }, createdTimestamp: 123 };
const history = new Collection([['1', reply]]);
const run = () => sweep(client, 'g', config);
beforeEach(() => {
	vi.resetAllMocks();
	db.$transaction.mockImplementation(async fn => fn(db));
	db.ticket.findMany.mockResolvedValue([ticket]);
	db.ticket.findFirst.mockResolvedValue(ticket);
	db.ticket.update.mockResolvedValue(ticket);
	db.ticket.updateMany.mockResolvedValue({ count: 1 });
	channel.messages.fetch.mockResolvedValue(new Collection());
	channel.messages.edit.mockResolvedValue({});
});
it('filters replies by guild, author, channel and start time', async () => {
	for (const extra of [{ guildId: 'other' }, { author: { bot: true } }, { webhookId: 'hook' }, { system: true }])
		await onReply({ ...reply, ...extra } as unknown as Message, 'g', config);
	expect(db.ticket.findFirst).not.toHaveBeenCalled();
	await onReply(reply as unknown as Message, 'g', config);
	expect(db.ticket.findFirst.mock.calls[0][0].where).toMatchObject({
		authorId: 'u',
		guildId: 'g',
		channelId: 'ch',
		followUpSince: { lte: new Date(123) }
	});
	expect(db.ticket.update.mock.calls[0][0].data).toMatchObject({ status: 'IN_PROGRESS', followUpSince: null });
});
it('finds replies missed while offline even beyond the first history page', async () => {
	const page = new Collection();
	for (let i = 0; i < 100; i++) page.set(String(i), { ...reply, id: String(i), author: { id: 'staff' } });
	channel.messages.fetch.mockResolvedValueOnce(page).mockResolvedValueOnce(history);
	db.ticket.findMany.mockResolvedValue([{ ...ticket, ...warned, assignedToId: null }]);
	await run();
	expect(channel.messages.fetch.mock.calls[1][0].before).toBe('99');
	expect(db.ticket.update.mock.calls[0][0].data.status).toBe('OPEN');
	expect(channel.permissionOverwrites.set).not.toHaveBeenCalled();
});
it('suspends archiving on a reply without reopening resolved issues', async () => {
	db.ticket.findMany.mockResolvedValue([{ ...ticket, ...resolved }]);
	channel.messages.fetch.mockResolvedValue(history);
	await run();
	expect(db.ticket.update.mock.calls[0][0].data).toEqual({ status: 'RESOLVED', followUpSince: null });
});
it('mentions only the author and skips stale reminders', async () => {
	db.ticket.updateMany.mockResolvedValueOnce({ count: 0 });
	await run();
	expect(channel.send).not.toHaveBeenCalled();
	await run();
	expect(channel.send.mock.calls[0][0]).toMatchObject({
		allowedMentions: { parse: [], users: ['u'] },
		nonce: expect.any(String),
		enforceNonce: true
	});
	db.ticket.findMany.mockResolvedValue([{ ...ticket, ...reminded }]);
	await run();
	expect(channel.send.mock.calls[1][0].content).toMatch(/<t:\d+:R>/);
});
it('archives read-only with a system history entry', async () => {
	db.ticket.findMany.mockResolvedValue([{ ...ticket, ...warned }]);
	await run();
	expect(db.ticket.update.mock.calls[0][0].data).toMatchObject({
		status: 'CLOSED',
		history: { create: { actorId: null, action: 'CLOSED' } }
	});
	expect(channel.permissionOverwrites.set.mock.calls[0][0][0].deny).not.toBe(0n);
	expect(channel.send).toHaveBeenCalledOnce();
});
it('restores permissions when a reply races with closure', async () => {
	db.ticket.findMany.mockResolvedValue([{ ...ticket, ...warned }]);
	channel.messages.fetch.mockResolvedValueOnce(new Collection()).mockResolvedValueOnce(history);
	await run();
	expect(channel.permissionOverwrites.set.mock.calls[1][0][0].deny).toBe(0n);
	expect(db.ticket.update.mock.calls[1][0].data).toMatchObject({ status: 'IN_PROGRESS', followUpSince: null });
	expect(channel.send).not.toHaveBeenCalled();
});

it('pins automatic archival to the checked GitHub revision and reason', async () => {
	const link = { revision: 3, issueState: 'closed', closeReason: 'completed' };
	db.ticket.findMany.mockResolvedValue([
		{
			...ticket,
			...resolved,
			githubIssue: { ...link, notices: [{ revision: 3, kind: 'DEPLOYED', sentAt: new Date(1) }] }
		}
	]);
	await run();
	expect(db.ticket.update.mock.calls[0][0].where).toMatchObject({
		githubIssue: { is: link },
		githubPendingAt: null,
		controlsId: 'm'
	});
	expect(db.ticket.update.mock.calls[0][0].data.closedAfterResolution).toBe(true);
});
it('leaves the channel writable if history cannot be checked', async () => {
	db.ticket.findMany.mockResolvedValue([{ ...ticket, ...warned }]);
	channel.messages.fetch.mockRejectedValueOnce(new Error('unavailable'));
	await run();
	expect(channel.permissionOverwrites.set).not.toHaveBeenCalled();
	expect(channel.send).not.toHaveBeenCalled();
});
