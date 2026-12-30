import { ItemType } from '@dinorpg/core/models/enums/ItemType.js';
import { ingredientList } from '@dinorpg/core/models/ingredients/ingredientList.js';
import { itemList } from '@dinorpg/core/models/items/itemList.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';

import { DinozState, Prisma } from '../../../../prisma/index.js';
import { getUserMaxDinoz } from '../../Dinoz/Controller/getActiveDinoz.js';
import { prisma } from '../../prisma.js';

type MarketItem = {
	itemId: number;
	quantity: number;
};

type MarketIngredient = {
	ingredientId: number;
	quantity: number;
};

export function assertItemIsSellable(itemId: number) {
	const item = Object.values(itemList).find(i => i.itemId === itemId);
	if (!item) {
		throw new ExpectedError(`Item ${itemId} does not exist`);
	}
	if (item.sellable === false) {
		throw new ExpectedError('itemNotSellable');
	}
}

export function assertIngredientExists(ingredientId: number) {
	const ingredient = Object.values(ingredientList).find(i => i.ingredientId === ingredientId);
	if (!ingredient) {
		throw new ExpectedError(`Ingredient ${ingredientId} does not exist`);
	}
}

function getItemMaxQuantity(shopKeeper: boolean, itemId: number) {
	const item = Object.values(itemList).find(i => i.itemId === itemId);
	if (!item) {
		throw new ExpectedError(`Item ${itemId} does not exist`);
	}
	if (shopKeeper && item.itemType !== ItemType.MAGICAL) {
		return Math.round(item.maxQuantity * 1.5);
	}
	return item.maxQuantity;
}

function getIngredientMaxQuantity(shopKeeper: boolean, ingredientId: number) {
	const ingredient = Object.values(ingredientList).find(i => i.ingredientId === ingredientId);
	if (!ingredient) {
		throw new ExpectedError(`Ingredient ${ingredientId} does not exist`);
	}
	return shopKeeper ? Math.round(ingredient.maxQuantity * 1.5) : ingredient.maxQuantity;
}

export async function assertUserOwnsOfferContent(userId: string, items: MarketItem[], ingredients: MarketIngredient[]) {
	const user = await prisma.user.findUniqueOrThrow({
		where: { id: userId },
		select: {
			items: {
				select: {
					itemId: true,
					quantity: true
				}
			},
			ingredients: {
				select: {
					ingredientId: true,
					quantity: true
				}
			}
		}
	});
	for (const item of items) {
		assertItemIsSellable(item.itemId);
		const owned = user.items.find(i => i.itemId === item.itemId)?.quantity ?? 0;
		if (owned < item.quantity) {
			throw new ExpectedError('notEnoughItems');
		}
	}
	for (const ingredient of ingredients) {
		assertIngredientExists(ingredient.ingredientId);
		const owned = user.ingredients.find(i => i.ingredientId === ingredient.ingredientId)?.quantity ?? 0;
		if (owned < ingredient.quantity) {
			throw new ExpectedError('notEnoughIngredients');
		}
	}
}

function totals<T extends { quantity: number }>(lines: T[], key: (line: T) => number) {
	const result = new Map<number, number>();
	for (const line of lines) {
		const id = key(line);
		if (!Number.isSafeInteger(line.quantity) || line.quantity <= 0) throw new ExpectedError('invalidOffer');
		result.set(id, (result.get(id) ?? 0) + line.quantity);
	}
	return [...result].sort(([a], [b]) => a - b);
}

export function groupOfferContent(items: MarketItem[], ingredients: MarketIngredient[]) {
	return {
		items: totals(items, line => line.itemId).map(([itemId, quantity]) => ({ itemId, quantity })),
		ingredients: totals(ingredients, line => line.ingredientId).map(([ingredientId, quantity]) => ({
			ingredientId,
			quantity
		}))
	};
}

// Serialize market transfers for the same recipient before counting active Dinoz.
// The conditional upserts also protect against inventory changes outside the market.
export async function receiveOfferContentTx(
	tx: Prisma.TransactionClient,
	userId: string,
	input: {
		items: MarketItem[];
		ingredients: MarketIngredient[];
		dinozId?: number | null;
		originalOwnerId?: string | null;
	}
) {
	await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
	const user = await tx.user.findUniqueOrThrow({
		where: { id: userId },
		select: { shopKeeper: true, leader: true, messie: true }
	});
	if (input.dinozId) {
		const active = await tx.dinoz.count({
			where: { userId, OR: [{ state: null }, { state: { not: { in: [DinozState.frozen, DinozState.sacrificed] } } }] }
		});
		const incoming = input.originalOwnerId === userId ? 0 : 1;
		if (active + incoming > getUserMaxDinoz(user)) throw new ExpectedError('tooMuchDinoz');
	}
	const { items, ingredients } = groupOfferContent(input.items, input.ingredients);
	for (const { itemId, quantity } of items) {
		const max = getItemMaxQuantity(user.shopKeeper, itemId);
		if (quantity > max) throw new ExpectedError('tooMuchItem');
		const changed = await tx.$executeRaw`
			INSERT INTO "user_items" ("userId","itemId",quantity)
			VALUES (${userId}::uuid, ${itemId}, ${quantity})
			ON CONFLICT ("itemId","userId") DO UPDATE
			SET quantity = "user_items".quantity + EXCLUDED.quantity
			WHERE "user_items".quantity <= ${max - quantity}
		`;
		if (changed !== 1) throw new ExpectedError('tooMuchItem');
	}
	for (const { ingredientId, quantity } of ingredients) {
		const max = getIngredientMaxQuantity(user.shopKeeper, ingredientId);
		if (quantity > max) throw new ExpectedError('tooMuchIngredient');
		const changed = await tx.$executeRaw`
			INSERT INTO "user_ingredients" ("userId","ingredientId",quantity)
			VALUES (${userId}::uuid, ${ingredientId}, ${quantity})
			ON CONFLICT ("ingredientId","userId") DO UPDATE
			SET quantity = "user_ingredients".quantity + EXCLUDED.quantity
			WHERE "user_ingredients".quantity <= ${max - quantity}
		`;
		if (changed !== 1) throw new ExpectedError('tooMuchIngredient');
	}
}

export async function removeOfferContentFromInventoryTx(
	tx: Prisma.TransactionClient,
	userId: string,
	items: MarketItem[],
	ingredients: MarketIngredient[]
) {
	for (const item of items) {
		const updated = await tx.userItems.updateMany({
			where: {
				userId,
				itemId: item.itemId,
				quantity: {
					gte: item.quantity
				}
			},
			data: {
				quantity: {
					decrement: item.quantity
				}
			}
		});
		if (updated.count !== 1) {
			throw new ExpectedError('notEnoughItems');
		}
		await tx.userItems.deleteMany({
			where: {
				userId,
				itemId: item.itemId,
				quantity: 0
			}
		});
	}
	for (const ingredient of ingredients) {
		const updated = await tx.userIngredients.updateMany({
			where: {
				userId,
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
		if (updated.count !== 1) {
			throw new ExpectedError('notEnoughIngredients');
		}
		await tx.userIngredients.deleteMany({
			where: {
				userId,
				ingredientId: ingredient.ingredientId,
				quantity: 0
			}
		});
	}
}
