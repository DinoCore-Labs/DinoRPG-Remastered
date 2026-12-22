import { DialogEffect, DialogMoneyType } from '@dinorpg/core/models/dialogs/dialogEffect.js';
import { DialogPhaseResponse } from '@dinorpg/core/models/dialogs/dialogResponse.js';
import { RuntimeDialog, RuntimeDialogPhase } from '@dinorpg/core/models/dialogs/dialogRuntime.js';
import { DialogSpecial } from '@dinorpg/core/models/dialogs/dialogSpecial.js';
import { dinozStatusIdByKey } from '@dinorpg/core/models/dinoz/statusKeyMap.js';
import { ItemType } from '@dinorpg/core/models/enums/ItemType.js';
import { Item, itemList } from '@dinorpg/core/models/items/itemList.js';
import { NotificationType } from '@dinorpg/core/models/notif/notifType.js';
import { rewardIdByKey, statTrackingByCollectionKey } from '@dinorpg/core/models/rewards/rewardsKeyMap.js';
import {
	MERGUEZ_CARD_MAX_QUANTITY,
	MERGUEZ_CARD_REWARD_KEY,
	MERGUEZ_DEFAULT_MAX_QUANTITY,
	MERGUEZ_SHOPKEEPER_MAX_QUANTITY,
	SHOPKEEPER_MAX_QUANTITY
} from '@dinorpg/core/models/scenarios/data/merguezScenario.js';
import { Skill, skillList } from '@dinorpg/core/models/skills/skillList.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';

import { Prisma } from '../../../../prisma/index.js';
import { beginClinicSurgery } from '../../Clinic/Service/clinicSurgery.service.js';
import { beginClinicTreatment } from '../../Clinic/Service/clinicTreatment.service.js';
import { addSkillToDinoz } from '../../Dinoz/Controller/addSkillToDinoz.controller.js';
import { startDinozConcentration } from '../../Dinoz/Controller/concentrationDinoz.controller.js';
import { addStatusToDinoz, removeStatusFromDinoz } from '../../Dinoz/Controller/dinozStatus.controller.js';
import { assertNoMtDungeonHealing } from '../../Dungeon/mtDungeonHealingGuard.js';
import {
	getUrmaEdition,
	getUrmaTrackingKey,
	URMA_EGG_PURCHASE_LIMIT
} from '../../Events/Service/easterUrma.service.js';
import { getStPatrickVisit } from '../../Events/Service/stPatrick.service.js';
import { unlockDoubleSkills } from '../../Level/Controller/unlockDoubleSkills.controller.js';
import { unlockDinozMission } from '../../Mission/Controller/mission.progress.js';
import {
	incrementUserScenarioProgression,
	setUserScenarioProgression
} from '../../Scenario/Controller/scenarioProgress.controller.js';
import { incrementUserStat } from '../../Stats/stats.service.js';
import { handleTutorialEventTx, refreshTutorialProgressTx } from '../../Tutorial/Controller/tutorial.controller.js';
import { DialogContext } from './dialog.context.js';

type DialogTransaction = Prisma.TransactionClient;

type ApplyDialogPhaseEffectsParams = {
	context: DialogContext;
	dialog: Pick<RuntimeDialog, 'id' | 'pnj'>;
	phase: Pick<RuntimeDialogPhase, 'id' | 'pnj' | 'special' | 'effects'>;
	applySpecials?: boolean;
	applyEffects?: boolean;
};

type ApplyDialogPhaseEffectsResult = {
	actions: DialogPhaseResponse['actions'];
	pnj: DialogPhaseResponse['pnj'];
};

function getUserItemWhere(userId: string, itemId: number) {
	return {
		itemId_userId: {
			itemId,
			userId
		}
	};
}

function getUserIngredientWhere(userId: string, ingredientId: number) {
	return {
		ingredientId_userId: {
			ingredientId,
			userId
		}
	};
}

