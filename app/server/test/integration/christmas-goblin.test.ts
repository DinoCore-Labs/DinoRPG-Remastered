import { getGoblinDialogId, GOBLIN_CALENDAR } from '@dinorpg/core/models/dialogs/data/goblin.dialog.js';
import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import { Item } from '@dinorpg/core/models/items/itemList.js';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { MoneyType } from '../../../prisma/index.js';
import { loadDialogs } from '../../src/Dialog/Controller/dialog.registry.js';
import {
	listAvailableDialogs,
	resumeDialogPhase,
	selectDialogLink,
	startDialog
} from '../../src/Dialog/Service/dialog.service.js';
import {
	getCurrentChristmasGoblin,
	getGoblinTrackingKey,
	isGoblinDialog
} from '../../src/Events/Service/christmasGoblin.service.js';
import { prisma } from '../../src/prisma.js';
import { cleanDatabase } from '../helpers/database.js';
import { createTestDinoz } from '../helpers/factories/dinoz.factory.js';
import { createTestUser } from '../helpers/factories/user.factory.js';

beforeAll(() => {
	loadDialogs();
});

beforeEach(async () => {
	await cleanDatabase();
});

function december(day: number, year = 2026): Date {
	return new Date(Date.UTC(year, 11, day, 12));
}

async function setupGoblin(day: number) {
	const entry = GOBLIN_CALENDAR[day - 1];

	if (!entry) {
		throw new Error(`Unknown goblin day ${day}`);
	}

	const user = await createTestUser({
		withTutorial: false
	});

	const dinoz = await createTestDinoz({
		userId: user.id,
		placeId: entry[0]
	});

	return {
		user,
		dinoz,
		params: {
			userId: user.id,
			dinozId: dinoz.id,
			dialogId: getGoblinDialogId(day),
			now: december(day)
		}
	};
}

async function getQuantity(userId: string, itemId: Item): Promise<number> {
	const item = await prisma.userItems.findUnique({
		where: {
			itemId_userId: {
				userId,
				itemId
			}
		},
		select: {
			quantity: true
		}
	});

	return item?.quantity ?? 0;
}

async function getTreasureTickets(userId: string): Promise<number> {
	const wallet = await prisma.userWallet.findUnique({
		where: {
			userId_type: {
				userId,
				type: MoneyType.TREASURE_TICKET
			}
		},
		select: {
			amount: true
		}
	});

	return wallet?.amount ?? 0;
}

describe('Christmas goblins - calendar', () => {
	it('contains exactly 25 days', () => {
		expect(GOBLIN_CALENDAR).toHaveLength(25);
	});

	it('contains the original reward distribution', () => {
		const rewards = GOBLIN_CALENDAR.map(entry => entry[3]);

		expect(rewards.filter(value => value === 'xmtix')).toHaveLength(13);
		expect(rewards.filter(value => value === 'paques')).toHaveLength(3);
		expect(rewards.filter(value => value === 'remed2')).toHaveLength(4);
		expect(rewards.filter(value => value === 'tix')).toHaveLength(4);
		expect(rewards.filter(value => value === 'tictac')).toHaveLength(1);
	});

	it.each(Array.from({ length: 25 }, (_, index) => index + 1))('resolves the goblin for December %i', day => {
		const goblin = getCurrentChristmasGoblin(december(day));

		expect(goblin).toMatchObject({
			day,
			edition: 2026,
			dialogId: getGoblinDialogId(day),
			eventId: getGoblinTrackingKey(day),
			place: GOBLIN_CALENDAR[day - 1]![0],
			reward: GOBLIN_CALENDAR[day - 1]![3]
		});
	});

	it('is inactive outside the Christmas calendar', () => {
		expect(getCurrentChristmasGoblin(new Date('2026-11-30T12:00:00Z'))).toBeNull();

		expect(getCurrentChristmasGoblin(new Date('2026-12-26T12:00:00Z'))).toBeNull();

		expect(getCurrentChristmasGoblin(new Date('2027-01-01T12:00:00Z'))).toBeNull();
	});
});

