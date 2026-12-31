import type { ModalSubmitInteraction } from 'discord.js';
import { beforeEach, expect, it, vi } from 'vitest';

import { labelsFor, prepareLabels } from '../../src/github/labels.js';
import { linkIssue, linkPrefix } from '../../src/tickets/link.js';

const db = vi.hoisted(() => ({
	approved: vi.fn(),
	request: vi.fn(),
	findFirst: vi.fn(),
	update: vi.fn(),
	updateMany: vi.fn()
}));
vi.mock('../../src/database/prisma.js', () => ({ prisma: { ticket: db, suggestionCard: { findFirst: db.approved } } }));
vi.mock('../../src/github/app.js', async original => ({
	...(await original<typeof import('../../src/github/app.js')>()),
	request: db.request,
	issueToken: async () => 'stub'
}));
const ticket = {
	id: 1,
	updatedAt: new Date(100),
	type: 'BUG',
	status: 'OPEN',
	publicAtCreation: true,
	category: { staffRoleId: 'staff' },
	githubPendingAt: null
};
const run = (raw = '17', admin = false, roles = ['staff']) => {
	const auth = { member: { roles }, memberPermissions: { has: () => admin } };
	return linkIssue({
		...auth,
		user: { id: 's' },
		message: { id: 'm' },
		customId: linkPrefix + '1:100',
		guildId: 'g',
		channelId: 'c',
		isButton: () => false,
		isModalSubmit: () => true,
		deferReply: vi.fn(),
		deferred: true,
		fields: { getTextInputValue: () => raw },
		channel: { isSendable: () => true, send: vi.fn() },
		editReply: async () => ({
			awaitMessageComponent: async () => ({ ...auth, customId: 'link:yes', deferUpdate: vi.fn() })
		})
	} as unknown as ModalSubmitInteraction);
};
beforeEach(() => {
	vi.resetAllMocks();
	db.findFirst.mockResolvedValue(ticket);
	db.request.mockResolvedValue({
		number: 17,
		title: 'test',
		state: 'open',
		html_url: 'https://github.com/DinoCore-Labs/DinoRPG-Remastered/issues/17'
	});
	db.update.mockResolvedValue(ticket);
	db.updateMany.mockResolvedValue({ count: 1 });
});
it('réutilise les labels existants', async () => {
	db.request.mockResolvedValueOnce([{ name: 'Feature' }, { name: 'Discord' }, { name: 'priority-high' }]);
	expect(await prepareLabels('token', labelsFor('SUGGESTION', 'HIGH'))).toEqual([
		'Feature',
		'Discord',
		'priority-high'
	]);
	expect(db.request).toHaveBeenCalledOnce();
});
it('crée seulement le label absent', async () => {
	db.request.mockResolvedValueOnce([{ name: 'bug' }, { name: 'discord' }]);
	await prepareLabels('token', labelsFor('BUG', 'URGENT'));
	expect(db.request).toHaveBeenCalledTimes(2);
	expect(db.request.mock.calls[1][2].name).toBe('priority: urgent');
});
it('reconnaît i18n', async () => {
	db.request.mockResolvedValueOnce([{ name: 'i18n' }]);
	expect(await prepareLabels('token', ['translation'])).toEqual(['i18n']);
});
it('associe sans écrire sur GitHub', async () => {
	await run('#17');
	expect(db.request).toHaveBeenCalledOnce();
	expect(db.request.mock.calls[0]).toHaveLength(2);
	expect(db.update.mock.calls[0][0].data).toMatchObject({
		githubIssue: { create: { issueNumber: 17 } },
		history: { create: { action: 'GITHUB_LINKED' } }
	});
});
it('refuse les PR', async () => {
	db.request.mockResolvedValue({
		number: 17,
		html_url: 'https://github.com/DinoCore-Labs/DinoRPG-Remastered/issues/17',
		pull_request: {}
	});
	await run();
	expect(db.update).not.toHaveBeenCalled();
});
it.each([
	{ publicAtCreation: false },
	{ type: 'SECURITY' },
	{ githubIssue: { issueNumber: 6 } },
	{ githubPendingAt: new Date() }
])('bloque une association interdite', async change => {
	db.findFirst.mockResolvedValue({ ...ticket, ...change });
	await run();
	expect(db.request).not.toHaveBeenCalled();
});
it('bloque un joueur', async () => {
	await run('17', false, []);
	expect(db.request).not.toHaveBeenCalled();
});
it('réserve le déblocage aux administrateurs', async () => {
	db.findFirst.mockResolvedValue({ ...ticket, githubPendingAt: new Date(0) });
	await run('RESET');
	expect(db.updateMany).not.toHaveBeenCalled();
	await run('RESET', true);
	expect(db.updateMany).toHaveBeenCalledOnce();
	expect(db.request).not.toHaveBeenCalled();
});

it('requires acceptance before linking a suggestion to an existing issue', async () => {
	db.findFirst.mockResolvedValue({ ...ticket, type: 'SUGGESTION' });
	db.approved.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 1 });
	await run();
	expect(db.request).not.toHaveBeenCalled();
	expect(db.update).not.toHaveBeenCalled();
	await run();
	expect(db.update.mock.calls[0][0].where.suggestionCard).toEqual({ is: { phase: 'ACCEPTED', hidden: false } });
});

it('checks the originating panel and rejects a form opened before a transfer', async () => {
	db.findFirst.mockResolvedValue({ ...ticket, updatedAt: new Date(101) });
	await run();
	expect(db.findFirst.mock.calls[0][0].where.controlsId).toBe('m');
	expect(db.request).not.toHaveBeenCalled();
	expect(db.update).not.toHaveBeenCalled();
});