function assertPositiveCount(count: number, label: string) {
	if (!Number.isInteger(count) || count <= 0) {
		throw new Error(`${label} must be a positive integer, received "${count}"`);
	}
}

const dialogItemsById = new Map(Object.values(itemList).map(item => [item.itemId, item]));

function getDialogItemMaxQuantity(context: DialogContext, itemId: number) {
	const item = dialogItemsById.get(itemId);
	if (!item) {
		throw new ExpectedError(`Item ${itemId} does not exist`);
	}
	if (item.itemId === Item.GOBLIN_MERGUEZ) {
		const userHasMerguezCard = context.user.collections.has(MERGUEZ_CARD_REWARD_KEY);
		if (userHasMerguezCard) {
			return context.user.shopKeeper
				? MERGUEZ_SHOPKEEPER_MAX_QUANTITY // 150
				: MERGUEZ_CARD_MAX_QUANTITY; // 100
		}
		if (context.user.shopKeeper) {
			return SHOPKEEPER_MAX_QUANTITY; // 30
		}
		return MERGUEZ_DEFAULT_MAX_QUANTITY; // 20
	}
	if (context.user.shopKeeper && item.itemType !== ItemType.MAGICAL) {
		return Math.round(item.maxQuantity * 1.5);
	}
	return item.maxQuantity;
}

async function addUserItem(tx: DialogTransaction, context: DialogContext, itemId: number, count: number) {
	assertPositiveCount(count, 'Item count');
	const currentQuantity = context.user.items.get(itemId) ?? 0;
	const maxQuantity = getDialogItemMaxQuantity(context, itemId);
	const quantityToAdd = Math.min(count, maxQuantity - currentQuantity);
	if (quantityToAdd <= 0) {
		return;
	}
	await tx.userItems.upsert({
		where: getUserItemWhere(context.user.id, itemId),
		create: {
			userId: context.user.id,
			itemId,
			quantity: quantityToAdd
		},
		update: {
			quantity: {
				increment: quantityToAdd
			}
		}
	});
	context.user.items.set(itemId, currentQuantity + quantityToAdd);
}

async function removeUserItem(tx: DialogTransaction, context: DialogContext, itemId: number, count: number) {
	assertPositiveCount(count, 'Item count');
	const consumed = await tx.userItems.updateMany({
		where: {
			userId: context.user.id,
			itemId,
			quantity: {
				gte: count
			}
		},
		data: {
			quantity: {
				decrement: count
			}
		}
	});
	if (consumed.count !== 1) {
		throw new ExpectedError('notEnoughItems');
	}
	const updated = await tx.userItems.findUnique({
		where: getUserItemWhere(context.user.id, itemId),
		select: {
			quantity: true
		}
	});
	const remainingQuantity = updated?.quantity ?? 0;
	if (remainingQuantity === 0) {
		await tx.userItems.deleteMany({
			where: {
				userId: context.user.id,
				itemId,
				quantity: 0
			}
		});
		context.user.items.delete(itemId);
		return;
	}
	context.user.items.set(itemId, remainingQuantity);
}

async function addUserIngredient(tx: DialogTransaction, userId: string, ingredientId: number, count: number) {
	assertPositiveCount(count, 'Ingredient count');
	await tx.userIngredients.upsert({
		where: getUserIngredientWhere(userId, ingredientId),
		create: {
			userId,
			ingredientId,
			quantity: count
		},
		update: {
			quantity: {
				increment: count
			}
		}
	});
}

