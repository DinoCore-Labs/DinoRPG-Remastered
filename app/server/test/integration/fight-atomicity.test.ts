import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { GameLogType } from '../../../prisma/index.js';
import { claimFightActions, runDirectFight } from '../../src/Fight/Service/fightTransaction.service.js';
import { waitForPendingGameLogs } from '../../src/Gamelog/Controller/gamelog.controller.js';
import { prisma } from '../../src/prisma.js';
import buildServer from '../../src/server.js';
import { addMoney } from '../../src/User/Controller/money.controller.js';
import { createAuthCookie } from '../helpers/auth.js';
import { cleanDatabase } from '../helpers/database.js';
import { createTestDinoz } from '../helpers/factories/dinoz.factory.js';
import { createTestUser } from '../helpers/factories/user.factory.js';

let server: FastifyInstance;

beforeAll(async () => {
	server = await buildServer({ startBackgroundJobs: false });
	await server.ready();
});

beforeEach(async () => {
	await cleanDatabase();
});

afterAll(async () => {
	await waitForPendingGameLogs();
	await server?.close();
});

async function setup(group = false) {
	const user = await createTestUser();
	const userId = user.id;
	const options = { userId, canRename: false, fight: true, life: 500, maxLife: 500 };
	const leader = await createTestDinoz(options);
	if (group) {
		const follower = await createTestDinoz(options);
		await prisma.dinoz.update({ where: { id: follower.id }, data: { leaderId: leader.id } });
	}
	const cookie = createAuthCookie(server, user);
	const fight = (dinozId = leader.id) =>
		server.inject({
			method: 'PUT',
			url: `/api/fight/${dinozId}`,
			headers: { cookie },
			payload: { dinozId }
		});
	const team = () => prisma.dinoz.findMany({ where: { userId }, orderBy: { id: 'asc' } });
	const gold = async () => (await prisma.userWallet.findFirstOrThrow({ where: { userId, type: 'GOLD' } })).amount;
	return { userId, team, gold, fight };
}

it.each([false, true])('commits exactly one direct fight for one set of actions (group=%s)', async group => {
	const { userId, team, gold, fight } = await setup(group);
	const before = await gold();
	const replies = await Promise.all([fight(), fight()]);
	expect(replies.map(r => r.statusCode).sort()).toEqual([200, 409]);
	const result = replies.find(r => r.statusCode === 200)!.json();
	const members = await team();
	expect(members).toHaveLength(group ? 2 : 1);
	expect(members.every(d => !d.fight)).toBe(true);
	expect(await gold()).toBe(before + result.goldEarned);
	expect(members.reduce((total, d) => total + d.experience, 0)).toBe(result.xpEarned);
	expect(members.reduce((total, d) => total + 500 - d.life, 0)).toBe(result.totalHpLost);
	await waitForPendingGameLogs();
	expect(
		await prisma.gameLog.count({
			where: { userId, type: { in: [GameLogType.FightWon, GameLogType.FightLost] } }
		})
	).toBe(1);
});

it('rolls back a partial claim if a follower already spent its action', async () => {
	const { userId, team, fight } = await setup(true);
	const initial = await team();
	const follower = initial.find(d => d.leaderId !== null)!;
	await prisma.dinoz.update({ where: { id: follower.id }, data: { fight: false } });
	const before = await team();
	expect((await fight()).statusCode).toBe(409);
	await expect(
		runDirectFight(
			userId,
			tx => claimFightActions(tx, userId, initial),
			() => undefined
		)
	).rejects.toMatchObject({ statusCode: 409 });
	expect(await team()).toEqual(before);
});

it('rolls back actions, HP, XP, gold and deferred logs after a late failure', async () => {
	const { userId, team, gold } = await setup(true);
	const before = await team();
	const balance = await gold();
	const count = await prisma.gameLog.count({ where: { userId } });
	await expect(
		runDirectFight(
			userId,
			async tx => {
				await claimFightActions(tx, userId, before);
				await tx.dinoz.updateMany({
					where: { userId },
					data: { experience: { increment: 5 }, life: { decrement: 1 } }
				});
				await addMoney(userId, 100, tx);
				throw new Error('forced rollback');
			},
			() => undefined
		)
	).rejects.toThrow('forced rollback');
	await waitForPendingGameLogs();
	expect(await team()).toEqual(before);
	expect(await gold()).toBe(balance);
	expect(await prisma.gameLog.count({ where: { userId } })).toBe(count);
});

it('allows two independent Dinoz of one player to spend their own actions', async () => {
	const { userId, team, gold, fight } = await setup();
	const other = await createTestDinoz({ userId, canRename: false, fight: true, life: 500, maxLife: 500 });
	const before = await gold();
	const replies = await Promise.all([fight(), fight(other.id)]);
	expect(replies.map(r => r.statusCode)).toEqual([200, 200]);
	expect((await team()).every(d => !d.fight)).toBe(true);
	expect(await gold()).toBe(before + replies.reduce((total, reply) => total + reply.json().goldEarned, 0));
});
