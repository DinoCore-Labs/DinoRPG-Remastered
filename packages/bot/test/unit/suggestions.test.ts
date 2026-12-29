import { type ButtonInteraction, ChannelType, type ChatInputCommandInteraction, type Client } from 'discord.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { suggestionButton, suggestionsCommand } from '../../src/commands/suggestions.js';
import { messages } from '../../src/i18n/index.js';
import { linked, rebuild, tick } from '../../src/suggestions/board.js';
import { type Link, render, status, tally, vote } from '../../src/suggestions/card.js';

const db = vi.hoisted(() => ({
	ticket: { findMany: vi.fn(), findFirst: vi.fn() },
	canProgress: vi.fn(),
	request: vi.fn(),
	suggestionBoard: { findUnique: vi.fn(), upsert: vi.fn() },
	suggestionCard: { findFirst: vi.fn(), findMany: vi.fn(), upsert: vi.fn(), update: vi.fn() },
	suggestionMember: {
		findUnique: vi.fn(),
		findMany: vi.fn(),
		upsert: vi.fn(),
		delete: vi.fn(),
		updateMany: vi.fn(),
		groupBy: vi.fn()
	},
	ticketGithubIssue: { findFirst: vi.fn(), findMany: vi.fn() },
	githubSyncJob: { findMany: vi.fn(), createMany: vi.fn() },
	$queryRaw: vi.fn(),
	$transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db))
}));
vi.mock('../../src/database/prisma.js', () => ({ prisma: db }));
vi.mock('../../src/rules/access.js', () => ({ canProgress: db.canProgress }));
vi.mock('../../src/github/app.js', () => ({
	repository: 'owner/game',
	issueToken: async () => 'token',
	request: db.request
}));
const ui = messages('fr');
const link: Link = {
	ticketId: 4,
	issueNumber: 9,
	issueState: 'open',
	revision: 0,
	closeReason: null,
	issueTitle: '[Suggestion] Classement',
	issueUpdatedAt: null,
	notices: []
};
const card = {
	id: 1,
	issueNumber: 9,
	phase: 'VOTING' as const,
	state: 'ideasVoting',
	messageId: 'm',
	reply: null,
	hidden: false
};
const editReply = vi.fn();
const startThread = vi.fn();
const click = (action: string) =>
	suggestionButton({
		guildId: 'g',
		channelId: 'ch',
		message: { id: 'm', startThread },
		user: { id: 'u' },
		customId: 'idea:' + action + ':1',
		locale: 'fr',
		guild: { members: { fetch: async () => ({}) }, channels: { fetch: async () => null } },
		deferReply: vi.fn(),
		editReply
	} as unknown as ButtonInteraction);