async function removeUserIngredient(
	tx: DialogTransaction,
	context: DialogContext,
	ingredientId: number,
	count: number
) {
	assertPositiveCount(count, 'Ingredient count');
	const consumed = await tx.userIngredients.updateMany({
		where: {
			userId: context.user.id,
			ingredientId,
			quantity: {
				gte: count
			}
		},
		data: {
			quantity: {
				decrement: count
			}
		}
	});
	if (consumed.count !== 1) {
		throw new ExpectedError('notEnoughIngredients');
	}
	const updated = await tx.userIngredients.findUnique({
		where: getUserIngredientWhere(context.user.id, ingredientId),
		select: {
			quantity: true
		}
	});
	const remainingQuantity = updated?.quantity ?? 0;
	if (remainingQuantity === 0) {
		await tx.userIngredients.deleteMany({
			where: {
				userId: context.user.id,
				ingredientId,
				quantity: 0
			}
		});
		context.user.ingredients.delete(ingredientId);
		return;
	}
	context.user.ingredients.set(ingredientId, remainingQuantity);
}

async function addUserMoney(tx: DialogTransaction, context: DialogContext, moneyType: DialogMoneyType, amount: number) {
	assertPositiveCount(amount, 'Money amount');
	await tx.userWallet.upsert({
		where: {
			userId_type: {
				userId: context.user.id,
				type: moneyType
			}
		},
		create: {
			userId: context.user.id,
			type: moneyType,
			amount
		},
		update: {
			amount: {
				increment: amount
			}
		}
	});
	if (moneyType === 'GOLD') {
		context.user.gold += amount;
	}
}

async function removeUserGold(tx: DialogTransaction, context: DialogContext, amount: number) {
	assertPositiveCount(amount, 'Gold amount');
	const consumed = await tx.userWallet.updateMany({
		where: {
			userId: context.user.id,
			type: 'GOLD',
			amount: {
				gte: amount
			}
		},
		data: {
			amount: {
				decrement: amount
			}
		}
	});
	if (consumed.count !== 1) {
		throw new ExpectedError('notEnoughGold');
	}
	const wallet = await tx.userWallet.findUniqueOrThrow({
		where: {
			userId_type: {
				userId: context.user.id,
				type: 'GOLD'
			}
		},
		select: {
			amount: true
		}
	});
	context.user.gold = wallet.amount;
}

async function healDinoz(tx: DialogTransaction, context: DialogContext, amount: number) {
	if (!Number.isInteger(amount)) {
		throw new Error(`Heal amount must be an integer, received "${amount}"`);
	}
	if (amount > 0) await assertNoMtDungeonHealing(context.user.id, context.dinoz.id, tx);
	const nextLife = Math.max(0, Math.min(context.dinoz.maxLife, context.dinoz.life + amount));

	await tx.dinoz.update({
		where: { id: context.dinoz.id },
		data: {
			life: nextLife
		}
	});
}

function pickRandomItemId(itemIds: number[]): number {
	if (itemIds.length === 0) {
		throw new Error('giveRandomItem requires at least one item id');
	}
	const index = Math.floor(Math.random() * itemIds.length);
	return itemIds[index]!;
}

function getUserRewardWhere(userId: string, rewardId: number) {
	return {
		rewardId_userId: {
			rewardId,
			userId
		}
	};
}

function getDialogRewardId(collectionKey: string): number {
	const rewardId = rewardIdByKey[collectionKey];
	if (!rewardId) {
		throw new Error(`Unknown dialog collection key "${collectionKey}"`);
	}
	return rewardId;
}

type AddUserCollectionResult = {
	rewardId: number;
	created: boolean;
};

async function addUserCollection(
	tx: DialogTransaction,
	userId: string,
	collectionKey: string
): Promise<AddUserCollectionResult> {
	const rewardId = getDialogRewardId(collectionKey);
	const result = await tx.userRewards.createMany({
		data: [
			{
				userId,
				rewardId
			}
		],
		skipDuplicates: true
	});
	return {
		rewardId,
		created: result.count === 1
	};
}

async function removeUserCollection(tx: DialogTransaction, context: DialogContext, collectionKey: string) {
	const rewardId = getDialogRewardId(collectionKey);
	if (!context.user.collections.has(collectionKey)) {
		throw new ExpectedError('collectionNotOwnedByUser', {
			params: {
				collectionKey,
				userId: context.user.id
			}
		});
	}
	await tx.userRewards.delete({
		where: getUserRewardWhere(context.user.id, rewardId)
	});
}