describe('Christmas goblins - dialogs', () => {
	it('only displays the current goblin', async () => {
		const { params } = await setupGoblin(3);

		const dialogs = await listAvailableDialogs(params);

		const goblins = dialogs.filter(dialog => isGoblinDialog(dialog.id));

		expect(goblins).toHaveLength(1);

		expect(goblins[0]).toMatchObject({
			id: 'goblin_3',
			name: 'npc.goblin.names.neigeoz',
			pnj: {
				gfx: 'lutin',
				frame: 'neigeoz',
				background: '5'
			}
		});
	});

	it('does not give a reward when opening the dialog', async () => {
		const { user, params } = await setupGoblin(1);

		const before = await getQuantity(user.id, Item.CHRISTMAS_TICKET);

		const phase = await startDialog(params);

		expect(phase.phaseId).toBe('begin');

		expect(phase.links).toContainEqual(
			expect.objectContaining({
				id: 'gift'
			})
		);

		expect(await getQuantity(user.id, Item.CHRISTMAS_TICKET)).toBe(before);

		await expect(startDialog(params)).resolves.toMatchObject({
			phaseId: 'begin'
		});
	});

	it('rejects a goblin from another day at the same place', async () => {
		const { params } = await setupGoblin(3);

		await expect(
			startDialog({
				...params,
				dialogId: 'goblin_23'
			})
		).rejects.toMatchObject({
			code: 'dialogNotAvailable'
		});
	});

	it('rejects a goblin outside the Christmas event', async () => {
		const { params } = await setupGoblin(1);

		await expect(
			startDialog({
				...params,
				now: new Date('2026-07-01T12:00:00Z')
			})
		).rejects.toMatchObject({
			code: 'dialogNotAvailable'
		});
	});

	it('rejects a Dinoz in the wrong place', async () => {
		const { dinoz, params } = await setupGoblin(1);

		await prisma.dinoz.update({
			where: {
				id: dinoz.id
			},
			data: {
				placeId: PlaceEnum.DINOVILLE
			}
		});

		await expect(startDialog(params)).rejects.toMatchObject({
			code: 'dialogNotAvailable'
		});
	});

	it('allows the final phase after receiving the reward', async () => {
		const { params } = await setupGoblin(1);

		await startDialog(params);

		const gift = await selectDialogLink({
			...params,
			phaseId: 'begin',
			linkId: 'gift'
		});

		expect(gift.phaseId).toBe('gift');

		const end = await selectDialogLink({
			...params,
			phaseId: 'gift',
			linkId: 'cool'
		});

		expect(end.phaseId).toBe('cool');
		expect(end.fast).toBe(true);
		expect(end.links).toHaveLength(0);
	});

	it('rejects the final phase before claiming the gift', async () => {
		const { params } = await setupGoblin(1);

		await expect(
			selectDialogLink({
				...params,
				phaseId: 'gift',
				linkId: 'cool'
			})
		).rejects.toMatchObject({
			code: 'dialogNotAvailable'
		});
	});

	it('rejects arbitrary dialog resumption', async () => {
		const { params } = await setupGoblin(1);

		await expect(
			resumeDialogPhase({
				userId: params.userId,
				dinozId: params.dinozId,
				dialogId: params.dialogId,
				phaseId: 'gift'
			})
		).rejects.toMatchObject({
			code: 'dialogNotAvailable'
		});
	});

	it('hides the goblin after claiming the gift', async () => {
		const { params } = await setupGoblin(1);

		await selectDialogLink({
			...params,
			phaseId: 'begin',
			linkId: 'gift'
		});

		const dialogs = await listAvailableDialogs(params);

		expect(dialogs.some(dialog => isGoblinDialog(dialog.id))).toBe(false);

		await expect(startDialog(params)).rejects.toMatchObject({
			code: 'dialogNotAvailable'
		});
	});
});

