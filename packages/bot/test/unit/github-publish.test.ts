import type { ButtonInteraction } from 'discord.js';
import { beforeEach, expect, it, vi } from 'vitest';

import type { Ticket } from '../../src/generated/prisma/client.js';
import { GitHubError } from '../../src/github/app.js';
import { canPublish, issueDetails, publish } from '../../src/tickets/publish.js';

const db = vi.hoisted(() => ({
	approved: vi.fn(),
	findUnique: vi.fn(),
	updateMany: vi.fn(),
	update: vi.fn(),
	post: vi.fn(),
	token: vi.fn()
}));
vi.mock('../../src/database/prisma.js', () => ({
	prisma: { suggestionCard: { findFirst: db.approved }, ticket: db, ticketGithubIssue: db }
}));
vi.mock('../../src/github/app.js', async original => ({
	...(await original<typeof import('../../src/github/app.js')>()),
	issueToken: db.token,
	createIssue: db.post
}));
vi.mock('../../src/github/labels.js', async original => ({
	...(await original<typeof import('../../src/github/labels.js')>()),
	prepareLabels: async (_token: string, names: string[]) => names
}));
const ticket = {
	id: 9,
	guildId: 'g',
	channelId: 'c',
	authorId: 'hidden',
	type: 'BUG',
	priority: 'NORMAL',
	title: 'Test',
	description: 'Détails <@123456789012345678> @everyone',
	status: 'OPEN',
	publicAtCreation: true
} as Ticket;
const send = vi.fn();
const run = (button = 'issue:yes', roles = ['staff'], images = 0, type: Ticket['type'] = 'BUG') =>
	publish(
		{
			guildId: 'g',
			user: { id: 's' },
			message: { id: 'msg', attachments: { size: images }, channel: { isSendable: () => true, send } },
			editReply: async (payload: unknown) =>
				typeof payload === 'string'
					? payload
					: {
							...(payload as object),
							awaitMessageComponent: async () => ({ customId: button, member: { roles }, deferUpdate: vi.fn() })
						}
		} as unknown as ButtonInteraction,
		{ ...ticket, type, controlsId: 'msg' },
		'staff'
	);
beforeEach(() => {
	vi.resetAllMocks();
	db.approved.mockResolvedValue({ id: 1 });
	db.findUnique.mockResolvedValue(null);
	db.token.mockResolvedValue('stub');
	db.post.mockResolvedValue(17);
	db.updateMany.mockResolvedValue({ count: 1 });
});
it.each(['BUG', 'SUGGESTION', 'TRANSLATION'] as const)('accepte %s public', type => {
	expect(canPublish({ ...ticket, type })).toBe(true);
	expect(canPublish({ ...ticket, type, publicAtCreation: false })).toBe(false);
});
it.each(['ACCOUNT', 'SECURITY', 'OTHER', 'REPORT'] as const)('bloque %s', type =>
	expect(canPublish({ ...ticket, type })).toBe(false)
);
it.each(['RESOLVED', 'CLOSED'] as const)('bloque %s', status => expect(canPublish({ ...ticket, status })).toBe(false));
it('retire les mentions et omet les identifiants internes', () => {
	expect(JSON.stringify(issueDetails(ticket))).not.toMatch(/hidden|123456789012345678|@everyone/);
});
it('enregistre la liaison et son historique avant annonce', async () => {
	await run();
	expect(db.update.mock.calls[0][0].data).toMatchObject({
		githubIssue: { create: { issueNumber: 17 } },
		history: { create: { action: 'GITHUB_LINKED' } }
	});
	expect(send).toHaveBeenCalledOnce();
});
it('annule sans publication', async () => {
	await run('issue:no');
	expect(db.token).not.toHaveBeenCalled();
});
it('revérifie les rôles', async () => {
	await run('issue:yes', []);
	expect(db.post).not.toHaveBeenCalled();
});
it('bloque une publication concurrente', async () => {
	db.updateMany.mockResolvedValue({ count: 0 });
	await run();
	expect(db.post).not.toHaveBeenCalled();
});
it('réutilise une liaison', async () => {
	db.findUnique.mockResolvedValue({ issueNumber: 3 });
	await run();
	expect(db.token).not.toHaveBeenCalled();
});
it('conserve la réservation après timeout', async () => {
	db.post.mockRejectedValue(new Error('timeout'));
	await run();
	expect(db.updateMany).toHaveBeenCalledOnce();
	expect(send).not.toHaveBeenCalled();
});
it('libère la réservation en cas de refus explicite', async () => {
	db.post.mockRejectedValue(new GitHubError(403, '/issues'));
	await run();
	expect(db.updateMany).toHaveBeenCalledTimes(2);
});
it.each(['BUG', 'SUGGESTION', 'TRANSLATION'] as const)(
	'lie le message Discord uniquement en présence de captures pour %s',
	async type => {
		await run('issue:yes', ['staff'], 2, type);
		expect(db.post.mock.calls[0][1].body).toContain('https://discord.com/channels/g/c/msg');
		await run('issue:yes', ['staff'], 0, type);
		expect(db.post.mock.calls[1][1].body).not.toContain('discord.com/channels');
	}
);

it('requires acceptance before publishing a suggestion and checks it again at reservation', async () => {
	db.approved.mockResolvedValueOnce(null);
	await run('issue:yes', ['staff'], 0, 'SUGGESTION');
	expect(db.token).not.toHaveBeenCalled();
	await run('issue:yes', ['staff'], 0, 'SUGGESTION');
	expect(db.updateMany.mock.calls[0][0].where.suggestionCard).toEqual({ is: { phase: 'ACCEPTED', hidden: false } });
});