function getDialogStatusId(statusKey: string): number {
	const statusId = dinozStatusIdByKey[statusKey];
	if (!statusId) {
		throw new Error(`Unknown dialog status key "${statusKey}"`);
	}
	return statusId;
}

function notImplemented(message: string): never {
	throw new Error(message);
}

function resolvePhasePnj(
	dialog: Pick<RuntimeDialog, 'id' | 'pnj'>,
	phase: Pick<RuntimeDialogPhase, 'id' | 'pnj'>
): DialogPhaseResponse['pnj'] {
	const pnj = phase.pnj ?? dialog.pnj;
	if (!pnj) {
		throw new Error(`Missing PNJ for phase "${phase.id}" in dialog "${dialog.id}"`);
	}
	return pnj;
}

async function moveDialogDinoz(tx: DialogTransaction, context: DialogContext, places: readonly number[], all: boolean) {
	if (places.length === 0) {
		throw new Error('moveRandom requires at least one place');
	}
	const placeId = places[Math.floor(Math.random() * places.length)];
	if (placeId === undefined) {
		throw new Error('Unable to resolve dialog destination');
	}
	if (!all) {
		await tx.dinoz.update({
			where: {
				id: context.dinoz.id
			},
			data: {
				placeId
			}
		});
		return;
	}
	/*
	 * moveAll historique :
	 *
	 * - si le Dinoz sélectionné est meneur :
	 *   on déplace le meneur + ses suiveurs ;
	 *
	 * - si le Dinoz sélectionné est suiveur :
	 *   on retrouve son meneur et on déplace tout le groupe.
	 */
	const selectedDinoz = await tx.dinoz.findUnique({
		where: {
			id: context.dinoz.id
		},
		select: {
			leaderId: true
		}
	});
	if (!selectedDinoz) {
		throw new ExpectedError('dinozNotFound', {
			params: {
				dinozId: context.dinoz.id
			}
		});
	}
	const leaderId = selectedDinoz.leaderId ?? context.dinoz.id;
	await tx.dinoz.updateMany({
		where: {
			userId: context.user.id,
			OR: [
				{
					id: leaderId
				},
				{
					leaderId
				}
			]
		},
		data: {
			placeId
		}
	});
}

async function claimStPatrickGift(tx: DialogTransaction, context: DialogContext, dialogId: string): Promise<void> {
	const current = getStPatrickVisit(context.now);
	if (!current || current.dialogId !== dialogId || current.visit.place !== context.dinoz.placeId) {
		throw new ExpectedError('dialogNotAvailable');
	}
	const userId = context.user.id;
	// Une seule récupération par joueur, par journée et par édition.
	const claim = await tx.userEventTracking.createMany({
		data: [
			{
				...current.tracking,
				userId,
				total: 1,
				daily: 1
			}
		],
		skipDuplicates: true
	});
	if (!claim.count) {
		throw new ExpectedError('dialogNotAvailable', {
			statusCode: 409
		});
	}
	const { visit } = current;
	// Récompense sous forme d'ingrédient.
	if ('ingredient' in visit) {
		await addUserIngredient(tx, userId, visit.ingredient, visit.count);

		return;
	}
	// Motion Twin : nocheck="1"
	// Le cadeau est intégralement attribué même si
	// la quantité maximale de l'objet est atteinte.
	await tx.userItems.upsert({
		where: getUserItemWhere(userId, visit.item),
		create: {
			userId,
			itemId: visit.item,
			quantity: visit.count
		},
		update: {
			quantity: {
				increment: visit.count
			}
		}
	});
}

