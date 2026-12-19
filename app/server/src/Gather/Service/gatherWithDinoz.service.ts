import { defaultConditionKeyMaps } from '@dinorpg/core/models/conditions/defaultConditionKeyMaps.js';
import { GatherType } from '@dinorpg/core/models/enums/GatherType.js';
import { StatTracking } from '@dinorpg/core/models/enums/StatsTracking.js';
import { GRID_FINISHED_GOLD_REWARD, isHarvestGatherType } from '@dinorpg/core/models/gather/gatherRewards.js';
import { Item, itemList } from '@dinorpg/core/models/items/itemList.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import { actualPlace } from '@dinorpg/core/utils/dinozUtils.js';
import { FastifyReply, FastifyRequest } from 'fastify';

import { GameLogType, type Prisma } from '../../../../prisma/index.js';
import type { CreateGameLogInput } from '../../Gamelog/Controller/gamelog.controller.js';
import { addIngredientToInventory } from '../../Inventory/Controller/addIngredient.controller.js';
import { addItemToInventory } from '../../Inventory/Controller/addItem.controller.js';
import { incrementUserStat } from '../../Stats/stats.service.js';
import { addMoneyTx } from '../../User/Controller/money.controller.js';
import { buildConditionContext } from '../../utils/conditions/buildConditionContext.js';
import { checkCondition } from '../../utils/conditions/checkCondition.js';
import { getNumberOfGatheringTries } from '../../utils/dinoz/getNumberOfGatheringTries.js';
import { OPENED_GATHER_CELL } from '../../utils/gather/gather.codec.js';
import { getCompiledGather } from '../../utils/gather/gather.compiler.js';
import { discoverBox, getGridSize, saveGrid } from '../../utils/gather/gather.mapper.js';
import { selectBox } from '../../utils/gather/selectBox.js';
import { getDinozGatherData } from '../Controller/getDinozGatherData.controller.js';
import { getCommonGatherInfo } from '../Controller/getGatherInfo.controller.js';
import { updateGrid } from '../Controller/updateGrid.controller.js';
import { runGatherTransaction } from './gatherTransaction.service.js';

type GatherWithDinozParams = {
	id: string;
};

type GatherWithDinozBody = {
	type: string;
	box: number[][];
};

const getIngredientRewardQuantity = (quantity?: number) => Math.max(1, quantity ?? 1);

const sanitizeBoxesToOpen = (boxes: number[][], grid: number[], size: number): [number, number][] => {
	if (!Array.isArray(boxes) || boxes.length === 0) {
		throw new ExpectedError(`No square selected`);
	}
	const seen = new Set<string>();
	const sanitizedBoxes: [number, number][] = [];
	for (const element of boxes) {
		if (!Array.isArray(element) || element.length !== 2) {
			throw new ExpectedError(`This coordinate is not correct : ${JSON.stringify(element)}`);
		}
		if (!element.every(coord => Number.isInteger(coord) && Number.isFinite(coord))) {
			throw new ExpectedError(`This coordinate is not correct : ${JSON.stringify(element)}`);
		}
		const [x, y] = element as [number, number];
		if (x >= size || y >= size || x < 0 || y < 0) {
			throw new ExpectedError(`This coordinate is out of the grid : ${JSON.stringify(element)}`);
		}
		const key = `${x}:${y}`;
		if (seen.has(key)) {
			throw new ExpectedError(`You cannot select the same square multiple times`);
		}
		seen.add(key);
		const index = x * size + y;
		if (grid[index] === OPENED_GATHER_CELL) {
			throw new ExpectedError(`This square is already opened`, { statusCode: 409 });
		}
		sanitizedBoxes.push([x, y]);
	}
	return sanitizedBoxes;
};

export async function gatherWithDinozHandler(
	req: FastifyRequest<{ Params: GatherWithDinozParams; Body: GatherWithDinozBody }>,
	_reply: FastifyReply
) {
	return runGatherTransaction(req.user.id, (tx, logs) => claimGather(req, tx, logs));
}

