import { GatherType } from '@dinorpg/core/models/enums/GatherType.js';
import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import { StatTracking } from '@dinorpg/core/models/enums/StatsTracking.js';
import { GRID_FINISHED_GOLD_REWARD } from '@dinorpg/core/models/gather/gatherRewards.js';
import { Ingredient, ingredientList } from '@dinorpg/core/models/ingredients/ingredientList.js';
import { Item } from '@dinorpg/core/models/items/itemList.js';
import { Skill, skillList } from '@dinorpg/core/models/skills/skillList.js';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { prisma } from '../../src/prisma.js';
import buildServer from '../../src/server.js';
import { encodeGold, encodeIngredient, OPENED_GATHER_CELL } from '../../src/utils/gather/gather.codec.js';
import { getCompiledGather } from '../../src/utils/gather/gather.compiler.js';
import { createAuthCookie } from '../helpers/auth.js';
import { cleanDatabase } from '../helpers/database.js';
import { createTestDinoz } from '../helpers/factories/dinoz.factory.js';
import { createTestUser } from '../helpers/factories/user.factory.js';

let server: FastifyInstance;
const ingredientId = ingredientList[Ingredient.SILEX_TAILLE].ingredientId;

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

async function setup(daily = false, lastCell = false) {
	const user = await createTestUser();
	const userId = user.id;
	const placeId = daily ? PlaceEnum.UNIVERSITE : PlaceEnum.DINOVILLE;
	const type = daily ? GatherType.DAILY : GatherType.SEEK;
	const gather = getCompiledGather(type);
	const addDinoz = async () => {
		const dinoz = await createTestDinoz({ userId, placeId, gather: true });
		if (!daily) {
			await prisma.dinozSkills.create({ data: { dinozId: dinoz.id, skillId: skillList[Skill.FOUILLE].id } });
		}
		return dinoz.id;
	};
	const id = await addDinoz();
	const cells = Array<number>(gather.size ** 2).fill(lastCell ? OPENED_GATHER_CELL : 0);
	cells[0] = daily ? encodeGold(2500) : encodeIngredient(ingredientId);
	const row = await prisma.userGather.create({ data: { userId, place: placeId, type, grid: cells } });
	if (daily) {
		await prisma.userItems.create({ data: { userId, itemId: Item.DAILY_TICKET, quantity: 2 } });
	}
	const cookie = createAuthCookie(server, user);
	const claim = (target = id, box = [[0, 0]]) =>
		server.inject({
			method: 'PUT',
			url: `/api/gather/${target}`,
			headers: { cookie },
			payload: { type: gather.action, box }
		});
	const grid = async () => (await prisma.userGather.findUniqueOrThrow({ where: { id: row.id } })).grid;
	const stock = async () =>
		(await prisma.userIngredients.findFirst({ where: { userId, ingredientId } }))?.quantity ?? 0;
	const gold = async () => (await prisma.userWallet.findFirstOrThrow({ where: { userId, type: 'GOLD' } })).amount;
	const tickets = async () =>
		(await prisma.userItems.findFirst({ where: { userId, itemId: Item.DAILY_TICKET } }))?.quantity ?? 0;
	return { userId, id, cells, addDinoz, claim, grid, stock, gold, tickets };
}

it('credits the last cell, completion gold and statistic once', async () => {
	const { userId, id, claim, grid, stock, gold } = await setup(false, true);
	await prisma.userIngredients.create({ data: { userId, ingredientId, quantity: 5 } });
	const before = await gold();
	const replies = await Promise.all([claim(), claim()]);
	expect(replies.map(r => r.statusCode).sort()).toEqual([200, 409]);
	expect(await stock()).toBe(6);
	expect(await gold()).toBe(before + GRID_FINISHED_GOLD_REWARD);
	expect((await grid())[0]).toBe(OPENED_GATHER_CELL);
	expect((await prisma.dinoz.findUniqueOrThrow({ where: { id } })).gather).toBe(false);
	expect(await prisma.userTracking.findFirst({ where: { userId, stat: StatTracking.SEEK } })).toMatchObject({
		quantity: 1
	});
});

it('preserves the losing Dinoz action on a shared grid', async () => {
	const { userId, id, addDinoz, claim, stock } = await setup();
	const other = await addDinoz();
	const replies = await Promise.all([claim(), claim(other)]);
	expect(replies.map(r => r.statusCode).sort()).toEqual([200, 409]);
	expect(await stock()).toBe(1);
	const loser = replies[0]?.statusCode === 409 ? id : other;
	expect(await prisma.dinoz.count({ where: { userId, id: loser, gather: true } })).toBe(1);
});

it('does not spend a ticket for invalid or already claimed cells', async () => {
	const { id, claim, grid, cells, tickets, gold } = await setup(true);
	const before = await gold();
	const invalid = await claim(id, [
		[0, 0],
		[0, 0]
	]);
	expect(invalid.statusCode).toBeGreaterThanOrEqual(400);
	expect(await tickets()).toBe(2);
	expect(await grid()).toEqual(cells);
	const replies = await Promise.all([claim(), claim()]);
	expect(replies.map(r => r.statusCode).sort()).toEqual([200, 409]);
	expect(await tickets()).toBe(1);
	expect(await gold()).toBe(before + 2500);
	expect((await prisma.dinoz.findUniqueOrThrow({ where: { id } })).gather).toBe(true);
});

it('rolls back the action, grid and ingredient when the completion credit fails', async () => {
	const { userId, id, claim, grid, stock, cells } = await setup(false, true);
	await prisma.userWallet.deleteMany({ where: { userId, type: 'GOLD' } });
	expect((await claim()).statusCode).toBeGreaterThanOrEqual(400);
	expect(await grid()).toEqual(cells);
	expect(await stock()).toBe(0);
	expect((await prisma.dinoz.findUniqueOrThrow({ where: { id } })).gather).toBe(true);
});

it('creates one grid when two views open at the same time', async () => {
	const user = await createTestUser();
	const userId = user.id;
	const placeId = PlaceEnum.DINOVILLE;
	const dinoz = await createTestDinoz({ userId, placeId, gather: true });
	await prisma.dinozSkills.create({ data: { dinozId: dinoz.id, skillId: skillList[Skill.FOUILLE].id } });
	const cookie = createAuthCookie(server, user);
	const open = () =>
		server.inject({
			method: 'GET',
			url: `/api/gather/grid/seek/${dinoz.id}`,
			headers: { cookie }
		});
	const replies = await Promise.all([open(), open()]);
	expect(replies.map(r => r.statusCode)).toEqual([200, 200]);
	expect(await prisma.userGather.count({ where: { userId, place: placeId, type: GatherType.SEEK } })).toBe(1);
});

it('keeps both changes when two Dinoz open different cells', async () => {
	const { id, addDinoz, claim, grid, stock } = await setup();
	const other = await addDinoz();
	const replies = await Promise.all([claim(id), claim(other, [[0, 1]])]);
	expect(replies.map(r => r.statusCode)).toEqual([200, 200]);
	expect((await grid()).slice(0, 2)).toEqual([OPENED_GATHER_CELL, OPENED_GATHER_CELL]);
	expect(await stock()).toBe(1);
});