async function buyUrmaEggs(tx: DialogTransaction, context: DialogContext, count: 1 | 10): Promise<void> {
	const price = count * 1000;
	const edition = getUrmaEdition(context.now);
	const eventId = getUrmaTrackingKey(edition);
	const tracking = await tx.userEventTracking.findUnique({
		where: {
			eventId_edition_userId: {
				eventId,
				edition: edition,
				userId: context.user.id
			}
		},
		select: {
			total: true
		}
	});
	const purchased = tracking?.total ?? 0;
	if (purchased + count > URMA_EGG_PURCHASE_LIMIT) {
		throw new ExpectedError('urmaEggPurchaseLimit');
	}
	await removeUserGold(tx, context, price);
	await addUserItem(tx, context, itemList[Item.EASTER_EGG].itemId, count);
	await tx.userEventTracking.upsert({
		where: {
			eventId_edition_userId: {
				eventId,
				edition: edition,
				userId: context.user.id
			}
		},
		create: {
			eventId,
			edition: edition,
			userId: context.user.id,
			daily: count,
			total: count
		},
		update: {
			daily: {
				increment: count
			},
			total: {
				increment: count
			}
		}
	});
	context.user.userVars.set('paques', purchased + count);
}

async function addUserTag(tx: DialogTransaction, context: DialogContext, tag: string): Promise<void> {
	await tx.userTag.createMany({
		data: [
			{
				userId: context.user.id,
				tag
			}
		],
		skipDuplicates: true
	});
	context.user.tags.add(tag);
}

async function removeUserTag(tx: DialogTransaction, context: DialogContext, tag: string): Promise<void> {
	await tx.userTag.deleteMany({
		where: {
			userId: context.user.id,
			tag
		}
	});
	context.user.tags.delete(tag);
}

async function applyDialogEffect(
	tx: DialogTransaction,
	context: DialogContext,
	dialogId: string,
	phaseId: string,
	effect: DialogEffect,
	actions: DialogPhaseResponse['actions']
) {
	switch (effect.type) {
		case 'scenario':
			await setUserScenarioProgression(tx, {
				userId: context.user.id,
				scenarioKey: effect.scenario,
				progression: effect.phase
			});
			return;
		case 'scenarioDelta':
			await incrementUserScenarioProgression(tx, {
				userId: context.user.id,
				scenarioKey: effect.scenario,
				delta: effect.delta
			});
			return;
		case 'tutorialEvent':
			await handleTutorialEventTx(tx, {
				userId: context.user.id,
				dinozId: context.dinoz.id,
				event: effect.event
			});
			return;
		case 'tutorialRefresh':
			await refreshTutorialProgressTx(tx, {
				userId: context.user.id,
				dinozId: context.dinoz.id
			});
			return;
		case 'giveItem':
			await addUserItem(tx, context, effect.itemId, effect.count);
			return;
		case 'giveIngredient':
			await addUserIngredient(tx, context.user.id, effect.ingredientId, effect.count);
			return;
		case 'giveMoney':
			await addUserMoney(tx, context, effect.moneyType, effect.amount);
			return;
		case 'giveRandomItem': {
			const itemId = pickRandomItemId(effect.itemIds);
			await addUserItem(tx, context, itemId, 1);
			const isSphere = [
				Item.FIRE_SPHERE,
				Item.WOOD_SPHERE,
				Item.WATER_SPHERE,
				Item.LIGHTNING_SPHERE,
				Item.AIR_SPHERE
			].includes(itemId as Item);
			if (isSphere) {
				await tx.notification.create({
					data: {
						userId: context.user.id,
						type: NotificationType.ELEMENTAL_MASTER_SPHERE,
						content: { itemId }
					}
				});
				actions.elementalMasterSphere = { itemId };
			}
			return;
		}
		case 'clinicSurgery':
			await beginClinicSurgery(tx, context.user.id, context.dinoz.id, context.now);
			return;
		case 'clinicTreatment':
			await beginClinicTreatment(tx, context.user.id, context.dinoz.id);
			return;
		case 'heal':
			await healDinoz(tx, context, effect.amount);
			return;
		case 'url':
			actions.url = effect.url;
			return;
		case 'effect': {
			await addStatusToDinoz(context.dinoz.id, getDialogStatusId(effect.effect), tx);
			return;
		}
		case 'noEffect':
			await removeStatusFromDinoz(context.dinoz.id, getDialogStatusId(effect.effect), tx);
			return;
		case 'collection': {
			const result = await addUserCollection(tx, context.user.id, effect.collection);
			if (result.created) {
				const statTracking = statTrackingByCollectionKey[effect.collection];
				if (statTracking !== undefined) {
					await incrementUserStat(statTracking, context.user.id, 1, tx);
				}
			}
			return;
		}
		case 'removeCollection':
			await removeUserCollection(tx, context, effect.collection);
			return;
		case 'unlockMission':
			await unlockDinozMission(tx, {
				dinozId: context.dinoz.id,
				missionKey: effect.mission
			});
			return;
		case 'skill':
			await addSkillToDinoz(context.dinoz.id, effect.skillid, true, tx);
			if (effect.skillid === skillList[Skill.COMPETENCE_DOUBLE].id) {
				await unlockDoubleSkills(context.dinoz.id, tx);
			}
			return;
		case 'startConcentration':
			await startDinozConcentration(tx, context.user.id, context.dinoz.id);
			return;
		case 'moveRandom':
			await moveDialogDinoz(tx, context, effect.places, effect.all);
			return;
		case 'tag':
			await addUserTag(tx, context, effect.name);
			return;
		case 'removeTag':
			await removeUserTag(tx, context, effect.name);
			return;
		case 'friend':
		case 'dialect':
		case 'gameVar':
		case 'userVar':
			notImplemented(
				`Dialog effect "${effect.type}" is not implemented yet in phase "${phaseId}" of dialog "${dialogId}"`
			);
	}
}

