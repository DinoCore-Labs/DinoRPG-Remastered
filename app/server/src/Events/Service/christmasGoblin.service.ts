import { getGoblinDialogId, GOBLIN_CALENDAR, GoblinReward } from '@dinorpg/core/models/dialogs/data/goblin.dialog.js';
import { GameEvent } from '@dinorpg/core/models/game/gameEvents.js';
import { Item } from '@dinorpg/core/models/items/itemList.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';

import { Prisma } from '../../../../prisma/index.js';
import { getActiveGameEvents, getGameCalendarDate } from '../../GameEvent/Service/gameEvent.service.js';
import { addTreasureTicketTx } from '../../User/Controller/money.controller.js';

type GoblinTransaction = Prisma.TransactionClient;

export type ChristmasGoblin = {
	day: number;
	edition: number;
	eventId: string;
	dialogId: string;
	place: number;
	reward: GoblinReward;
};

const GOBLIN_ITEMS: Record<Exclude<GoblinReward, 'tix'>, Item> = {
	xmtix: Item.CHRISTMAS_TICKET,
	paques: Item.EASTER_EGG,
	remed2: Item.ELIXIR,
	tictac: Item.TICTAC_TICKET
};

export function isGoblinDialog(dialogId: string): boolean {
	return /^goblin_(?:[1-9]|1[0-9]|2[0-5])$/.test(dialogId);
}

export function getGoblinTrackingKey(day: number): string {
	return `CHRISTMAS_GOBLIN_${day}`;
}

export function getCurrentChristmasGoblin(now = new Date()): ChristmasGoblin | null {
	const { year, month, day } = getGameCalendarDate(now);

	if (month !== 12 || day < 1 || day > GOBLIN_CALENDAR.length) {
		return null;
	}

	const christmasActive = getActiveGameEvents(now).some(event => event.event === GameEvent.CHRISTMAS);

	if (!christmasActive) {
		return null;
	}

	const entry = GOBLIN_CALENDAR[day - 1];

	if (!entry) {
		return null;
	}

	const [place, , , reward] = entry;

	return {
		day,
		edition: year,
		eventId: getGoblinTrackingKey(day),
		dialogId: getGoblinDialogId(day),
		place,
		reward
	};
}

export async function hasClaimedGoblinGift(
	tx: GoblinTransaction,
	userId: string,
	goblin: ChristmasGoblin
): Promise<boolean> {
	const tracking = await tx.userEventTracking.findUnique({
		where: {
			eventId_edition_userId: {
				eventId: goblin.eventId,
				edition: goblin.edition,
				userId
			}
		},
		select: {
			id: true
		}
	});

	return tracking !== null;
}

export async function canMeetChristmasGoblin(
	tx: GoblinTransaction,
	userId: string,
	dialogId: string,
	placeId: number,
	now = new Date()
): Promise<boolean> {
	const goblin = getCurrentChristmasGoblin(now);

	if (!goblin || goblin.dialogId !== dialogId || goblin.place !== placeId) {
		return false;
	}

	return !(await hasClaimedGoblinGift(tx, userId, goblin));
}

function goblinUnavailable(): ExpectedError {
	return new ExpectedError('dialogNotAvailable', {
		statusCode: 403
	});
}

export async function assertChristmasGoblinAvailable(
	tx: GoblinTransaction,
	userId: string,
	dialogId: string,
	placeId: number,
	now = new Date(),
	requireClaimed = false
): Promise<void> {
	const goblin = getCurrentChristmasGoblin(now);

	if (!goblin || goblin.dialogId !== dialogId || goblin.place !== placeId) {
		throw goblinUnavailable();
	}

	const claimed = await hasClaimedGoblinGift(tx, userId, goblin);

	if (claimed !== requireClaimed) {
		throw goblinUnavailable();
	}
}

/**
 * Les cadeaux de l'Avent peuvent dépasser la capacité
 * normale de l'inventaire conformément au nocheck MT.
 */
async function giveGoblinItem(tx: GoblinTransaction, userId: string, itemId: Item): Promise<void> {
	await tx.userItems.upsert({
		where: {
			itemId_userId: {
				itemId,
				userId
			}
		},
		create: {
			userId,
			itemId,
			quantity: 1
		},
		update: {
			quantity: {
				increment: 1
			}
		}
	});
}

export async function claimChristmasGoblinGift(
	tx: GoblinTransaction,
	userId: string,
	dialogId: string,
	placeId: number,
	now = new Date()
): Promise<void> {
	const goblin = getCurrentChristmasGoblin(now);

	if (!goblin || goblin.dialogId !== dialogId || goblin.place !== placeId) {
		throw goblinUnavailable();
	}

	/*
	 * Réservation atomique du cadeau.
	 *
	 * La contrainte unique garantit qu'un seul Dinoz
	 * du compte peut obtenir la récompense.
	 */
	const reservation = await tx.userEventTracking.createMany({
		data: [
			{
				eventId: goblin.eventId,
				edition: goblin.edition,
				userId,
				daily: 1,
				total: 1
			}
		],
		skipDuplicates: true
	});

	if (reservation.count !== 1) {
		throw goblinUnavailable();
	}

	/*
	 * Les Bons du Trésor utilisent le portefeuille.
	 */
	if (goblin.reward === 'tix') {
		await addTreasureTicketTx(tx, userId, 1);
		return;
	}

	await giveGoblinItem(tx, userId, GOBLIN_ITEMS[goblin.reward]);
}