beforeEach(() => {
	vi.clearAllMocks();
	vi.stubEnv('GUILD_ID', 'g');
	vi.stubEnv('GITHUB_SYNC_ENABLED', 'true');
	db.ticket.findMany.mockResolvedValue([]);
	db.ticket.findFirst.mockResolvedValue({ id: 4, status: 'OPEN', githubIssue: null });
	db.canProgress.mockResolvedValue(true);
	db.suggestionCard.findFirst.mockResolvedValue(card);
	db.ticketGithubIssue.findFirst.mockResolvedValue(link);
	db.suggestionMember.findUnique.mockResolvedValue(null);
	db.suggestionMember.groupBy.mockResolvedValue([]);
	db.suggestionMember.findMany.mockResolvedValue([]);
	db.suggestionBoard.findUnique.mockResolvedValue({ guildId: 'g', channelId: 'ch' });
	db.githubSyncJob.findMany.mockResolvedValue([]);
	db.request.mockResolvedValue({ private: false, full_name: 'owner/game' });
});
afterEach(() => vi.unstubAllEnvs());
it('reserves management for administrators', async () => {
	const command = suggestionsCommand.data.toJSON();
	expect(command.default_member_permissions).toBe('8');
	expect(command.options).toHaveLength(9);
	await suggestionsCommand.execute({
		guildId: 'g',
		memberPermissions: { has: () => false },
		options: { getSubcommand: () => 'setup' },
		deferReply: vi.fn(),
		editReply,
		locale: 'fr'
	} as unknown as ChatInputCommandInteraction);
	expect(editReply).toHaveBeenCalledWith(ui.admins);
	expect(db.suggestionBoard.upsert).not.toHaveBeenCalled();
});
it('only reads public staff-linked suggestions', () => {
	expect(linked('g')).toEqual({
		repository: 'owner/game',
		type: 'SUGGESTION',
		ticket: { guildId: 'g', type: 'SUGGESTION', publicAtCreation: true },
		linkedById: { not: null }
	});
});
it('handles approval without votes, switching and undo', () => {
	expect(tally(0, 0).approval).toBe('—');
	expect(tally(2, 1).approval).toBe('67 %');
	expect(vote(null, 'no')).toBe(false);
	expect(vote(false, 'yes')).toBe(true);
	expect(vote(true, 'yes')).toBeNull();
});
it('distinguishes confirmed releases and stale notices', () => {
	const closed = {
		...link,
		issueState: 'closed',
		closeReason: 'completed',
		revision: 1,
		notices: [{ revision: 1, version: '1.3.0' }]
	};
	expect(status([closed], 'ACCEPTED')).toEqual({ stage: 'ideasLive', version: '1.3.0' });
	expect(status([{ ...closed, revision: 3 }], 'ACCEPTED').stage).toBe('ideasReady');
	expect(status([{ ...closed, issueState: 'open' }], 'DEVELOPMENT').stage).toBe('ideasDev');
	expect(status([{ ...closed, closeReason: 'not_planned' }], 'ACCEPTED').stage).toBe('ideasDeclined');
});
it('disables closed voting and avoids pings', () => {
	const payload = render({ ...card, reply: 'Réponse' }, '@everyone <@123>', { stage: 'ideasReview' }, tally(1, 0));
	expect(payload.components.map(row => row.toJSON().components.length)).toEqual([3, 2]);
	expect(payload.components[0].toJSON().components[0]).toMatchObject({ disabled: true });
	expect(payload.allowedMentions.parse).toEqual([]);
	expect(JSON.stringify(payload)).not.toContain('@everyone');
});
it('respects the rules gate and stale messages', async () => {
	db.canProgress.mockResolvedValueOnce(false);
	await click('yes');
	expect(editReply).toHaveBeenCalledWith(ui.ideasRules);
	db.suggestionCard.findFirst.mockResolvedValueOnce(null);
	await click('yes');
	expect(editReply).toHaveBeenCalledWith(ui.stale);
	expect(db.suggestionCard.findFirst).toHaveBeenCalledWith({
		where: { guildId: 'g', id: 1, hidden: false, messageId: 'm', board: { channelId: 'ch' } }
	});
	expect(db.suggestionMember.upsert).not.toHaveBeenCalled();
});
it('rejects votes immediately after GitHub closure', async () => {
	db.ticketGithubIssue.findFirst.mockResolvedValue({ ...link, issueState: 'closed' });
	await click('yes');
	expect(editReply).toHaveBeenCalledWith(ui.ideasLocked);
	expect(db.suggestionMember.upsert).not.toHaveBeenCalled();
});
it('keeps votes independent of following', async () => {
	db.suggestionMember.findUnique.mockResolvedValue({ inFavor: false, following: true });
	await click('yes');
	expect(db.suggestionMember.upsert).toHaveBeenCalledWith(
		expect.objectContaining({ update: { locale: 'fr', following: true, inFavor: true } })
	);
	await click('follow');
	expect(db.suggestionMember.upsert).toHaveBeenLastCalledWith(
		expect.objectContaining({ update: { locale: 'fr', following: false, inFavor: false, pending: null } })
	);
	db.suggestionMember.findUnique.mockResolvedValue({ inFavor: true, following: false });
	await click('yes');
	expect(db.suggestionMember.delete).toHaveBeenCalledOnce();
});
it('creates a thread on demand', async () => {
	startThread.mockResolvedValue({ id: 'm', parentId: 'ch', type: ChannelType.PublicThread });
	await click('thread');
	expect(editReply).toHaveBeenCalledWith('<#m>');
});
it('ranks visible cards by votes', async () => {
	db.suggestionCard.findMany.mockResolvedValue([card, { id: 2, issueNumber: 8, messageId: 'next' }]);
	db.suggestionMember.groupBy.mockResolvedValue([{ cardId: 2, inFavor: true, _count: { _all: 3 } }]);
	await click('top');
	expect(editReply.mock.calls[0][0]).toContain('1. [#8]');
});
it('deduplicates, edits, notifies, repairs and hides', async () => {
	const send = vi.fn(async () => ({ id: 'm' })),
		dm = vi.fn(),
		edit = vi.fn(),
		remove = vi.fn(),
		fetch = vi.fn();
	const channel = { type: ChannelType.GuildText, guildId: 'g', send, messages: { edit, fetch, delete: remove } };
	const client = { channels: { fetch: async () => channel }, users: { send: dm } } as unknown as Client;
	const row = { ...card, messageId: null, state: null };
	db.ticketGithubIssue.findMany.mockResolvedValue([link, link]);
	db.suggestionCard.findMany.mockResolvedValueOnce([]).mockImplementation(async () => [{ ...row }]);
	db.suggestionCard.upsert.mockResolvedValue({ ...row });
	db.suggestionCard.update.mockImplementation(async ({ data }) => Object.assign(row, data));
	rebuild();
	await tick(client, 'g');
	await tick(client, 'g');
	expect(send).toHaveBeenCalledOnce();
	expect(edit).not.toHaveBeenCalled();
	db.ticketGithubIssue.findMany.mockResolvedValue([{ ...link, issueState: 'closed', closeReason: 'completed' }]);
	db.suggestionMember.findMany.mockResolvedValueOnce([
		{ pending: 'ideasReady', card, cardId: 1, userId: 'u', locale: 'en' }
	]);
	await tick(client, 'g');
	expect(edit).toHaveBeenCalledOnce();
	expect(dm).toHaveBeenCalledWith(
		'u',
		expect.objectContaining({ content: expect.stringContaining('Awaiting deployment') })
	);
	expect(db.suggestionMember.updateMany).toHaveBeenCalledWith(
		expect.objectContaining({ data: expect.objectContaining({ pending: 'ideasReady' }) })
	);
	fetch.mockRejectedValueOnce({ code: 10008 });
	rebuild();
	await tick(client, 'g');
	expect(send).toHaveBeenCalledTimes(2);
	row.hidden = true;
	await tick(client, 'g');
	expect(remove).toHaveBeenCalledWith('m');
});
it('saves an official reply without changing visibility or voting data', async () => {
	await suggestionsCommand.execute({
		guildId: 'g',
		memberPermissions: { has: () => true },
		options: {
			getSubcommand: () => 'status',
			getInteger: (key: string) => (key === 'ticket' ? 4 : null),
			getString: (key: string) => (key === 'statut' ? 'REVIEW' : 'En cours de validation')
		},
		deferReply: vi.fn(),
		editReply,
		locale: 'fr'
	} as unknown as ChatInputCommandInteraction);
	expect(db.suggestionCard.upsert).toHaveBeenCalledWith(
		expect.objectContaining({ update: { phase: 'REVIEW', reply: 'En cours de validation', hidden: undefined } })
	);
	expect(db.suggestionMember.delete).not.toHaveBeenCalled();
});
it('does not publish from a private repository', async () => {
	db.request.mockResolvedValueOnce({ full_name: 'owner/game', private: true });
	rebuild();
	const client = {
		channels: { fetch: async () => ({ type: ChannelType.GuildText, guildId: 'g' }) }
	} as unknown as Client;
	db.ticketGithubIssue.findMany.mockResolvedValue([link]);
	db.suggestionCard.findMany.mockResolvedValue([]);
	await tick(client, 'g');
	expect(db.request).toHaveBeenCalled();
	expect(db.suggestionCard.upsert).not.toHaveBeenCalled();
});
it('opens voting without GitHub and reuses the message and card when linked', async () => {
	const send = vi.fn(async (_payload: unknown) => ({ id: 'm' })),
		edit = vi.fn();
	const channel = { type: ChannelType.GuildText, guildId: 'g', send, messages: { edit, fetch: vi.fn() } };
	const client = { channels: { fetch: async () => channel } } as unknown as Client;
	const ticket = { id: 4, guildId: 'g', channelId: 'ticket-channel', title: 'Un classement' };
	const row = {
		...card,
		ticketId: 4,
		issueNumber: null as number | null,
		messageId: null as string | null,
		state: null as string | null,
		phase: 'VOTING'
	};
	db.ticket.findMany.mockResolvedValue([ticket]);
	db.ticketGithubIssue.findMany.mockResolvedValue([]);
	db.suggestionCard.findMany.mockResolvedValueOnce([]).mockImplementation(async () => [{ ...row }]);
	db.suggestionCard.upsert.mockResolvedValue({ ...row });
	db.suggestionCard.update.mockImplementation(async ({ data }) => ({ ...Object.assign(row, data) }));
	rebuild();
	vi.stubEnv('GITHUB_SYNC_ENABLED', 'false');
	await tick(client, 'g');
	expect(db.ticket.findMany.mock.calls[0][0].where).toEqual({
		guildId: 'g',
		publicAtCreation: true,
		type: 'SUGGESTION',
		status: { notIn: ['RESOLVED', 'CLOSED'] },
		channelId: { not: null },
		githubIssue: null
	});
	expect(db.request).not.toHaveBeenCalled();
	expect(row.state).toBe('ideasVoting');
	expect(JSON.stringify(send.mock.calls)).toContain('https://discord.com/channels/g/ticket-channel');
	db.suggestionCard.findFirst.mockImplementation(async () => ({ ...row }));
	await click('yes');
	expect(db.suggestionMember.upsert).toHaveBeenCalledWith(
		expect.objectContaining({ create: expect.objectContaining({ cardId: 1, inFavor: true }) })
	);
	db.suggestionMember.groupBy.mockResolvedValue([{ cardId: 1, inFavor: true, _count: { _all: 1 } }]);
	row.phase = 'ACCEPTED';
	await tick(client, 'g');
	await click('yes');
	expect(editReply).toHaveBeenCalledWith(ui.ideasLocked);
	vi.stubEnv('GITHUB_SYNC_ENABLED', 'true');
	db.ticket.findMany.mockResolvedValue([]);
	db.ticketGithubIssue.findMany.mockResolvedValue([link]);
	await tick(client, 'g');
	expect(row.issueNumber).toBe(9);
	expect(row.messageId).toBe('m');
	expect(send).toHaveBeenCalledOnce();
	expect(JSON.stringify(edit.mock.calls.at(-1))).toContain('100 %');
	expect(JSON.stringify(edit.mock.calls.at(-1))).toContain('/issues/9');
	expect(db.suggestionMember.delete).not.toHaveBeenCalled();
});
