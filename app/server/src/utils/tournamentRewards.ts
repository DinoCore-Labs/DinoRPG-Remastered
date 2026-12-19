import { DinozStatusId } from '@dinorpg/core/models/dinoz/statusList.js';
import { TOURNAMENT_FINAL_STEP } from '@dinorpg/core/models/dojo/constants.js';
import { RewardEnum } from '@dinorpg/core/models/enums/Parser.js';
import { StatTracking } from '@dinorpg/core/models/enums/StatsTracking.js';
import { FighterType } from '@dinorpg/core/models/fight/fighterType.js';
import { FighterRecap } from '@dinorpg/core/models/fight/fightResult.js';
import { Item } from '@dinorpg/core/models/items/itemList.js';
import { NotificationType } from '@dinorpg/core/models/notif/notifType.js';
import { Reward } from '@dinorpg/core/models/rewards/rewardList.js';

import { GameLogType, MoneyType, Prisma } from '../../../prisma/index.js';
import { createGameLog } from '../Gamelog/Controller/gamelog.controller.js';
import { prisma } from '../prisma.js';
import { incrementUserStat } from '../Stats/stats.service.js';

type TournamentPrize = {
	gold: number;
	items: Array<{ itemId: number; quantity: number }>;
};

async function grantTournamentChampionStatus(
	tournamentId: string,
	userId: string,
	tx: Prisma.TransactionClient
): Promise<void> {
	const finalFight = await tx.fightArchive.findFirst({
		where: {
			tournamentId,
			tournamentStep: TOURNAMENT_FINAL_STEP
		},
		select: {
			result: true,
			leftUserId: true,
			rightUserId: true,
			fighters: true
		}
	});
	if (!finalFight) return;
	const winnerId = finalFight.result ? finalFight.leftUserId : finalFight.rightUserId;
	if (winnerId !== userId) return;
	const fighters = JSON.parse(finalFight.fighters) as FighterRecap[];
	const championIds = fighters
		.filter(fighter => fighter.type === FighterType.DINOZ && fighter.attacker === finalFight.result)
		.map(fighter => fighter.id);
	const dinoz = await tx.dinoz.findMany({
		where: {
			id: {
				in: championIds
			}
		},
		select: {
			id: true
		}
	});
	if (dinoz.length === 0) return;
	await tx.dinozStatus.createMany({
		data: dinoz.map(({ id }) => ({
			dinozId: id,
			statusId: DinozStatusId.TID_CHAMPION
		})),
		skipDuplicates: true
	});
}

// Keep the same rank thresholds and rewards as the original tournament rules.
export function getTournamentPrize(rank: number, cashPrice: number): TournamentPrize {
	if (rank === 1)
		return {
			gold: Math.floor(cashPrice * 0.15),
			items: [
				{ itemId: Item.TOUFUFU_BABY, quantity: 1 },
				{ itemId: Item.TOUFUFU_BABY_RARE, quantity: 1 },
				{ itemId: Item.BOX_LEGENDARY, quantity: 1 },
				{ itemId: Item.GOLDEN_NAPODINO, quantity: 2 }
			]
		};
	if (rank === 2)
		return {
			gold: Math.floor(cashPrice * 0.1),
			items: [
				{ itemId: Item.TOUFUFU_BABY, quantity: 1 },
				{ itemId: Item.TOUFUFU_BABY_RARE, quantity: 1 },
				{ itemId: Item.GOLDEN_NAPODINO, quantity: 1 }
			]
		};
	if (rank <= 4)
		return {
			gold: Math.floor(cashPrice * 0.075),
			items: [
				{ itemId: Item.TOUFUFU_BABY, quantity: 1 },
				{ itemId: Item.GOLDEN_NAPODINO, quantity: 1 }
			]
		};
	if (rank <= 8)
		return {
			gold: Math.floor(cashPrice * 0.04),
			items: [
				{ itemId: Item.TOUFUFU_BABY, quantity: 1 },
				{ itemId: Item.GOLDEN_NAPODINO, quantity: 1 }
			]
		};
	if (rank <= 16) return { gold: Math.floor(cashPrice * 0.02), items: [{ itemId: Item.TOUFUFU_BABY, quantity: 1 }] };
	if (rank <= 32) return { gold: Math.floor(cashPrice * 0.01), items: [{ itemId: Item.TOUFUFU_BABY, quantity: 1 }] };
	if (rank <= 48) return { gold: Math.floor(cashPrice * 0.0075), items: [{ itemId: Item.TOUFUFU_BABY, quantity: 1 }] };
	return { gold: Math.floor(cashPrice * 0.00625), items: [{ itemId: Item.TOUFUFU_BABY, quantity: 1 }] };
}

type GrantTournamentPrizeInput = {
	tournamentId: string;
	userId: string;
	rank: number;
	cashPrice: number;
};

/**
 * The payment marker, inventory, wallet, epic reward, notification and gold log
 * commit together. A failed transaction leaves no marker, so retry is safe.
 * TID1 is a permanent achievement, whereas the victory counter is cumulative.
 */
export async function grantTournamentPrize(
	{ tournamentId, userId, rank, cashPrice }: GrantTournamentPrizeInput,
	prismaClient = prisma
): Promise<boolean> {
	const prize = getTournamentPrize(rank, cashPrice);

	return prismaClient.$transaction(async tx => {
		const marker = await tx.tournamentRewardPayment.createMany({
			data: [{ tournamentId, userId, rank }],
			skipDuplicates: true
		});
		if (marker.count === 0) return false;

		const notificationRewards: Array<{ rewardType: RewardEnum; value: number; quantity?: number }> = [];

		if (rank === 1) {
			// Count each distinct tournament victory, even if the player already owns
			// the permanent TID1 achievement. The payment marker prevents double counts.
			await incrementUserStat(StatTracking.TID1, userId, 1, tx);

			const badge = await tx.userRewards.createMany({
				data: [{ userId, rewardId: Reward.TID1 }],
				skipDuplicates: true
			});
			if (badge.count === 1) {
				notificationRewards.push({ rewardType: RewardEnum.EPIC, value: Reward.TID1 });
			}

			await grantTournamentChampionStatus(tournamentId, userId, tx);
		}

		notificationRewards.push({ rewardType: RewardEnum.GOLD, value: prize.gold });

		for (const { itemId, quantity } of prize.items) {
			await tx.userItems.upsert({
				where: { itemId_userId: { userId, itemId } },
				create: { userId, itemId, quantity },
				update: { quantity: { increment: quantity } }
			});
			notificationRewards.push({ rewardType: RewardEnum.ITEM, value: itemId, quantity });
		}

		if (prize.gold !== 0) {
			const wallet = await tx.userWallet.update({
				where: { userId_type: { userId, type: MoneyType.GOLD } },
				data: { amount: { increment: prize.gold } }
			});
			await createGameLog(
				{
					type: GameLogType.GoldWon,
					userId,
					values: [String(prize.gold)],
					metadata: {
						source: 'tournament',
						tournamentId,
						rank,
						amount: prize.gold,
						wallet: MoneyType.GOLD,
						previousAmount: wallet.amount - prize.gold,
						newAmount: wallet.amount
					}
				},
				tx
			);
		}

		await tx.notification.create({
			data: {
				userId,
				type: NotificationType.NEW_REWARD,
				content: JSON.stringify(notificationRewards)
			}
		});
		return true;
	});
}
