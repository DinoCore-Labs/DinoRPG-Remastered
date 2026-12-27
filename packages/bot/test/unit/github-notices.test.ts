import { type ChatInputCommandInteraction, type Client } from 'discord.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { repository } from '../../src/github/app.js';
import { confirmDeployment, deliverNotice, noticeKind, noticeText } from '../../src/github/notices.js';

const db = vi.hoisted(() => ({
	findFirst: vi.fn(),
	findUnique: vi.fn(),
	updateMany: vi.fn(),
	update: vi.fn(),
	request: vi.fn()
}));
vi.mock('../../src/database/prisma.js', () => ({ prisma: { ticketNotice: db, ticketGithubIssue: db } }));
vi.mock('../../src/github/app.js', () => ({
	repository: 'DinoCore-Labs/DinoRPG-Remastered',
	issueToken: async () => 'test',
	request: db.request
}));
const send = vi.fn();
const client = { channels: { fetch: async () => ({ type: 0, guildId: 'g', send }) } } as unknown as Client;
const ticket = {
	id: 1,
	authorId: 'user',
	channelId: 'ch',
	guildId: 'g',
	publicAtCreation: true,
	type: 'BUG',
	status: 'RESOLVED'
};
const link = { ticket, repository, revision: 1, issueNumber: 4, issueState: 'closed' };
beforeEach(() => {
	vi.resetAllMocks();
	vi.stubEnv('GUILD_ID', 'g');
	vi.stubEnv('GITHUB_SYNC_ENABLED', 'true');
	db.findFirst.mockResolvedValueOnce({
		id: 42,
		ticketId: 1,
		revision: 1,
		kind: 'DEPLOYED',
		version: '0.21.0',
		attempts: 0
	});
	db.updateMany.mockResolvedValue({ count: 1 });
	db.findUnique.mockResolvedValue(link);
});
afterEach(() => vi.unstubAllEnvs());
it('évite les annonces répétées', () => expect(noticeKind('closed', 'closed')).toBeNull());
it('identifie une fermeture', () => expect(noticeKind('open', 'closed')).toBe('CLOSED'));
it('identifie une réouverture', () => expect(noticeKind('closed', 'open')).toBe('REOPENED'));
it('ignore la première association ouverte', () => expect(noticeKind(null, 'open')).toBeNull());
it.each(['completed', 'duplicate', 'not_planned', null])('ne confond pas fermeture et déploiement %s', reason =>
	expect(noticeText('CLOSED', reason, null)).not.toContain('disponible sur')
);
it.each([
	{ status: 'CLOSED' },
	{ type: 'SECURITY' },
	{ publicAtCreation: false },
	{ guildId: 'other' },
	{ channelId: null }
])('filtre les destinataires', async change => {
	db.findUnique.mockResolvedValue({ ...link, ticket: { ...ticket, ...change } });
	await deliverNotice(client, 'g');
	expect(send).not.toHaveBeenCalled();
	expect(db.update.mock.calls[0][0].data.skippedAt).toBeInstanceOf(Date);
});
it('ignore une ancienne révision', async () => {
	db.findUnique.mockResolvedValue({ ...link, revision: 2 });
	await deliverNotice(client, 'g');
	expect(send).not.toHaveBeenCalled();
});
it('mentionne uniquement le joueur concerné', async () => {
	await deliverNotice(client, 'g');
	expect(send).toHaveBeenCalledWith(
		expect.objectContaining({
			content: expect.stringContaining('0.21.0'),
			allowedMentions: { parse: [], users: ['user'] },
			enforceNonce: true
		})
	);
});
it('abandonne en cas de réservation concurrente', async () => {
	db.updateMany.mockResolvedValue({ count: 0 });
	await deliverNotice(client, 'g');
	expect(send).not.toHaveBeenCalled();
});
it('reprogramme après erreur Discord', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
	send.mockRejectedValue(new Error('offline'));
	await deliverNotice(client, 'g');
	expect(db.update.mock.calls[0][0].data.availableAt).toBeInstanceOf(Date);
});
const deploy = (admin = true, confirmed = true, version = '1.0.0') =>
	confirmDeployment({
		guildId: 'g',
		memberPermissions: { has: () => admin },
		options: { getBoolean: () => confirmed, getString: () => version, getInteger: () => 4 }
	} as unknown as ChatInputCommandInteraction);
it('refuse un non administrateur', async () => expect(await deploy(false)).toContain('refusé'));
it('respecte l’annulation', async () => expect(await deploy(true, false)).toContain('annulée'));
it('valide la version', async () => expect(await deploy(true, true, '@everyone')).toContain('invalide'));
it.each(['not_planned', 'duplicate'])('refuse une issue %s', async state_reason => {
	db.request.mockResolvedValue({ number: 4, state: 'closed', state_reason });
	expect(await deploy()).toContain('terminée');
});
