import { type ButtonInteraction, ChannelType, type Client } from 'discord.js';
import { afterEach, expect, it, vi } from 'vitest';

import { eligible, rebuild, tick } from '../../src/bugs/board.js';
import { archiveDue, type Link, render, summarize } from '../../src/bugs/card.js';
import { bugButton, bugsCommand } from '../../src/commands/bugs.js';
import { shared } from '../../src/i18n/index.js';

const db = vi.hoisted(() => ({
	bugBoard: { findUnique: vi.fn() },
	bugMember: {
		findMany: vi.fn(async (): Promise<unknown[]> => []),
		updateMany: vi.fn(),
		upsert: vi.fn(),
		update: vi.fn(),
		delete: vi.fn()
	},
	bugCard: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), upsert: vi.fn() },
	ticketGithubIssue: { findMany: vi.fn() },
	githubSyncJob: { findMany: vi.fn(async () => []), createMany: vi.fn() },
	$transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db))
}));
vi.mock('../../src/database/prisma.js', () => ({ prisma: db }));
vi.mock('../../src/github/app.js', () => ({
	repository: 'owner/repo',
	issueToken: async () => 'token',
	request: async () => ({ private: false, full_name: 'owner/repo' })
}));
afterEach(() => {
	vi.unstubAllEnvs();
	vi.clearAllMocks();
});
const bug: Link = {
	issueNumber: 4,
	issueTitle: '[Bug] @everyone <@123> coffre',
	issueState: 'open',
	revision: 0,
	issueCreatedAt: new Date(1),
	issueUpdatedAt: new Date(5),
	ticket: { status: 'OPEN', priority: 'NORMAL' },
	closeReason: null,
	notices: []
};
const completed = { ...bug, issueState: 'closed', closeReason: 'completed', revision: 1 };
const deployed = {
	...completed,
	notices: [{ revision: 1, version: '1.2.0', availableAt: new Date(500), sentAt: null }]
};
it('limits publication to public bugs linked by staff on this server', () => {
	expect(eligible('g')).toEqual({
		repository: 'owner/repo',
		type: 'BUG',
		linkedById: { not: null },
		ticket: { type: 'BUG', publicAtCreation: true, guildId: 'g' }
	});
});
it('serializes the seven admin commands', () => {
	const command = bugsCommand.data.toJSON();
	expect(command.default_member_permissions).toBe('8');
	expect(command.options?.map(o => o.name).sort()).toEqual([
		'config',
		'hide',
		'publish',
		'rebuild',
		'setup',
		'stats',
		'sync'
	]);
});
it('uses only issue fields and disables mentions', () => {
	const row = { ...bug, description: 'secret', authorId: 'hidden' };
	const message = render(row, summarize([row]), 3, 12);
	const json = JSON.stringify(message);
	expect(json).not.toMatch(/secret|hidden|@everyone|<@123>/);
	expect(message.allowedMentions.parse).toEqual([]);
	expect(json).toContain('bugs:affected:12');
	expect(json).toContain('bugs:follow:12');
	expect(json).toContain(shared.bugOpen);
});
it('groups reports by highest priority and active work', () => {
	expect(summarize([bug, { ...bug, ticket: { status: 'IN_PROGRESS', priority: 'URGENT' } }])).toMatchObject({
		stage: 'bugWorking',
		priority: 'urgent'
	});
});
it.each([
	['completed', 'bugFixed'],
	['not_planned', 'bugDeclined'],
	['duplicate', 'bugDuplicate'],
	[null, 'bugClosed']
])('distinguishes closure reason %s', (closeReason, stage) => {
	expect(summarize([{ ...completed, closeReason }]).stage).toBe(stage);
});
it('ignores a deployment from a previous revision', () => {
	expect(summarize([deployed])).toMatchObject({ stage: 'bugLive', version: '1.2.0' });
	expect(summarize([{ ...deployed, revision: 2, issueState: 'open' }])).toMatchObject({
		stage: 'bugReopened',
		deployedAt: null
	});
	expect(summarize([{ ...deployed, revision: 3 }]).stage).toBe('bugFixed');
});
it('archives only deployed cards after the configured delay', () => {
	expect(archiveDue(null, 7)).toBe(false);
	expect(archiveDue(new Date(1), 7, 604800000)).toBe(false);
	expect(archiveDue(new Date(1), 7, 604800001)).toBe(true);
});
it('publishes once, edits, restores deleted cards, then hides them', async () => {
	const channel = {
		type: ChannelType.GuildText,
		guildId: 'g',
		send: vi.fn(async () => ({ id: 'm' })),
		messages: { edit: vi.fn(), fetch: vi.fn(), delete: vi.fn() }
	};
	const send = vi.fn();
	const client = { users: { send }, channels: { fetch: async () => channel } } as unknown as Client;
	const card = { id: 1, issueNumber: 4, messageId: null, hidden: false, _count: { members: 0 } };
	db.bugBoard.findUnique.mockResolvedValue({ guildId: 'g', channelId: 'ch', archiveDays: 7 });
	db.ticketGithubIssue.findMany.mockResolvedValue([bug, bug]);
	db.bugCard.findMany.mockResolvedValueOnce([]).mockImplementation(async () => [{ ...card }]);
	db.bugCard.upsert.mockResolvedValue({ ...card });
	db.bugCard.update.mockImplementation(async ({ data }) => Object.assign(card, data));
	await tick(client, 'g');
	await tick(client, 'g');
	expect(db.bugCard.upsert).toHaveBeenCalledTimes(1);
	expect(channel.send).toHaveBeenCalledTimes(1);
	expect(channel.messages.edit).not.toHaveBeenCalled();
	db.ticketGithubIssue.findMany.mockResolvedValue([completed]);
	db.bugMember.findMany.mockResolvedValueOnce([
		{ cardId: 1, card: { issueNumber: 4 }, userId: 'u', locale: 'en', pending: 'bugFixed', attempts: 0 }
	]);
	await tick(client, 'g');
	expect(channel.messages.edit).toHaveBeenCalledOnce();
	expect(send).toHaveBeenCalledWith(
		'u',
		expect.objectContaining({ content: expect.stringContaining('Fix awaiting deployment') })
	);
	expect(db.bugMember.updateMany).toHaveBeenCalledWith(
		expect.objectContaining({ data: expect.objectContaining({ pending: 'bugFixed' }) })
	);
	channel.messages.fetch.mockRejectedValueOnce({ code: 10008 });
	rebuild();
	await tick(client, 'g');
	expect(channel.send).toHaveBeenCalledTimes(2);
	card.hidden = true;
	await tick(client, 'g');
	expect(channel.messages.delete).toHaveBeenCalledWith('m');
	expect(card.messageId).toBeNull();
});
it('rejects stale buttons and toggles reports independently from subscriptions', async () => {
	vi.stubEnv('GUILD_ID', 'g');
	vi.stubEnv('GITHUB_SYNC_ENABLED', 'true');
	const editReply = vi.fn();
	const i = {
		customId: 'bugs:affected:1',
		locale: 'fr',
		user: { id: 'u' },
		message: { id: 'm' },
		guildId: 'g',
		channelId: 'ch',
		deferReply: vi.fn(),
		editReply
	} as unknown as ButtonInteraction;
	db.bugCard.findFirst.mockResolvedValueOnce(null).mockResolvedValue({ id: 1 });
	await bugButton(i);
	expect(db.bugMember.upsert).not.toHaveBeenCalled();
	expect(db.bugCard.findFirst).toHaveBeenCalledWith({
		where: { id: 1, guildId: 'g', messageId: 'm', hidden: false, board: { channelId: 'ch' } }
	});
	db.bugMember.upsert.mockResolvedValue({ following: true, affected: false });
	await bugButton(i);
	expect(db.bugMember.update).toHaveBeenCalledWith(
		expect.objectContaining({ data: { following: true, affected: true } })
	);
	db.bugMember.upsert.mockResolvedValue({ following: false, affected: true });
	await bugButton(i);
	expect(db.bugMember.delete).toHaveBeenCalledOnce();
});
