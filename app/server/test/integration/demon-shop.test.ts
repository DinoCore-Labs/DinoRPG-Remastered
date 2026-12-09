import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import { RaceEnum } from '@dinorpg/core/models/enums/Race.js';
import { Item } from '@dinorpg/core/models/items/itemList.js';
import { Reward } from '@dinorpg/core/models/rewards/rewardList.js';
import {
	calculateDemonTickets,
	DEMON_SHOP_ENABLED_RACES,
	DEMON_SHOP_OFFER_COUNT,
	type DemonShopResponse
} from '@dinorpg/core/models/shop/demonShop.js';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DinozState, MoneyType } from '../../../prisma/index.js';
import { prisma } from '../../src/prisma.js';
import buildServer from '../../src/server.js';
import { createAuthCookie } from '../helpers/auth.js';
import { cleanDatabase } from '../helpers/database.js';
import { createTestDinoz } from '../helpers/factories/dinoz.factory.js';
import { createTestUser } from '../helpers/factories/user.factory.js';

let server: FastifyInstance;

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

async function grantDemonScroll(userId: string) {
	await prisma.userRewards.create({
		data: {
			userId,
			rewardId: Reward.DEMON
		}
	});
}

describe('Demon Shop integration', () => {
	it('denies access without Demon Scroll or without a Dinoz at the Cemetery', async () => {
		const user = await createTestUser({ name: 'DemonGateUser' });
		const cookie = createAuthCookie(server, user);
		await createTestDinoz({ userId: user.id, placeId: PlaceEnum.DINOVILLE, name: 'DinovilleDinoz' });

		const resNoScroll = await server.inject({
			method: 'GET',
			url: '/api/shop/demon',
			headers: { cookie }
		});
		expect(resNoScroll.statusCode).toBe(403);

		await grantDemonScroll(user.id);
		const resNotAtCemetery = await server.inject({
			method: 'GET',
			url: '/api/shop/demon',
			headers: { cookie }
		});
		expect(resNotAtCemetery.statusCode).toBe(403);
	});

	it('returns 3 Demon offers from the 4 enabled races and handles sacrifice with Magic Item cooldown guard', async () => {
		const user = await createTestUser({ name: 'DemonSacrificeUser' });
		const cookie = createAuthCookie(server, user);
		await grantDemonScroll(user.id);

		const keeper = await createTestDinoz({
			userId: user.id,
			name: 'Keeper',
			placeId: PlaceEnum.CIMETIERE,
			level: 5
		});
		const sacrificeTarget = await createTestDinoz({
			userId: user.id,
			name: 'Target',
			placeId: PlaceEnum.CIMETIERE,
			level: 10
		});

		// Equip a normal item + a Magical Item still on cooldown
		await prisma.dinozItems.createMany({
			data: [
				{ dinozId: sacrificeTarget.id, itemId: Item.POTION_IRMA, equippedAt: new Date() },
				{ dinozId: sacrificeTarget.id, itemId: Item.BANISHMENT, equippedAt: new Date() }
			]
		});

		const shopRes = await server.inject({
			method: 'GET',
			url: '/api/shop/demon',
			headers: { cookie }
		});
		expect(shopRes.statusCode).toBe(200);
		const shopBody = shopRes.json<DemonShopResponse>();
		expect(shopBody.demonOffers).toHaveLength(DEMON_SHOP_OFFER_COUNT);
		for (const offer of shopBody.demonOffers) {
			expect(DEMON_SHOP_ENABLED_RACES).toContain(offer.raceId);
			expect(offer.level).toBe(10);
			expect(offer.levelUpHistory).toHaveLength(9);
		}

		// Attempting to sacrifice with a Magical Item on cooldown must fail
		const blockedRes = await server.inject({
			method: 'POST',
			url: `/api/shop/demon/sacrifice/${sacrificeTarget.id}`,
			headers: { cookie }
		});
		expect(blockedRes.statusCode).toBe(400);
		expect(blockedRes.json().message).toBe('cannotSacrificeMagicItemCooldown');

		// Expire the Magical Item cooldown (120 hours ago)
		const expiredAt = new Date(Date.now() - 120 * 60 * 60 * 1000);
		await prisma.dinozItems.updateMany({
			where: { dinozId: sacrificeTarget.id, itemId: Item.BANISHMENT },
			data: { equippedAt: expiredAt }
		});

		// Sacrifice now succeeds and returns all equipped items to inventory
		const sacRes = await server.inject({
			method: 'POST',
			url: `/api/shop/demon/sacrifice/${sacrificeTarget.id}`,
			headers: { cookie }
		});
		expect(sacRes.statusCode).toBe(200);
		const sacBody = sacRes.json();
		expect(sacBody.ticketsGained).toBe(calculateDemonTickets(10));
		expect(sacBody.demonTickets).toBe(calculateDemonTickets(10));

		const sacrificedRow = await prisma.dinoz.findUniqueOrThrow({ where: { id: sacrificeTarget.id } });
		expect(sacrificedRow.state).toBe(DinozState.sacrificed);

		const remainingEquipped = await prisma.dinozItems.count({ where: { dinozId: sacrificeTarget.id } });
		expect(remainingEquipped).toBe(0);

		const returnedItems = await prisma.userItems.findMany({
			where: { userId: user.id, itemId: { in: [Item.POTION_IRMA, Item.BANISHMENT] } }
		});
		expect(returnedItems.find(i => i.itemId === Item.POTION_IRMA)?.quantity).toBeGreaterThanOrEqual(1);
		expect(returnedItems.find(i => i.itemId === Item.BANISHMENT)?.quantity).toBeGreaterThanOrEqual(1);

		// Last remaining active Dinoz cannot be sacrificed
		const lastRes = await server.inject({
			method: 'POST',
			url: `/api/shop/demon/sacrifice/${keeper.id}`,
			headers: { cookie }
		});
		expect(lastRes.statusCode).toBe(400);
		expect(lastRes.json().message).toBe('cannotSacrificeLastDinoz');

		// /api/users/me should expose demonTicket and exclude sacrificed Dinoz
		const meRes = await server.inject({
			method: 'GET',
			url: '/api/users/me',
			headers: { cookie }
		});
		expect(meRes.statusCode).toBe(200);
		const meBody = meRes.json();
		expect(meBody.demonTicket).toBe(calculateDemonTickets(10));
		expect(meBody.dinoz.map((d: { id: number }) => d.id)).toEqual([keeper.id]);

		// Inventory should also expose Demon Tickets & Treasure Coupons synced from the wallet
		await prisma.userWallet.upsert({
			where: { userId_type: { userId: user.id, type: MoneyType.TREASURE_TICKET } },
			create: { userId: user.id, type: MoneyType.TREASURE_TICKET, amount: 42 },
			update: { amount: 42 }
		});
		const invRes = await server.inject({
			method: 'GET',
			url: '/api/inventory/all/items',
			headers: { cookie }
		});
		expect(invRes.statusCode).toBe(200);
		const invItems = invRes.json() as Array<{ id: number; quantity: number }>;
		expect(invItems.find(i => i.id === Item.DEMON_TICKET)?.quantity).toBe(calculateDemonTickets(10));
		expect(invItems.find(i => i.id === Item.TREASURE_COUPON)?.quantity).toBe(42);
	});

	it('buys a Demon Dinoz (resetting only Demon Shop) and revives a sacrificed Dinoz', async () => {
		const user = await createTestUser({ name: 'DemonBuyerUser' });
		const cookie = createAuthCookie(server, user);
		await grantDemonScroll(user.id);

		await createTestDinoz({ userId: user.id, name: 'ActiveCemetery', placeId: PlaceEnum.CIMETIERE, level: 5 });
		const sacrificed = await createTestDinoz({
			userId: user.id,
			name: 'SacrificedOld',
			placeId: PlaceEnum.CIMETIERE,
			level: 20
		});
		await prisma.dinoz.update({
			where: { id: sacrificed.id },
			data: { state: DinozState.sacrificed }
		});

		// Create a normal Dinoz shop entry to ensure Demon purchase does NOT wipe normal shop
		await prisma.userDinozShop.create({
			data: { userId: user.id, raceId: RaceEnum.MOUEFFE, display: '00abcdefghijk000' }
		});

		// Credit 2000 Demon Tickets
		await prisma.userWallet.upsert({
			where: { userId_type: { userId: user.id, type: MoneyType.DEMON_TICKET } },
			create: { userId: user.id, type: MoneyType.DEMON_TICKET, amount: 2000 },
			update: { amount: 2000 }
		});

		const shopRes = await server.inject({
			method: 'GET',
			url: '/api/shop/demon',
			headers: { cookie }
		});
		const shopBody = shopRes.json<DemonShopResponse>();
		const targetOffer = shopBody.demonOffers[0];

		const buyRes = await server.inject({
			method: 'POST',
			url: `/api/shop/demon/buy/${targetOffer.id}`,
			headers: { cookie }
		});
		expect(buyRes.statusCode).toBe(200);
		const buyBody = buyRes.json();
		expect(buyBody.dinoz.level).toBe(10);
		expect(buyBody.dinoz.canRename).toBe(true);
		expect(buyBody.dinoz.raceId).toBe(targetOffer.raceId);
		expect(buyBody.demonTickets).toBe(2000 - targetOffer.price);

		// Demon shop is cleared, normal Dinoz shop is untouched
		expect(await prisma.userDemonShop.count({ where: { userId: user.id } })).toBe(0);
		expect(await prisma.userDinozShop.count({ where: { userId: user.id } })).toBe(1);

		// Revive the sacrificed Dinoz
		const reviveCost = calculateDemonTickets(20);
		const reviveRes = await server.inject({
			method: 'POST',
			url: `/api/shop/demon/revive/${sacrificed.id}`,
			headers: { cookie }
		});
		expect(reviveRes.statusCode).toBe(200);
		const reviveBody = reviveRes.json();
		expect(reviveBody.ticketsSpent).toBe(reviveCost);
		expect(reviveBody.demonTickets).toBe(2000 - targetOffer.price - reviveCost);

		const revivedRow = await prisma.dinoz.findUniqueOrThrow({ where: { id: sacrificed.id } });
		expect(revivedRow.state).toBeNull();
		expect(revivedRow.placeId).toBe(PlaceEnum.CIMETIERE);
	});
});
