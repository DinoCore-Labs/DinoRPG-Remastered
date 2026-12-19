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
	await prisma.clanMember.create({ data: { userId: leader.id, clanId: clan.id } });
	const member = await prisma.clanMember.create({ data: { userId: player.id, clanId: clan.id, rights: [] } });
	await prisma.user.updateMany({
		where: { id: { in: [leader.id, player.id] } },
		data: { clanId: clan.id }
	});
	const page = await prisma.clanPage.create({
		data: { clanId: clan.id, name: name + ' info', content: 'Original', public: false, home: false }
	});
	return { clan, leader, player, member, page };
}

const changes = { name: 'Updated', content: 'New content', isPublic: true };

function editPage(actor: User, clanId: number, pageId: number, method: 'PUT' | 'DELETE') {
	return server.inject({
		method,
		url: `/api/clan/${clanId}/page/${pageId}`,
		headers: { cookie: createAuthCookie(server, actor) },
		...(method === 'PUT' ? { payload: changes } : {})
	});
}

const methods = ['PUT', 'DELETE'] as const;

it.each(methods)('%s denies cross-clan changes and preserves both pages', async method => {
	const a = await setupClan('Alpha');
	const b = await setupClan('Bravo');
	expect((await editPage(a.leader, a.clan.id, b.page.id, method)).statusCode).toBe(404);
	expect((await editPage(a.leader, b.clan.id, b.page.id, method)).statusCode).toBe(403);
	for (const page of [a.page, b.page]) {
		expect(await prisma.clanPage.findUnique({ where: { id: page.id } })).toEqual(page);
	}
});

it.each(methods)('%s requires PAGE_MANAGE for a regular member', async method => {
	const { player, clan, page } = await setupClan('Alpha');
	expect((await editPage(player, clan.id, page.id, method)).statusCode).toBe(403);
	expect(await prisma.clanPage.findUnique({ where: { id: page.id } })).toEqual(page);
});

it('allows a delegate to edit and a leader to delete the same page', async () => {
	const { player, leader, member, clan, page } = await setupClan('Alpha');
	await prisma.clanMember.update({
		where: { id: member.id },
		data: { rights: [ClanMemberRight.PAGE_MANAGE] }
	});
	const response = await editPage(player, clan.id, page.id, 'PUT');
	expect(response.statusCode).toBe(200);
	const expected = { id: page.id, clanId: clan.id, name: changes.name, content: changes.content, public: true };
	expect(response.json()).toMatchObject(expected);
	expect(await prisma.clanPage.findUnique({ where: { id: page.id } })).toMatchObject(expected);

	const removed = await editPage(leader, clan.id, page.id, 'DELETE');
	expect(removed.statusCode).toBe(200);
	expect(removed.json()).toEqual({ success: true });
	expect(await prisma.clanPage.findUnique({ where: { id: page.id } })).toBeNull();
	for (const method of methods) {
		expect((await editPage(leader, clan.id, page.id, method)).statusCode).toBe(404);
	}
});
