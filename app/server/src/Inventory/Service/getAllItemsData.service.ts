import { ItemType } from '@dinorpg/core/models/enums/ItemType.js';
import { ItemFiche } from '@dinorpg/core/models/items/itemFiche.js';
import { Item, itemList } from '@dinorpg/core/models/items/itemList.js';
import { Reward } from '@dinorpg/core/models/rewards/rewardList.js';
import {
	MERGUEZ_CARD_MAX_QUANTITY,
	MERGUEZ_SHOPKEEPER_MAX_QUANTITY
} from '@dinorpg/core/models/scenarios/data/merguezScenario.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import { FastifyReply, FastifyRequest } from 'fastify';

import { MoneyType } from '../../../../prisma/index.js';
import { getUserInventoryDataRequest } from '../Controller/getUserInventory.controller.js';

type ItemMaxQuantityUser = {
	shopKeeper: boolean;
	rewards: Array<{
		rewardId: number;
	}>;
};

export const getItemMaxQuantity = (userInventory: ItemMaxQuantityUser, item: ItemFiche): number => {
	if (item.itemId === Item.GOBLIN_MERGUEZ) {
		const hasMerguezCard = userInventory.rewards.some(reward => reward.rewardId === Reward.MERGUEZ_CARD);
		if (hasMerguezCard) {
			return userInventory.shopKeeper ? MERGUEZ_SHOPKEEPER_MAX_QUANTITY : MERGUEZ_CARD_MAX_QUANTITY;
		}
	}
	if (userInventory.shopKeeper && item.itemType !== ItemType.MAGICAL) {
		return Math.round(item.maxQuantity * 1.5);
	}
	return item.maxQuantity;
};

export async function getAllItemsData(req: FastifyRequest, reply: FastifyReply) {
	const userId = req.user.id;
	if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
	try {
		const userInventoryData = await getUserInventoryDataRequest(userId);
		if (!userInventoryData) {
			return reply.status(404).send({ error: 'No inventory data found for user' });
		}
		const itemsById = new Map(Object.values(itemList).map(item => [item.itemId, item]));
		const dto = userInventoryData.items
			.filter(i => i.itemId !== Item.DEMON_TICKET && i.itemId !== Item.TREASURE_COUPON)
			.map(i => {
				const item = itemsById.get(i.itemId);
				if (!item) {
					throw new ExpectedError(`Item ${i.itemId} does not exist`);
				}
				return {
					id: item.itemId,
					price: item.price,
					quantity: i.quantity,
					maxQuantity: getItemMaxQuantity(userInventoryData, item)
				};
			});

		const walletAmounts = new Map(userInventoryData.wallets.map(wallet => [wallet.type, wallet.amount]));
		const virtualWalletItems: Array<{ moneyType: MoneyType; itemId: Item }> = [
			{ moneyType: MoneyType.DEMON_TICKET, itemId: Item.DEMON_TICKET },
			{ moneyType: MoneyType.TREASURE_TICKET, itemId: Item.TREASURE_COUPON }
		];
		for (const { moneyType, itemId } of virtualWalletItems) {
			const amount = walletAmounts.get(moneyType) ?? 0;
			if (amount > 0) {
				const virtualItem = itemsById.get(itemId);
				if (virtualItem) {
					dto.push({
						id: virtualItem.itemId,
						price: virtualItem.price,
						quantity: amount,
						maxQuantity: getItemMaxQuantity(userInventoryData, virtualItem)
					});
				}
			}
		}

		return reply.status(200).send(dto);
	} catch (err) {
		if (err instanceof ExpectedError) {
			return reply.status(400).send({ error: err.message });
		}
		req.log.error({ err }, 'Failed to retrieve items data');
		return reply.status(500).send({ error: 'Failed to retrieve items data' });
	}
}