async function applyDialogSpecial(
	tx: DialogTransaction,
	context: DialogContext,
	dialogId: string,
	phaseId: string,
	special: DialogSpecial,
	actions: DialogPhaseResponse['actions']
) {
	switch (special.type) {
		case 'useItem':
			await removeUserItem(tx, context, special.itemId, special.count);
			return;
		case 'useIngredient':
			await removeUserIngredient(tx, context, special.ingredientId, special.count);
			return;
		case 'useGold':
			await removeUserGold(tx, context, special.amount);
			return;
		case 'startFight':
		case 'fight':
		case 'fightGroup':
			actions.startFight = phaseId;
			return;
		case 'popup':
			actions.popup = true;
			return;
		case 'status':
			actions.statusKey = special.status;
			return;
		case 'missions':
			actions.missionsGroup = special.group;
			return;
		case 'stPatrickGift':
			await claimStPatrickGift(tx, context, dialogId);
			return;
		case 'buyUrmaEggs':
			await buyUrmaEggs(tx, context, special.count);
			return;
		case 'none':
			return;
		default: {
			const exhaustiveCheck: never = special;
			return exhaustiveCheck;
		}
	}
}

export async function applyDialogPhaseEffects(
	tx: DialogTransaction,
	params: ApplyDialogPhaseEffectsParams
): Promise<ApplyDialogPhaseEffectsResult> {
	const actions: DialogPhaseResponse['actions'] = {};
	if (params.applySpecials !== false) {
		for (const special of params.phase.special) {
			await applyDialogSpecial(tx, params.context, params.dialog.id, params.phase.id, special, actions);
		}
	}
	if (params.applyEffects !== false) {
		for (const effect of params.phase.effects) {
			await applyDialogEffect(tx, params.context, params.dialog.id, params.phase.id, effect, actions);
		}
	}
	return {
		actions,
		pnj: resolvePhasePnj(params.dialog, params.phase)
	};
}
