import { defaultConditionKeyMaps } from '@dinorpg/core/models/conditions/defaultConditionKeyMaps.js';
import { ShopType } from '@dinorpg/core/models/enums/ShopType.js';
import { shopListV2 } from '@dinorpg/core/models/shop/shopListV2.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import { FastifyRequest } from 'fastify';

import { GameLogType, MoneyType } from '../../../../prisma/index.js';
import { getDinozFromItinerantShop } from '../../Dinoz/Controller/getDinozFromItinerantShop.controller.js';
import { safeCreateGameLog } from '../../Gamelog/Controller/gamelog.controller.js';
import { getSpecificSecret } from '../../jobs/controller/getSpecificSecret.js';
import { prisma } from '../../prisma.js';
import { buildConditionContext } from '../../utils/conditions/buildConditionContext.js';
import { checkCondition } from '../../utils/conditions/checkCondition.js';

type DinozParams = {
	dinozId: string;
};

type SellIngredientBody = {
	ingredients: Array<{
		itemId: number;
		quantity: number;
	}>;
};

const normalizeIngredientsToSell = (ingredients: SellIngredientBody['ingredients']) => {
	const quantitiesByItemId = new Map<number, number>();
	for (const ingredient of ingredients) {
		if (
			!Number.isSafeInteger(ingredient.itemId) ||
			!Number.isSafeInteger(ingredient.quantity) ||
			ingredient.itemId <= 0 ||
			ingredient.quantity <= 0
		) {
			throw new ExpectedError('wrongQuantity');
		}
		const currentQuantity = quantitiesByItemId.get(ingredient.itemId) ?? 0;
		const nextQuantity = currentQuantity + ingredient.quantity;
		if (!Number.isSafeInteger(nextQuantity)) {
			throw new ExpectedError('wrongQuantity');
		}
		quantitiesByItemId.set(ingredient.itemId, nextQuantity);
	}
	return Array.from(quantitiesByItemId.entries()).map(([itemId, quantity]) => ({
		itemId,
		quantity
	}));
};

export async function sellIngredient(
	req: FastifyRequest<{
		Params: DinozParams;
		Body: SellIngredientBody;
	}>
): Promise<{ gold: number; soldGold: number }> {
	const authed = req.user;
	const dinozId = Number(req.params.dinozId);
	const ingredients = normalizeIngredientsToSell(req.body.ingredients);
	if (ingredients.length === 0) {
		throw new ExpectedError('needIngredientToSell');
	}
	const player = await getDinozFromItinerantShop(dinozId, authed.id);
	if (!player) {
		throw new ExpectedError(`Player ${authed.id} doesn't exist`);
	}
	const itinerant = await getSpecificSecret('itinerant');
	if (!itinerant) {
		throw new ExpectedError('No itinerant merchant place found.');
	}
	const conditionContext = buildConditionContext(player, dinozId, defaultConditionKeyMaps);
	const itinerantShop = Object.values(shopListV2)
		.filter(shop => shop.type === ShopType.ITINERANT)
		.find(shop => checkCondition(shop.condition, conditionContext));
	if (!itinerantShop || !player.dinoz.some(dinoz => dinoz.placeId === Number(itinerant.value))) {
		throw new ExpectedError('This dinoz cannot access itinerant shop');
	}
	if (itinerantShop.type !== ShopType.ITINERANT) {
		throw new ExpectedError('Wrong shop returned');
	}
	/*
	 * Validate every ingredient before modifying
	 * the inventory or the player's wallet.
	 */
	const soldIngredients = ingredients.map(ingredient => {
		const playerIngredient = player.ingredients.find(ing => ing.ingredientId === ingredient.itemId);
		const shopIngredient = itinerantShop.listItemsSold.find(ing => ing.id === ingredient.itemId);
		if (!shopIngredient) {
			throw new ExpectedError('wrongQuantity');
		}
		if (!playerIngredient || playerIngredient.quantity < ingredient.quantity) {
			throw new ExpectedError('notEnoughIngredients');
		}
		if (!Number.isSafeInteger(shopIngredient.price) || shopIngredient.price <= 0) {
			throw new ExpectedError('wrongQuantity');
		}
		const totalGold = shopIngredient.price * ingredient.quantity;
		if (!Number.isSafeInteger(totalGold)) {
			throw new ExpectedError('wrongQuantity');
		}
		return {
			ingredientId: ingredient.itemId,
			quantity: ingredient.quantity,
			unitPrice: shopIngredient.price,
			totalGold
		};
	});
	/*
	 * Use a consistent update order to reduce
	 * the risk of concurrent transaction deadlocks.
	 */
	soldIngredients.sort((a, b) => a.ingredientId - b.ingredientId);
	const gold = soldIngredients.reduce((sum, ingredient) => sum + ingredient.totalGold, 0);
	if (!Number.isSafeInteger(gold) || gold <= 0) {
		throw new ExpectedError('wrongQuantity');
	}
	/*
	 * Atomic sale:
	 * - Remove every ingredient.
	 * - Credit the player's gold wallet.
	 * - Roll back everything if one operation fails.
	 */
	const updatedWallet = await prisma.$transaction(async tx => {
		for (const ingredient of soldIngredients) {
			const updatedIngredient = await tx.userIngredients.updateMany({
				where: {
					userId: authed.id,
					ingredientId: ingredient.ingredientId,
					quantity: {
						gte: ingredient.quantity
					}
				},
				data: {
					quantity: {
						decrement: ingredient.quantity
					}
				}
			});
			if (updatedIngredient.count !== 1) {
				throw new ExpectedError('notEnoughIngredients');
			}
		}
		return tx.userWallet.update({
			where: {
				userId_type: {
					userId: authed.id,
					type: MoneyType.GOLD
				}
			},
			data: {
				amount: {
					increment: gold
				}
			}
		});
	});
	/*
	 * Game logs must only be generated after
	 * the transaction has successfully committed.
	 */
	safeCreateGameLog(
		{
			type: GameLogType.GoldWon,
			userId: authed.id,
			values: [String(gold)],
			metadata: {
				amount: gold,
				wallet: MoneyType.GOLD,
				previousAmount: updatedWallet.amount - gold,
				newAmount: updatedWallet.amount
			}
		},
		req.log
	);
	for (const sold of soldIngredients) {
		safeCreateGameLog(
			{
				type: GameLogType.IngredientSold,
				userId: authed.id,
				dinozId,
				values: [String(sold.quantity), String(sold.ingredientId), String(sold.totalGold)],
				metadata: {
					ingredientId: sold.ingredientId,
					quantity: sold.quantity,
					unitPrice: sold.unitPrice,
					totalGold: sold.totalGold,
					shopType: itinerantShop.type,
					reason: 'ITINERANT_SHOP_SELL'
				}
			},
			req.log
		);
	}
	req.log.info(
		{
			category: 'economy',
			action: 'ingredients_sold',
			userId: authed.id,
			dinozId,
			shopId: itinerantShop.shopId,
			ingredientTypes: soldIngredients.length,
			goldReceived: gold,
			requestId: req.id
		},
		'Ingredients sold to itinerant merchant'
	);
	return {
		gold: updatedWallet.amount,
		soldGold: gold
	};
}
