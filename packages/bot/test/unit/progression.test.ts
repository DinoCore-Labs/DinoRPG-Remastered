import { type ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { beforeEach, expect, it, vi } from 'vitest';

import { adjustedXp, progress, progressionCommands } from '../../src/commands/progression.js';

const db = vi.hoisted(() => {
	vi.stubEnv('GUILD_ID', 'g');
	for (let i = 0; i < 10; i++) vi.stubEnv('ROLE_LVL' + i, 'r' + i);
	return {
		findUnique: vi.fn(),
		count: vi.fn(),
		findMany: vi.fn(),
		update: vi.fn(),
		updateMany: vi.fn(),
		create: vi.fn()
	};
});
vi.mock('../../src/database/prisma.js', () => ({ prisma: { discordMember: db } }));
const user = {
	id: '1234567890123456789',
	username: 'Alice',
	bot: false,
	displayAvatarURL: () => 'https://example.org/avatar.png'
};
const cache = new Set<string>();
const guild = {
	id: 'g',
	members: { fetch: vi.fn() },
	roles: { cache: new Map(), fetch: vi.fn(async (id: string) => ({ id })) }
};
const member = {
	id: user.id,
	user,
	guild,
	roles: {
		cache,
		add: vi.fn(async ({ id }: { id: string }) => cache.add(id)),
		remove: vi.fn(async (id: string) => cache.delete(id))
	}
};
const editReply = vi.fn(),
	deferReply = vi.fn();
const run = (name: string, admin = true, selected: typeof user | null = user, op = 'remove', amount = 1) =>
	progressionCommands
		.find(c => c.data.name === name)!
		.execute({
			user,
			guild,
			editReply,
			deferReply,
			memberPermissions: { has: () => admin },
			options: { getUser: () => selected, getSubcommand: () => op, getInteger: () => amount }
		} as unknown as ChatInputCommandInteraction);
beforeEach(() => {
	vi.clearAllMocks();
	cache.clear();
	cache.add('staff');
	cache.add('r1');
	guild.members.fetch.mockResolvedValue(member);
	db.findUnique.mockResolvedValue({ xp: 300, level: 1, messageCount: 20 });
	db.update.mockResolvedValue({ level: 1 });
	db.updateMany.mockResolvedValue({ count: 1 });
});
it('enregistre les quatre commandes', () =>
	expect(progressionCommands.map(c => c.data.toJSON().name)).toEqual(['rank', 'leaderboard', 'xp', 'syncroles']));
it.each([
	[0, 0, 0],
	[150, 0, 50],
	[300, 1, 0],
	[550, 1, 50],
	[29999, 8, 99],
	[30000, 9, 100],
	[50000, 9, 100]
])('progression à %i XP', (xp, level, pct) => {
	expect(progress(xp).level).toBe(level);
	expect(progress(xp).bar.endsWith(' ' + pct + ' %')).toBe(true);
});
it('plafonne le retrait au solde', () => expect(adjustedXp(10, 'remove', 30)).toBe(0));
it('ajoute au solde', () => expect(adjustedXp(10, 'add', 30)).toBe(40));
it('accepte la remise à zéro', () => expect(adjustedXp(10, 'set', 0)).toBe(0));
it.each([-1, 1.5, NaN])('refuse %s', value => expect(() => adjustedXp(10, 'set', value)).toThrow());
it.each(['xp', 'syncroles'])('protège %s', async name => {
	await run(name, false);
	expect(editReply).toHaveBeenCalledWith('Accès refusé.');
	expect(guild.members.fetch).not.toHaveBeenCalled();
});
it('exclut les bots', async () => {
	await run('xp', true, { ...user, bot: true });
	expect(db.update).not.toHaveBeenCalled();
});
it('rétrograde sans toucher au staff', async () => {
	await run('xp');
	expect(cache).toEqual(new Set(['staff', 'r0']));
	expect(db.update.mock.calls[0][0].data.xp).toBe(299);
	expect(db.updateMany.mock.calls[0][0].data.level).toBe(0);
});
it('signale un rôle refusé sans doubler les XP', async () => {
	member.roles.add.mockRejectedValueOnce(new Error('denied'));
	await run('xp');
	expect(db.update).toHaveBeenCalledOnce();
	expect(editReply.mock.calls[0][0].content).toContain('/syncroles');
	expect(cache.has('r1')).toBe(true);
});
it('répare les rôles sans changer les XP', async () => {
	cache.add('r4');
	await run('syncroles');
	expect(cache).toEqual(new Set(['staff', 'r1']));
	expect(db.update).not.toHaveBeenCalled();
});
it('ignore les bots pendant la synchronisation globale', async () => {
	guild.members.fetch.mockResolvedValueOnce(
		new Map<string, unknown>([
			['a', member],
			['b', { user: { bot: true } }]
		])
	);
	await run('syncroles', true, null);
	expect(db.findUnique).toHaveBeenCalledOnce();
});
it('affiche le rang en privé', async () => {
	db.count.mockResolvedValue(3);
	await run('rank');
	expect(deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });
	expect(editReply.mock.calls[0][0].embeds[0].toJSON().description).toContain('#4');
});
it('pagine sans ping', async () => {
	db.findMany.mockResolvedValue([{ id: user.id, xp: 300 }]);
	await run('leaderboard', true, user, '', 2);
	expect(db.findMany.mock.calls[0][0]).toMatchObject({ skip: 10, take: 10, orderBy: [{ xp: 'desc' }, { id: 'asc' }] });
	expect(editReply.mock.calls[0][0].allowedMentions.parse).toEqual([]);
});
