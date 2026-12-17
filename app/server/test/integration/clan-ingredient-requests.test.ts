import { ClanHistoryType } from '@dinorpg/core/models/enums/ClanHistoryType.js';
import { ClanMemberRight } from '@dinorpg/core/models/enums/ClanMemberRight.js';
import { Ingredient, ingredientList } from '@dinorpg/core/models/ingredients/ingredientList.js';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '../../src/prisma.js';
import buildServer from '../../src/server.js';
import { createAuthCookie } from '../helpers/auth.js';
import { cleanDatabase } from '../helpers/database.js';
import { createTestUser } from '../helpers/factories/user.factory.js';

let server: FastifyInstance;

type TestUser = Awaited<ReturnType<typeof createTestUser>>;

const fish = Ingredient.MEROU_LUJIDANE;
const fur = Ingredient.TOUFFE_DE_FOURRURE;

beforeAll(async () => {
	server = await buildServer({
		startBackgroundJobs: false
	});

	await server.ready();
});

beforeEach(async () => {
	await cleanDatabase();
});

afterAll(async () => {
	await server.close();
});

async function setupClan() {
	const leader = await createTestUser();
	const manager = await createTestUser();
	const member = await createTestUser();
	const outsider = await createTestUser();

	const clan = await prisma.clan.create({
		data: {
			name: 'IngredientHelpers',
			leaderId: leader.id,
			langs: [],
			treasureValue: 10 * ingredientList[fish].price + 10 * ingredientList[fur].price
		}
	});

	await prisma.clanMember.createMany({
		data: [
			{
				userId: leader.id,
				clanId: clan.id
			},
			{
				userId: manager.id,
				clanId: clan.id,
				rights: [ClanMemberRight.TREASURE_MANAGE_REQUESTS]
			},
			{
				userId: member.id,
				clanId: clan.id
			}
		]
	});

	await prisma.user.updateMany({
		where: {
			id: {
				in: [leader.id, manager.id, member.id]
			}
		},
		data: {
			clanId: clan.id
		}
	});

	await prisma.clanIngredient.createMany({
		data: [
			{
				clanId: clan.id,
				ingredientId: fish,
				quantity: 10
			},
			{
				clanId: clan.id,
				ingredientId: fur,
				quantity: 10
			}
		]
	});

	return {
		clan,
		leader,
		manager,
		member,
		outsider
	};
}

function createRequest(user: TestUser, clanId: number, ingredients = [{ itemId: fish, quantity: 5 }]) {
	return server.inject({
		method: 'POST',
		url: `/api/clan/${clanId}/treasure/requests`,
		headers: {
			cookie: createAuthCookie(server, user)
		},
		payload: {
			ingredients,
			reason: 'Quest ingredients'
		}
	});
}

function resolveRequest(user: TestUser, clanId: number, requestId: number, decision = 'ACCEPTED') {
	return server.inject({
		method: 'PATCH',
		url: `/api/clan/${clanId}/treasure/requests/${requestId}`,
		headers: {
			cookie: createAuthCookie(server, user)
		},
		payload: {
			decision
		}
	});
}

async function getTreasureStock(clanId: number, ingredientId: number) {
	const row = await prisma.clanIngredient.findUnique({
		where: {
			ingredientId_clanId: {
				ingredientId,
				clanId
			}
		}
	});

	return row?.quantity ?? 0;
}

async function getInventoryStock(userId: string, ingredientId: number) {
	const row = await prisma.userIngredients.findUnique({
		where: {
			ingredientId_userId: {
				ingredientId,
				userId
			}
		}
	});

	return row?.quantity ?? 0;
}