async function claimGather(
	req: FastifyRequest<{ Params: GatherWithDinozParams; Body: GatherWithDinozBody }>,
	tx: Prisma.TransactionClient,
	logs: CreateGameLogInput[]
) {
	const authed = req.user;
	const dinozId = Number(req.params.id);
	const user = await getDinozGatherData(dinozId, authed.id, tx);
	if (!user) {
		throw new ExpectedError('userNotFound', { params: { userId: authed.id } });
	}
	const dinozData = user.dinoz.find(d => d.id === dinozId);
	if (!dinozData) {
		throw new ExpectedError('dinozNotFound', { params: { id: dinozId } });
	}
	const place = actualPlace(dinozData);
	const availableGatherTypes = place.gathers ?? [];
	const requestedGatherAction = req.body.type.toString().toLowerCase();
	const gather = availableGatherTypes
		.map(type => getCompiledGather(type))
		.find(entry => {
			return String(entry.action).toLowerCase() === requestedGatherAction;
		});

	if (!gather) {
		throw new ExpectedError(`This type of grid doesn't exist`);
	}
	const userGrid = await getCommonGatherInfo(authed.id, tx);
	const myGrid = userGrid.find(grid => grid.place === place.placeId && grid.type === gather.type);
	if (!myGrid) {
		throw new ExpectedError(`You don't have generated any grid.`);
	}
	if (!dinozData.gather && !gather.cost) {
		throw new ExpectedError(`Dinoz don't have action to gather`, { statusCode: 409 });
	}
	const conditionContext = buildConditionContext(user, dinozId, defaultConditionKeyMaps);
	if (!checkCondition(gather.condition, conditionContext)) {
		throw new ExpectedError(`Dinoz don't have the required conditions to gather at this place`);
	}
	const size = getGridSize(myGrid);
	const boxToOpen = sanitizeBoxesToOpen(req.body.box, myGrid.grid, size);
	if (boxToOpen.length > getNumberOfGatheringTries(dinozData, gather)) {
		throw new ExpectedError(`You have selected too many square`);
	}
	const returnGrid = discoverBox(myGrid, gather, conditionContext, ...boxToOpen);
	const nextGridState = saveGrid(myGrid, ...boxToOpen);
	await updateGrid(tx, user.id, myGrid, nextGridState.grid);
	logs.push({ type: GameLogType.Gather, userId: user.id, dinozId, values: [], metadata: { gridId: myGrid.id } });

	if (gather.cost) {
		const itemId = gather.cost.itemId;
		const token = user.items.find(item => item.itemId === itemId);
		if (!token || token.quantity < 1) {
			throw new ExpectedError(`You don't have the needed token to gather here.`);
		}
		const spent = await tx.userItems.updateMany({
			where: { userId: user.id, itemId, quantity: { gte: 1 } },
			data: { quantity: { decrement: 1 } }
		});
		if (spent.count !== 1) throw new ExpectedError('Gather ticket unavailable', { statusCode: 409 });
		token.quantity -= 1;
		await tx.userItems.deleteMany({ where: { userId: user.id, itemId, quantity: 0 } });
		await incrementUserStat(StatTracking.ITEM_USED, user.id, 1, tx);
	} else {
		const spent = await tx.dinoz.updateMany({
			where: { id: dinozId, userId: user.id, placeId: dinozData.placeId, gather: true },
			data: { gather: false }
		});
		if (spent.count !== 1) throw new ExpectedError('Gather action unavailable', { statusCode: 409 });
	}

	for (const [index, rewardedItem] of returnGrid.rewards.item.entries()) {
		const existingItem = user.items.find(item => item.itemId === rewardedItem.id);
		if (rewardedItem.id === Item.BOX_HANDLER) {
			if (user.ranking?.completion === undefined) {
				throw new ExpectedError(`Failed to find completion.`);
			}
			const box = selectBox(user.ranking.completion);
			const rewardedBox = user.items.find(item => item.itemId === box.itemId);
			if (rewardedBox) {
				await addItemToInventory(user.id, rewardedBox.itemId, 1, tx);
				rewardedBox.quantity += 1;
			} else {
				user.items.push(await addItemToInventory(user.id, box.itemId, 1, tx));
			}
			returnGrid.rewards.item[index] = {
				id: box.itemId,
				price: box.price,
				quantity: 1,
				maxQuantity: box.maxQuantity
			};
			continue;
		}
		if (existingItem && existingItem.quantity < rewardedItem.maxQuantity) {
			await addItemToInventory(user.id, rewardedItem.id, rewardedItem.quantity, tx);
			existingItem.quantity += rewardedItem.quantity;
		} else if (!existingItem) {
			user.items.push(await addItemToInventory(user.id, rewardedItem.id, rewardedItem.quantity, tx));
		}
	}
	if (returnGrid.rewards.gold > 0) {
		logs.push((await addMoneyTx(tx, user.id, returnGrid.rewards.gold)).log);
	}
	const ingredientQuantityBefore = new Map<number, number>();
	for (const ingredient of returnGrid.rewards.ingredients) {
		const rewardQuantity = getIngredientRewardQuantity(ingredient.quantity);
		let ingredientToReward = user.ingredients.find(entry => entry.ingredientId === ingredient.ingredientId);
		const quantityBefore = ingredientQuantityBefore.get(ingredient.ingredientId) ?? ingredientToReward?.quantity ?? 0;
		ingredientQuantityBefore.set(ingredient.ingredientId, quantityBefore);
		let currentQuantity = ingredientToReward?.quantity ?? 0;
		for (let index = 0; index < rewardQuantity; index += 1) {
			if (ingredientToReward && ingredientToReward.quantity < ingredient.maxQuantity) {
				if (!ingredientToReward.userId) {
					throw new ExpectedError(`Ingredient ${ingredientToReward.ingredientId} doesn't belong to any player.`);
				}
				await addIngredientToInventory(ingredientToReward.userId, ingredientToReward.ingredientId, 1, tx);
				currentQuantity += 1;
				ingredientToReward.quantity = currentQuantity;
				continue;
			}
			if (ingredientToReward && ingredientToReward.quantity >= ingredient.maxQuantity) {
				currentQuantity = ingredientToReward.quantity;
				continue;
			}
			ingredientToReward = await addIngredientToInventory(user.id, ingredient.ingredientId, 1, tx);
			user.ingredients.push(ingredientToReward);
			currentQuantity = ingredientToReward.quantity;
		}
		const isMaxQuantity = currentQuantity >= ingredient.maxQuantity;
		const existingEntry = returnGrid.ingredientsAtMaxQuantity.find(
			entry => entry.ingredientId === ingredient.ingredientId
		);
		if (existingEntry) {
			existingEntry.quantity = currentQuantity;
			existingEntry.isMaxQuantity = isMaxQuantity;
		} else {
			returnGrid.ingredientsAtMaxQuantity.push({
				ingredientId: ingredient.ingredientId,
				quantityBefore,
				quantity: currentQuantity,
				isMaxQuantity
			});
		}
	}

	if (nextGridState.grid.every(box => box === -1)) {
		returnGrid.isGridComplete = true;

		const isHarvestGrid = isHarvestGatherType(gather.type);
		const rewardGold = isHarvestGrid ? GRID_FINISHED_GOLD_REWARD : 0;

		if (rewardGold > 0) {
			returnGrid.gridCompletionGoldReward = rewardGold;
			logs.push((await addMoneyTx(tx, user.id, rewardGold)).log);
		}

		if (gather.type === GatherType.DAILY) {
			const voidSphereItem = itemList[Item.VOID_SPHERE];
			const existingItem = user.items.find(item => item.itemId === voidSphereItem.itemId);
			if (existingItem && existingItem.quantity < voidSphereItem.maxQuantity) {
				await addItemToInventory(user.id, voidSphereItem.itemId, 1, tx);
				existingItem.quantity += 1;
			} else if (!existingItem) {
				user.items.push(await addItemToInventory(user.id, voidSphereItem.itemId, 1, tx));
			}

			returnGrid.rewards.item.push({
				id: voidSphereItem.itemId,
				price: voidSphereItem.price,
				quantity: 1,
				maxQuantity: voidSphereItem.maxQuantity
			});
		}

		logs.push({
			type: GameLogType.GridFinished,
			userId: user.id,
			dinozId,
			values: [],
			metadata: {
				gridId: myGrid.id,
				gatherType: myGrid.type,
				placeId: myGrid.place,
				reward: rewardGold
			}
		});
	}
	// Explicit stats mapping
	if (String(gather.action).toLowerCase() === String(req.body.type).toLowerCase()) {
		switch (String(gather.action).toLowerCase()) {
			case 'cueille':
				await incrementUserStat(StatTracking.CUEILLE, user.id, 1, tx);
				break;
			case 'energy':
				await incrementUserStat(StatTracking.ENERGY, user.id, 1, tx);
				break;
			case 'fish':
			case 'peche':
				await incrementUserStat(StatTracking.FISH, user.id, 1, tx);
				break;
			case 'seek':
			case 'fouiller':
				await incrementUserStat(StatTracking.SEEK, user.id, 1, tx);
				break;
			case 'hunt':
			case 'chasse':
				await incrementUserStat(StatTracking.CHASSE, user.id, 1, tx);
				break;
			default:
				break;
		}
	}
	return returnGrid;
}