describe('Christmas goblins - rewards', () => {
	it.each([
		{ day: 1, item: Item.CHRISTMAS_TICKET },
		{ day: 5, item: Item.EASTER_EGG },
		{ day: 9, item: Item.ELIXIR },
		{ day: 19, item: Item.TICTAC_TICKET }
	])('gives the correct item on day $day', async ({ day, item }) => {
		const { user, params } = await setupGoblin(day);

		const before = await getQuantity(user.id, item);

		await selectDialogLink({
			...params,
			phaseId: 'begin',
			linkId: 'gift'
		});

		expect(await getQuantity(user.id, item)).toBe(before + 1);
	});

	it('credits a Treasury Note to the wallet', async () => {
		const { user, params } = await setupGoblin(17);

		const before = await getTreasureTickets(user.id);

		await selectDialogLink({
			...params,
			phaseId: 'begin',
			linkId: 'gift'
		});

		expect(await getTreasureTickets(user.id)).toBe(before + 1);
	});

	it('allows a gift when the inventory is full', async () => {
		const { user, params } = await setupGoblin(9);

		await prisma.userItems.upsert({
			where: {
				itemId_userId: {
					userId: user.id,
					itemId: Item.ELIXIR
				}
			},
			create: {
				userId: user.id,
				itemId: Item.ELIXIR,
				quantity: 20
			},
			update: {
				quantity: 20
			}
		});

		await selectDialogLink({
			...params,
			phaseId: 'begin',
			linkId: 'gift'
		});

		expect(await getQuantity(user.id, Item.ELIXIR)).toBe(21);
	});

	it('rejects a second claim on the same day', async () => {
		const { user, params } = await setupGoblin(1);

		const before = await getQuantity(user.id, Item.CHRISTMAS_TICKET);

		const claim = {
			...params,
			phaseId: 'begin',
			linkId: 'gift'
		};

		await selectDialogLink(claim);

		await expect(selectDialogLink(claim)).rejects.toMatchObject({
			code: 'dialogNotAvailable'
		});

		expect(await getQuantity(user.id, Item.CHRISTMAS_TICKET)).toBe(before + 1);
	});

	it('allows another gift on the following day', async () => {
		const { user, dinoz, params } = await setupGoblin(1);

		const before = await getQuantity(user.id, Item.CHRISTMAS_TICKET);

		await selectDialogLink({
			...params,
			phaseId: 'begin',
			linkId: 'gift'
		});

		await prisma.dinoz.update({
			where: {
				id: dinoz.id
			},
			data: {
				placeId: PlaceEnum.AVANT_POSTE_VEGETOX
			}
		});

		await selectDialogLink({
			...params,
			now: december(2),
			dialogId: 'goblin_2',
			phaseId: 'begin',
			linkId: 'gift'
		});

		expect(await getQuantity(user.id, Item.CHRISTMAS_TICKET)).toBe(before + 2);
	});

	it('allows a new gift the following year', async () => {
		const { user, params } = await setupGoblin(1);

		const before = await getQuantity(user.id, Item.CHRISTMAS_TICKET);

		await selectDialogLink({
			...params,
			phaseId: 'begin',
			linkId: 'gift'
		});

		await selectDialogLink({
			...params,
			now: december(1, 2027),
			phaseId: 'begin',
			linkId: 'gift'
		});

		expect(await getQuantity(user.id, Item.CHRISTMAS_TICKET)).toBe(before + 2);
	});

	it('only grants one gift to two simultaneous Dinoz', async () => {
		const { user, params } = await setupGoblin(1);

		const secondDinoz = await createTestDinoz({
			userId: user.id,
			placeId: PlaceEnum.LAC_CELESTE
		});

		const before = await getQuantity(user.id, Item.CHRISTMAS_TICKET);

		const claim = {
			...params,
			phaseId: 'begin',
			linkId: 'gift'
		};

		const results = await Promise.allSettled([
			selectDialogLink(claim),
			selectDialogLink({
				...claim,
				dinozId: secondDinoz.id
			})
		]);

		expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);

		expect(results.filter(result => result.status === 'rejected')).toHaveLength(1);

		expect(await getQuantity(user.id, Item.CHRISTMAS_TICKET)).toBe(before + 1);

		const tracking = await prisma.userEventTracking.count({
			where: {
				userId: user.id,
				eventId: getGoblinTrackingKey(1),
				edition: 2026
			}
		});

		expect(tracking).toBe(1);
	});
});
