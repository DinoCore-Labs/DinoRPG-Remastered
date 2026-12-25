import type { Message } from 'discord.js';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { drainXp, handleXp } from '../../src/leveling/leveling.js';

const { db, Channel } = vi.hoisted(() => {
	vi.stubEnv('GUILD_ID', 'test-guild');
	for (let i = 0; i <= 9; i++) vi.stubEnv('ROLE_LVL' + i, 'role-' + i);
	return {
		db: { upsert: vi.fn(), updateMany: vi.fn() },
		Channel: class {
			send = vi.fn();
		}
	};
});

vi.mock('discord.js', () => ({ TextChannel: Channel }));
vi.mock('../../src/database/prisma.js', () => ({ prisma: { discordMember: db } }));

const id = '1234567890123456789';
const now = new Date('2026-01-02T00:00:00Z');

function fixture() {
	const roles = {
		cache: new Set(['role-0', 'staff']),
		add: vi.fn(async (role: { id: string }) => roles.cache.add(role.id)),
		remove: vi.fn(async (key: string) => roles.cache.delete(key))
	};
	const channel = new Channel();
	const guild = {
		id: 'test-guild',
		members: { fetch: vi.fn().mockResolvedValue({ roles }) },
		roles: { cache: new Map(), fetch: vi.fn(async (id: string) => ({ id })) }
	};
	const message = {
		author: { id, username: 'Alice', bot: false },
		content: 'Salut',
		createdAt: now,
		member: { joinedAt: now },
		guild,
		channel
	};
	return {
		roles,
		guild,
		channel,
		send: (overrides = {}) => handleXp({ ...message, ...overrides } as unknown as Message)
	};
}

beforeEach(() => {
	db.upsert.mockReset().mockResolvedValue({ xp: 1, level: 0 });
	db.updateMany.mockReset().mockResolvedValue({ count: 1 });
});

afterAll(() => vi.unstubAllEnvs());

describe('XP Discord', () => {
	it.each([
		['bot', { author: { bot: true } }],
		['message privé', { guild: null }],
		['autre serveur', { guild: { id: 'other' } }],
		['message court', { content: '1234' }],
		['lien', { content: 'https://example.org' }]
	] as const)('ignore %s', async (_, overrides) => {
		await fixture().send(overrides);
		expect(db.upsert).not.toHaveBeenCalled();
	});

	it.each([
		[0, 1],
		[0.5, 2],
		[0.999, 3]
	])('tirage %s attribue %i XP', async (random, gain) => {
		const f = fixture();
		vi.spyOn(Math, 'random').mockReturnValue(random);
		await f.send();
		const activity = { username: 'Alice', joinedAt: now, lastMessageAt: now, lastXpAt: now };
		expect(db.upsert).toHaveBeenCalledWith({
			where: { id },
			create: { id, ...activity, xp: gain, messageCount: 1 },
			update: { ...activity, xp: { increment: gain }, messageCount: { increment: 1 } },
			select: { xp: true, level: true }
		});
		expect(f.guild.members.fetch).not.toHaveBeenCalled();
	});

	it('préserve la date d’arrivée si Discord ne la fournit pas', async () => {
		await fixture().send({ member: null });
		expect(db.upsert.mock.calls[0][0].update.joinedAt).toBeUndefined();
	});

	it.each([300, 800, 2000, 5000, 7500, 10000, 15000, 22000, 30000].map((xp, i) => [xp, i + 1]))(
		'seuil %i vers le niveau %i',
		async (xp, level) => {
			const f = fixture();
			db.upsert.mockResolvedValueOnce({ xp: xp - 1, level: level - 1 }).mockResolvedValueOnce({ xp, level: level - 1 });
			await f.send();
			expect(db.updateMany).not.toHaveBeenCalled();
			await f.send();
			expect(db.updateMany).toHaveBeenCalledWith({ where: { id, level: level - 1 }, data: { level } });
			expect(f.roles.cache).toEqual(new Set(['staff', 'role-' + level]));
			expect(f.channel.send).toHaveBeenCalledWith(expect.stringContaining('<@' + id + '>'));
		}
	);

	it('réessaie après un refus de rôle sans retirer le rôle précédent', async () => {
		const f = fixture();
		db.upsert.mockResolvedValue({ xp: 301, level: 0 });
		f.roles.add.mockRejectedValueOnce(new Error('Discord denied'));
		await expect(f.send()).rejects.toThrow('Discord denied');
		expect(f.roles.remove).not.toHaveBeenCalled();
		expect(db.updateMany).not.toHaveBeenCalled();
		await f.send();
		expect(f.channel.send).toHaveBeenCalledTimes(1);
	});

	it('évite une annonce si le niveau a déjà changé en base', async () => {
		const f = fixture();
		db.upsert.mockResolvedValue({ xp: 300, level: 0 });
		db.updateMany.mockResolvedValueOnce({ count: 0 });
		await f.send();
		expect(db.updateMany).toHaveBeenCalledOnce();
		expect(f.channel.send).not.toHaveBeenCalled();
	});

	it('traite 50 messages en série et attend la fin avant arrêt', async () => {
		const f = fixture();
		let xp = 299,
			level = 0;
		db.upsert.mockImplementation(async () => ({ xp: ++xp, level }));
		db.updateMany.mockImplementation(async ({ data }) => {
			level = data.level;
			return { count: 1 };
		});
		const jobs = Array.from({ length: 50 }, () => f.send());
		await drainXp();
		expect(db.upsert).toHaveBeenCalledTimes(50);
		expect(f.channel.send).toHaveBeenCalledTimes(1);
		expect(db.updateMany).toHaveBeenCalledTimes(1);
		await Promise.all(jobs);
	});

	it('libère la file après une erreur Prisma', async () => {
		const f = fixture();
		db.upsert.mockRejectedValueOnce(new Error('DB offline'));
		await expect(f.send()).rejects.toThrow('DB offline');
		await f.send();
		expect(db.upsert).toHaveBeenCalledTimes(2);
	});
});
