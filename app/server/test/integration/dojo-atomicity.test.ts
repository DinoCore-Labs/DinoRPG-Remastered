import { DOJO_FIGHT_COST, DOJO_OPPONENT_IN_SERIE } from '@dinorpg/core/models/dojo/constants.js';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { prisma } from '../../src/prisma.js';
import buildServer from '../../src/server.js';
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
	await server?.close();
});

async function setup(remaining = 1, dailyReset = 2) {
	const user = await createTestUser();
	const userId = user.id;
	const rival = await createTestUser();
	const fighter = await createTestDinoz({ userId, level: 15, canRename: false });
	const tournament = await prisma.tournament.create({
		data: { date: new Date(Date.now() - 3600000), teamRace: '[]' }
	});
	const dojo = await prisma.dojo.create({
		data: {
			userId,
			dailyReset,
			activeChallenge: { type: 'kill', goal: 0 },
			team: { create: { dinozId: fighter.id } }
		}
	});
	const dojoId = dojo.id;
	const opponents: number[] = [];
	for (let i = 0; i < DOJO_OPPONENT_IN_SERIE; i++) {
		const { id } = await createTestDinoz({ userId: rival.id, level: 10, canRename: false });
		opponents.push(id);
		await prisma.dojoOpponents.create({
			data: { dojoId, dinozId: id, fighted: true, achieved: i >= remaining }
		});
	}
	await prisma.userWallet.updateMany({ where: { userId, type: 'GOLD' }, data: { amount: 5000 } });
	const cookie = createAuthCookie(server, user);
	const skip = (index = 0) =>
		server.inject({
			method: 'PUT',
			url: '/api/dojo/challenge/skip',
			headers: { cookie },
			payload: { dinozId: opponents[index] }
		});
	const fight = () =>
		server.inject({
			method: 'PUT',
			url: '/api/dojo/challenge/fight',
			headers: { cookie },
			payload: { myDinozId: fighter.id, opponentId: opponents[0] }
		});
	const state = async () => ({
		gold: (await prisma.userWallet.findFirstOrThrow({ where: { userId, type: 'GOLD' } })).amount,
		tickets: (await prisma.userWallet.findFirstOrThrow({ where: { userId, type: 'TREASURE_TICKET' } })).amount,
		pot: (await prisma.tournament.findUniqueOrThrow({ where: { id: tournament.id } })).cashPrice,
		series: (await prisma.dojo.findUniqueOrThrow({ where: { id: dojoId } })).dailyReset,
		completed: await prisma.dojoOpponents.count({ where: { dojoId, achieved: true } }),
		history: await prisma.dojoChallengeHistory.count({ where: { dojoId } }),
		archives: await prisma.fightArchive.count({ where: { userId } }),
		used: await prisma.dojoTeam.count({ where: { dojoId, fighted: true } })
	});
	return { userId, skip, fight, state };
}

it('charges and rewards only one skip of the last opponent', async () => {
	const { skip, state } = await setup();
	const before = await state();
	const replies = await Promise.all([skip(), skip()]);
	expect(replies.map(r => r.statusCode).sort()).toEqual([200, 409]);
	expect(await state()).toEqual({
		...before,
		gold: before.gold - DOJO_FIGHT_COST,
		pot: DOJO_FIGHT_COST,
		tickets: before.tickets + 1,
		series: 1,
		completed: DOJO_OPPONENT_IN_SERIE,
		history: 1
	});
});

it('awards one ticket when the last two different opponents are skipped together', async () => {
	const { skip, state } = await setup(2);
	const before = await state();
	const replies = await Promise.all([skip(0), skip(1)]);
	expect(replies.map(r => r.statusCode)).toEqual([200, 200]);
	expect(await state()).toEqual({
		...before,
		gold: before.gold - 2 * DOJO_FIGHT_COST,
		pot: 2 * DOJO_FIGHT_COST,
		tickets: before.tickets + 1,
		series: 1,
		completed: DOJO_OPPONENT_IN_SERIE,
		history: 2
	});
});

it('records one fight and only rewards a victory', async () => {
	const { fight, state } = await setup();
	const before = await state();
	const replies = await Promise.all([fight(), fight()]);
	expect(replies.map(r => r.statusCode).sort()).toEqual([200, 409]);
	const won = replies.find(r => r.statusCode === 200)!.json().victory ? 1 : 0;
	expect(await state()).toEqual({
		gold: before.gold - DOJO_FIGHT_COST,
		pot: DOJO_FIGHT_COST,
		history: 1,
		archives: 1,
		used: 1,
		completed: before.completed + won,
		tickets: before.tickets + won,
		series: before.series - won
	});
});

it('rolls back the opponent and payment when the wallet is empty', async () => {
	const { skip, state, userId } = await setup();
	await prisma.userWallet.updateMany({ where: { userId, type: 'GOLD' }, data: { amount: 0 } });
	const before = await state();
	expect((await skip()).statusCode).toBe(400);
	expect(await state()).toEqual(before);
});

it('does not reward an exhausted series', async () => {
	const { skip, state } = await setup(1, 0);
	const before = await state();
	expect((await skip()).statusCode).toBe(409);
	expect(await state()).toEqual(before);
});

it('rolls back the ticket, history and payment if the ranking update fails', async () => {
	const { skip, state, userId } = await setup();
	await prisma.ranking.delete({ where: { userId } });
	const before = await state();
	const response = await skip();
	expect(response.statusCode).toBeGreaterThanOrEqual(400);
	expect(await state()).toEqual(before);
});