describe('Clan ingredient requests', () => {
	it('creates a request without withdrawing ingredients', async () => {
		const { clan, member } = await setupClan();

		const response = await createRequest(member, clan.id);

		expect(response.statusCode).toBe(201);

		expect(await getTreasureStock(clan.id, fish)).toBe(10);

		expect(await getInventoryStock(member.id, fish)).toBe(0);
	});

	it.each(['leader', 'manager'] as const)('allows the %s to distribute several ingredients', async role => {
		const fixture = await setupClan();
		const { clan, member } = fixture;

		const created = await createRequest(member, clan.id, [
			{ itemId: fish, quantity: 5 },
			{ itemId: fur, quantity: 2 }
		]);

		expect(created.statusCode).toBe(201);

		const response = await resolveRequest(fixture[role], clan.id, created.json().requestId);

		expect(response.statusCode).toBe(200);

		expect(await getInventoryStock(member.id, fish)).toBe(5);

		expect(await getInventoryStock(member.id, fur)).toBe(2);

		expect(await getTreasureStock(clan.id, fish)).toBe(5);

		expect(await getTreasureStock(clan.id, fur)).toBe(8);

		const updatedClan = await prisma.clan.findUniqueOrThrow({
			where: {
				id: clan.id
			}
		});

		expect(updatedClan.treasureValue).toBe(
			clan.treasureValue - 5 * ingredientList[fish].price - 2 * ingredientList[fur].price
		);

		expect(
			await prisma.clanHistory.count({
				where: {
					clanId: clan.id,
					type: ClanHistoryType.TREASURE_DISTRIBUTION
				}
			})
		).toBe(1);

		expect(
			await prisma.clanMember.findUnique({
				where: { userId: member.id }
			})
		).toMatchObject({
			donation: 0
		});
	});

	it('rejects requests from players outside the clan', async () => {
		const { clan, outsider } = await setupClan();

		const response = await createRequest(outsider, clan.id);

		expect(response.statusCode).toBe(403);
	});

	it('rejects approval by an unauthorized member', async () => {
		const { clan, leader, member } = await setupClan();

		const created = await createRequest(leader, clan.id);

		const response = await resolveRequest(member, clan.id, created.json().requestId);

		expect(response.statusCode).toBe(403);
	});

	it('prevents a manager from approving their own request', async () => {
		const { clan, manager } = await setupClan();

		const created = await createRequest(manager, clan.id);

		const response = await resolveRequest(manager, clan.id, created.json().requestId);

		expect(response.statusCode).toBe(403);
	});

	it('rejects duplicate ingredient IDs', async () => {
		const { clan, member } = await setupClan();

		const response = await createRequest(member, clan.id, [
			{ itemId: fish, quantity: 2 },
			{ itemId: fish, quantity: 3 }
		]);

		expect(response.statusCode).toBe(400);
	});

	it('allows only one pending request per member', async () => {
		const { clan, member } = await setupClan();

		const responses = await Promise.all([createRequest(member, clan.id), createRequest(member, clan.id)]);

		expect(responses.map(response => response.statusCode).sort()).toEqual([201, 409]);

		expect(
			await prisma.clanIngredientRequest.count({
				where: {
					member: { userId: member.id },
					status: 'PENDING'
				}
			})
		).toBe(1);
	});

	it('rolls back the entire distribution if one ingredient is missing', async () => {
		const { clan, leader, member } = await setupClan();

		const created = await createRequest(member, clan.id, [
			{ itemId: fish, quantity: 5 },
			{ itemId: fur, quantity: 15 }
		]);

		expect(created.statusCode).toBe(201);

		const response = await resolveRequest(leader, clan.id, created.json().requestId);

		expect(response.statusCode).toBe(409);

		expect(await getTreasureStock(clan.id, fish)).toBe(10);

		expect(await getInventoryStock(member.id, fish)).toBe(0);

		expect(
			await prisma.clanIngredientRequest.findUnique({
				where: {
					id: created.json().requestId
				}
			})
		).toMatchObject({
			status: 'PENDING'
		});

		expect(
			await prisma.clan.findUnique({
				where: {
					id: clan.id
				}
			})
		).toMatchObject({
			treasureValue: clan.treasureValue
		});
	});

	it('rejects distribution when the inventory became full', async () => {
		const { clan, leader, member } = await setupClan();

		const created = await createRequest(member, clan.id);

		await prisma.userIngredients.create({
			data: {
				userId: member.id,
				ingredientId: fish,
				quantity: ingredientList[fish].maxQuantity
			}
		});

		const response = await resolveRequest(leader, clan.id, created.json().requestId);

		expect(response.statusCode).toBe(409);

		expect(await getTreasureStock(clan.id, fish)).toBe(10);
	});

	it('prevents two managers from approving the same request', async () => {
		const { clan, leader, manager, member } = await setupClan();

		const created = await createRequest(member, clan.id);

		const requestId = created.json().requestId;

		const responses = await Promise.all([
			resolveRequest(leader, clan.id, requestId),
			resolveRequest(manager, clan.id, requestId)
		]);

		expect(responses.map(response => response.statusCode).sort()).toEqual([200, 409]);

		expect(await getInventoryStock(member.id, fish)).toBe(5);

		expect(await getTreasureStock(clan.id, fish)).toBe(5);
	});

	it('prevents two requests from consuming the same stock', async () => {
		const { clan, leader, manager, member } = await setupClan();

		const first = await createRequest(member, clan.id, [{ itemId: fish, quantity: 8 }]);

		const second = await createRequest(manager, clan.id, [{ itemId: fish, quantity: 8 }]);

		expect(first.statusCode).toBe(201);
		expect(second.statusCode).toBe(201);

		const responses = await Promise.all([
			resolveRequest(leader, clan.id, first.json().requestId),
			resolveRequest(leader, clan.id, second.json().requestId)
		]);

		expect(responses.map(response => response.statusCode).sort()).toEqual([200, 409]);

		expect(await getTreasureStock(clan.id, fish)).toBe(2);

		const received = (await getInventoryStock(member.id, fish)) + (await getInventoryStock(manager.id, fish));

		expect(received).toBe(8);
	});

	it.each(['REFUSED', 'CANCELLED'])('does not transfer ingredients when a request is %s', async decision => {
		const { clan, leader, member } = await setupClan();

		const created = await createRequest(member, clan.id);

		const actor = decision === 'CANCELLED' ? member : leader;

		const response = await resolveRequest(actor, clan.id, created.json().requestId, decision);

		expect(response.statusCode).toBe(200);

		expect(await getTreasureStock(clan.id, fish)).toBe(10);

		expect(await getInventoryStock(member.id, fish)).toBe(0);
	});

	it('removes pending requests when a member leaves', async () => {
		const { clan, leader, member } = await setupClan();

		const created = await createRequest(member, clan.id);

		const response = await server.inject({
			method: 'DELETE',
			url: '/api/clan/member/self',
			headers: {
				cookie: createAuthCookie(server, member)
			}
		});

		expect(response.statusCode).toBe(200);

		expect(
			await prisma.clanIngredientRequest.findUnique({
				where: {
					id: created.json().requestId
				}
			})
		).toBeNull();

		expect((await resolveRequest(leader, clan.id, created.json().requestId)).statusCode).toBe(404);
	});

	it('prevents a member editor from granting themselves the treasure right', async () => {
		const { clan, member } = await setupClan();

		const membership = await prisma.clanMember.update({
			where: {
				userId: member.id
			},
			data: {
				rights: [ClanMemberRight.MEMBER_EDIT]
			}
		});

		const response = await server.inject({
			method: 'PUT',
			url: `/api/clan/${clan.id}/member`,
			headers: {
				cookie: createAuthCookie(server, member)
			},
			payload: {
				clanMember: {
					id: membership.id,
					nickname: null,
					rights: [ClanMemberRight.MEMBER_EDIT, ClanMemberRight.TREASURE_MANAGE_REQUESTS]
				}
			}
		});

		expect(response.statusCode).toBe(403);

		expect(
			await prisma.clanMember.findUnique({
				where: {
					userId: member.id
				}
			})
		).toMatchObject({
			rights: [ClanMemberRight.MEMBER_EDIT]
		});
	});

	it('allows the clan leader to approve their own request', async () => {
		const { clan, leader } = await setupClan();

		const created = await createRequest(leader, clan.id);

		expect(created.statusCode).toBe(201);

		const response = await resolveRequest(leader, clan.id, created.json().requestId);

		expect(response.statusCode).toBe(200);

		expect(await getInventoryStock(leader.id, fish)).toBe(5);

		expect(await getTreasureStock(clan.id, fish)).toBe(5);

		expect(
			await prisma.clanIngredientRequest.findUnique({
				where: {
					id: created.json().requestId
				}
			})
		).toMatchObject({
			status: 'ACCEPTED',
			resolvedById: leader.id
		});
	});

	it('records refused ingredient requests in clan history', async () => {
		const { clan, leader, member } = await setupClan();

		const created = await createRequest(member, clan.id);

		expect(created.statusCode).toBe(201);

		const response = await resolveRequest(leader, clan.id, created.json().requestId, 'REFUSED');

		expect(response.statusCode).toBe(200);

		const history = await prisma.clanHistory.findFirstOrThrow({
			where: {
				clanId: clan.id,
				type: ClanHistoryType.TREASURE_REQUEST_REFUSED
			}
		});

		expect(history.authorId).toBe(leader.id);

		expect(JSON.parse(history.authorMessage)).toEqual({
			recipient: member.name,
			items: [
				{
					ingredientId: fish,
					quantity: 5
				}
			]
		});

		expect(await getTreasureStock(clan.id, fish)).toBe(10);
		expect(await getInventoryStock(member.id, fish)).toBe(0);
	});
});
