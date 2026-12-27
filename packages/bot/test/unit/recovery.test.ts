import type { ChatInputCommandInteraction, Client, GuildMember } from 'discord.js';
import { beforeEach, expect, it, vi } from 'vitest';

import { fixRolesCommand } from '../../src/commands/fixroles.js';
import registerGuildMemberAddEvent from '../../src/events/guildMemberAdd.js';
import type { GithubSyncJob } from '../../src/generated/prisma/client.js';
import { reconcile } from '../../src/github/sync.js';
import { restoreRole } from '../../src/leveling/roles.js';

const db = vi.hoisted(() => {
	vi.stubEnv('GUILD_ID', 'g');
	for (let i = 0; i < 10; i++) vi.stubEnv('ROLE_LVL' + i, 'r' + i);
	return { findUnique: vi.fn(), updateMany: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), token: vi.fn() };
});
vi.mock('../../src/database/prisma.js', () => ({
	prisma: { discordMember: db, githubSyncJob: db, ticketGithubIssue: db }
}));
vi.mock('../../src/github/app.js', () => ({ repository: 'test/repo', issueToken: db.token }));
const cache = new Set<string>();
const guild = {
	id: 'g',
	channels: { cache: new Map() },
	members: { fetch: vi.fn() },
	roles: { cache: new Map(), fetch: async (id: string) => ({ id }) }
};
const member = {
	guild,
	user: { bot: false },
	id: 'm',
	roles: { cache, add: async ({ id }: { id: string }) => cache.add(id), remove: async (id: string) => cache.delete(id) }
};
const sync = (admin: boolean) =>
	fixRolesCommand.execute({
		guild,
		options: { getUser: () => null },
		memberPermissions: { has: () => admin },
		deferReply: vi.fn(),
		editReply: async (s: string) => s
	} as unknown as ChatInputCommandInteraction);
beforeEach(() => {
	vi.resetAllMocks();
	cache.clear();
	cache.add('staff');
	guild.members.fetch.mockResolvedValue(new Map([['m', member]]));
	db.findUnique.mockResolvedValue({ xp: 800, level: 2 });
	db.updateMany.mockResolvedValue({ count: 1 });
});
it('refuse /fixroles sans droits administrateur', async () => {
	await sync(false);
	expect(guild.members.fetch).not.toHaveBeenCalled();
});
it('répare le rôle existant sans ajout du rôle débutant', async () => {
	cache.add('r0');
	await sync(true);
	expect(cache).toEqual(new Set(['staff', 'r2']));
	expect(db.updateMany).not.toHaveBeenCalled();
});
it('restaure le niveau lors du retour sur le serveur', async () => {
	const on = vi.fn();
	registerGuildMemberAddEvent({ on } as unknown as Client);
	const join = on.mock.calls[0][1];
	await join({ ...member, user: { bot: true } });
	await join({ ...member, guild: { id: 'other' } });
	expect(db.findUnique).not.toHaveBeenCalled();
	await join(member);
	expect(cache).toEqual(new Set(['staff', 'r2']));
});
it('attribue le premier rôle sans créer de solde', async () => {
	db.findUnique.mockResolvedValue(null);
	await restoreRole(member as unknown as GuildMember);
	expect(cache).toEqual(new Set(['staff', 'r0']));
	expect(db.updateMany).not.toHaveBeenCalled();
});
it('ne rétrograde pas lors d’une panne de lecture', async () => {
	cache.add('r2');
	db.findUnique.mockRejectedValue(new Error('offline'));
	await expect(restoreRole(member as unknown as GuildMember)).rejects.toThrow('offline');
	expect(cache).toEqual(new Set(['staff', 'r2']));
});
it.each([null, new Date()])('ignore une ancienne priorité même après reprise (%s)', async completedAt => {
	db.findMany.mockResolvedValue([{ ticketId: 1 }]);
	db.findFirst.mockResolvedValue({ id: 3, completedAt });
	await reconcile({ id: 2, issueNumber: 4, priority: 'LOW' } as GithubSyncJob, {} as Client, 'g');
	expect(db.token).not.toHaveBeenCalled();
	expect(db.findFirst.mock.calls[0][0].where).not.toHaveProperty('completedAt');
});
it('diffère la lecture GitHub si la priorité locale est en attente', async () => {
	db.findMany.mockResolvedValue([{ ticketId: 1 }]);
	db.findFirst.mockResolvedValue({ id: 3, completedAt: null });
	await expect(
		reconcile({ id: 4, issueNumber: 4, priority: null } as GithubSyncJob, {} as Client, 'g')
	).rejects.toThrow('Priority update pending');
	expect(db.token).not.toHaveBeenCalled();
});
it('restreint les liaisons synchronisées aux trois catégories publiques', async () => {
	db.findMany.mockResolvedValue([]);
	await reconcile({ id: 2, issueNumber: 4 } as GithubSyncJob, {} as Client, 'g');
	expect(db.findMany.mock.calls[0][0].where.ticket).toEqual({
		guildId: 'g',
		publicAtCreation: true,
		type: { in: ['BUG', 'SUGGESTION', 'TRANSLATION'] }
	});
	expect(db.token).not.toHaveBeenCalled();
});
