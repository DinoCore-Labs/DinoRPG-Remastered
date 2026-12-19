import { ClanHistoryType } from '@dinorpg/core/models/enums/ClanHistoryType.js';
import { ClanMemberRight } from '@dinorpg/core/models/enums/ClanMemberRight.js';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { prisma } from '../../src/prisma.js';
import buildServer from '../../src/server.js';
import { createAuthCookie } from '../helpers/auth.js';
import { cleanDatabase } from '../helpers/database.js';
import { createTestUser } from '../helpers/factories/user.factory.js';

let server: FastifyInstance;
type User = Awaited<ReturnType<typeof createTestUser>>;

beforeAll(async () => {
	server = await buildServer({ startBackgroundJobs: false });
	await server.ready();
});

beforeEach(async () => {
	await cleanDatabase();
});

afterAll(async () => {
	await server.close();
});

async function setupClan(name: string) {
	const leader = await createTestUser();
	const player = await createTestUser();
	const clan = await prisma.clan.create({ data: { name, leaderId: leader.id, langs: [], treasureValue: 0 } });
	const chief = await prisma.clanMember.create({ data: { userId: leader.id, clanId: clan.id } });
	const member = await prisma.clanMember.create({ data: { userId: player.id, clanId: clan.id, rights: [] } });
	await prisma.user.updateMany({
		where: { id: { in: [leader.id, player.id] } },
		data: { clanId: clan.id }
	});
	return { clan, leader, player, chief, member };
}

function exclude(actor: User, clanId: number, memberId: number) {
	return server.inject({
		method: 'DELETE',
		url: `/api/clan/${clanId}/member/${memberId}`,
		headers: { cookie: createAuthCookie(server, actor) }
	});
}

async function snapshot() {
	return {
		members: await prisma.clanMember.findMany({ orderBy: { id: 'asc' } }),
		users: await prisma.user.findMany({ select: { id: true, clanId: true }, orderBy: { id: 'asc' } }),
		history: await prisma.clanHistory.count()
	};
}

it('keeps both clans intact when the target belongs to another clan', async () => {
	const a = await setupClan('Alpha');
	const b = await setupClan('Bravo');
	const response = await server.inject({
		method: 'GET',
		url: `/api/clan/${a.clan.id}/member/${b.member.id}`,
		headers: { cookie: createAuthCookie(server, a.leader) }
	});
	expect(response.statusCode).toBe(404);
	const before = await snapshot();
	expect((await exclude(a.leader, a.clan.id, b.member.id)).statusCode).toBe(404);
	expect((await exclude(a.leader, b.clan.id, b.member.id)).statusCode).toBe(403);
	expect(await snapshot()).toEqual(before);
});

it('requires exclusion rights and protects the leader even against a delegate', async () => {
	const { clan, player, chief, member } = await setupClan('Alpha');
	const before = await snapshot();
	expect((await exclude(player, clan.id, member.id)).statusCode).toBe(403);
	expect(await snapshot()).toEqual(before);
	await prisma.clanMember.update({
		where: { id: member.id },
		data: { rights: [ClanMemberRight.MEMBER_EXCLUDE] }
	});
	const delegated = await snapshot();
	expect((await exclude(player, clan.id, chief.id)).statusCode).toBe(403);
	expect(await snapshot()).toEqual(delegated);
});

it('removes a member once and records a single exclusion', async () => {
	const { clan, leader, player, member } = await setupClan('Alpha');
	expect((await exclude(leader, clan.id, member.id)).statusCode).toBe(200);
	expect((await exclude(leader, clan.id, member.id)).statusCode).toBe(404);
	expect(await prisma.clanMember.findUnique({ where: { id: member.id } })).toBeNull();
	expect(await prisma.user.findUniqueOrThrow({ where: { id: player.id } })).toMatchObject({ clanId: null });
	expect(await prisma.clanHistory.findMany({ where: { clanId: clan.id } })).toEqual([
		expect.objectContaining({
			type: ClanHistoryType.PLAYER_EXCLUSION,
			authorId: leader.id,
			authorMessage: player.name
		})
	]);
});
