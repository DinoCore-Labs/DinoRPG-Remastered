import { raceList } from '@dinorpg/core/models/dinoz/raceList.js';
import { DinozStatusId } from '@dinorpg/core/models/dinoz/statusList.js';
import { ItemEffect } from '@dinorpg/core/models/enums/ItemEffect.js';
import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import { RaceEnum } from '@dinorpg/core/models/enums/Race.js';
import { StatTracking } from '@dinorpg/core/models/enums/StatsTracking.js';
import { URMA_EGG_REWARDS, URMA_EGG_TOTAL_WEIGHT } from '@dinorpg/core/models/events/easter/urmaEggRewards.js';
import { ItemFeedBack, SpecialItemResult, UseItemResult } from '@dinorpg/core/models/items/itemFeedback.js';
import { ItemFiche } from '@dinorpg/core/models/items/itemFiche.js';
import { Item, itemList } from '@dinorpg/core/models/items/itemList.js';
import { SWAMP_FLOODED_DAYS } from '@dinorpg/core/models/place/placeListv2.js';
import { STAR_SCENARIO_STEPS } from '@dinorpg/core/models/scenarios/data/starScenario.js';
import { SkillDetails } from '@dinorpg/core/models/skills/skillDetails.js';
import { skillList } from '@dinorpg/core/models/skills/skillList.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import { FastifyReply, FastifyRequest } from 'fastify';

import {
	Dinoz,
	DinozSkills,
	DinozSkillsUnlockable,
	DinozState,
	DinozStatus,
	GameLogType,
	User,
	UserItems
} from '../../../../prisma/index.js';
import gameConfig from '../../config/game.config.js';
import { addMultipleSkillToDinoz } from '../../Dinoz/Controller/addMultipleSkill.controller.js';
import { addSkillToDinoz } from '../../Dinoz/Controller/addSkillToDinoz.controller.js';
import { createDinoz } from '../../Dinoz/Controller/createDinoz.controller.js';
import { removeStatusFromDinoz } from '../../Dinoz/Controller/dinozStatus.controller.js';
import { getActiveDinoz } from '../../Dinoz/Controller/getActiveDinoz.js';
import { getDinozFicheItemRequest } from '../../Dinoz/Controller/getDinozFicheItem.controller.js';
import { updateDinoz } from '../../Dinoz/Controller/updateDinoz.controller.js';
import { assertNoMtDungeonHealing } from '../../Dungeon/mtDungeonHealingGuard.js';
import { safeCreateGameLog } from '../../Gamelog/Controller/gamelog.controller.js';
import { applySkillEffect } from '../../Level/Controller/applySkillEffect.controller.js';
import { prisma } from '../../prisma.js';
import { updateDinozCount } from '../../Ranking/Controller/updateDinozCount.js';
import { updatePoints } from '../../Ranking/Controller/updatePoints.js';
import { advanceStarScenarioWithRewardTx } from '../../Scenario/Controller/starScenario.controller.js';
import { incrementUserStat } from '../../Stats/stats.service.js';
import { refreshTutorialProgress } from '../../Tutorial/Controller/tutorial.controller.js';
import { addMoney, addTreasureTicketTx } from '../../User/Controller/money.controller.js';
import { withUserGameplayLock } from '../../utils/database/userGameplayLock.js';
import { toDinozFiche, UserForDinozFiche } from '../../utils/dinoz/dinozFiche.mapper.js';
import { generateDinozDisplay, getLetter, getRandomLetter, getRandomNumber } from '../../utils/dinoz/displayDinoz.js';
import { initializeDinoz } from '../../utils/dinoz/initializeDinoz.js';
import { learnNextSphereSkill, useRice } from '../../utils/dinoz/level.mapper.js';
import { boxOpening } from '../../utils/gather/boxOpening.js';
import { addItemToInventory } from '../Controller/addItem.controller.js';
import { removeItem } from '../Controller/removeItem.controller.js';

type Params = {
	dinozId: string;
	itemId: string;
};

export async function useItemUnlocked(
	req: FastifyRequest<{ Params: Params }>,
	_reply: FastifyReply
): Promise<UseItemResult> {
	const authed = req.user;
	const dinozId = +req.params.dinozId;
	const itemId = +req.params.itemId;
	const dinoz = await getDinozFicheItemRequest(dinozId);
	const dayOfWeek = new Date().getDay();
	if (!dinoz || !dinoz.user) {
		throw new ExpectedError(`Player ${dinozId} doesn't exist.`, { statusCode: 404 });
	}
	if (dinoz.user.id !== authed.id) {
		throw new ExpectedError(`Dinoz ${dinozId} doesn't belong to player.`, { statusCode: 403 });
	}
	if (dinoz.state === DinozState.clinic) {
		throw new ExpectedError('clinic.treatmentInProgress', { statusCode: 409 });
	}
	const item = Object.values(itemList).find(i => i.itemId === itemId);
	if (!item) {
		throw new ExpectedError('itemNotFound', {
			statusCode: 404
		});
	}
	const itemData = dinoz.user.items.find(i => i.itemId === itemId);
	if (!itemData || itemData.quantity <= 0) {
		throw new ExpectedError('notEnoughItems');
	}
	// Includes special Pampleboum healing; never consume an item before denying.
	if (
		item.effect?.category === ItemEffect.HEAL ||
		item.effect?.category === ItemEffect.RESURRECT ||
		(item.effect?.category === ItemEffect.SPECIAL && item.effect.value === 'pampleboum')
	)
		await assertNoMtDungeonHealing(
			authed.id,
			dinoz.id,
			prisma,
			item.effect?.category === ItemEffect.HEAL ||
				(item.effect?.category === ItemEffect.SPECIAL && item.effect.value === 'pampleboum')
		);
	const effects: ItemFeedBack[] = [];
	let createdDinoz: UseItemResult['createdDinoz'];
	let shouldRefreshTutorial = false;
	switch (item.effect?.category) {
		case ItemEffect.ACTION: {
			await updateDinoz(dinoz.id, { fight: true, gather: true });
			effects.push({ category: ItemEffect.ACTION, value: 1 });
			break;
		}
		case ItemEffect.HEAL: {
			const initialLife = dinoz.life;
			await updateDinoz(dinoz.id, heal(dinoz, item.effect.value * (dinoz.user.cooker ? 1.1 : 1)));
			const refreshed = await getDinozFicheItemRequest(dinozId);
			const newLife = refreshed?.life ?? initialLife;
			const lifeHealed = Math.max(0, newLife - initialLife);
			effects.push({ category: ItemEffect.HEAL, value: lifeHealed });
			if (
				item.itemId === Item.MEAT_PIE &&
				dinoz.placeId === PlaceEnum.MARAIS_COLLANT &&
				SWAMP_FLOODED_DAYS.includes(dayOfWeek)
			) {
				const progressed = await prisma.$transaction(tx =>
					advanceStarScenarioWithRewardTx(tx, {
						userId: dinoz.user!.id,
						expectedProgression: STAR_SCENARIO_STEPS.MEAT_PIE,
						nextProgression: STAR_SCENARIO_STEPS.DIG
					})
				);
				if (progressed) {
					effects.push({
						category: ItemEffect.QUEST,
						value: 'scenarios.star.texts.eatStarFound'
					});
				}
			}
			await incrementUserStat(StatTracking.HEAL_PV, dinoz.user.id, lifeHealed);
			shouldRefreshTutorial = lifeHealed > 0;
			break;
		}
		case ItemEffect.RESURRECT: {
			await updateDinoz(dinoz.id, resurrect(dinoz));
			effects.push({ category: ItemEffect.RESURRECT });
			await incrementUserStat(StatTracking.DEATHS, dinoz.user.id, 1);
			safeCreateGameLog({
				type: GameLogType.Revive,
				userId: authed.id,
				dinozId,
				userNameSnapshot: authed.name,
				dinozNameSnapshot: dinoz.name,
				metadata: {
					info: 'angel potion used'
				}
			});
			break;
		}
		case ItemEffect.EGG: {
			const result = await hatchEgg(item, authed);
			effects.push({
				category: ItemEffect.EGG,
				value: raceList[result.race].name
			});
			createdDinoz = result.dinoz;
			break;
		}
		case ItemEffect.SPHERE: {
			const skillToLearn = learnNextSphereSkill(dinoz, item.effect.value);
			const skill = Object.values(skillList).find(s => s.id === skillToLearn);
			if (!skill) {
				throw new ExpectedError(`Skill ${skillToLearn} doesn't exist.`, { statusCode: 404 });
			}
			const result = await applySkillEffect(dinoz, skill, dinoz.user.id);
			await addSkillToDinoz(dinozId, skillToLearn);
			effects.push({ category: ItemEffect.SPHERE, value: skill.name });

			if (result?.transeNocturneElements) {
				const el = result.transeNocturneElements;
				const parts: string[] = [];
				if (el.fire > 0) parts.push(`${el.fire} :fire:`);
				if (el.wood > 0) parts.push(`${el.wood} :wood:`);
				if (el.water > 0) parts.push(`${el.water} :water:`);
				if (el.lightning > 0) parts.push(`${el.lightning} :lightning:`);
				if (el.air > 0) parts.push(`${el.air} :air:`);
				if (parts.length > 0) {
					effects.push({
						category: ItemEffect.TRANSE_NOCTURNE,
						value: parts.join(' | ')
					});
				}
			}
			break;
		}
		case ItemEffect.GOLD: {
			await addMoney(dinoz.user.id, item.effect.value);
			effects.push({ category: ItemEffect.GOLD, value: item.effect.value });
			break;
		}
		case ItemEffect.SPECIAL: {
			const result = await useSpecialItem(dinoz, item);
			if (result?.specialEffect) {
				effects.push(result.specialEffect);
			}
			if (result?.extraEffects?.length) {
				effects.push(...result.extraEffects);
			}
			break;
		}
		default:
			throw new ExpectedError('Unsupported item effect', { statusCode: 400 });
	}
	// Boxes are already consumed within their reward transaction.
	if (item.effect?.category !== ItemEffect.SPECIAL || item.effect.value !== 'box') {
		await removeItem(dinoz.user.id, itemData.itemId, 1);
	}
	await incrementUserStat(StatTracking.ITEM_USED, dinoz.user.id, 1);
	/*
	 * Un soin effectif peut valider l'objectif "burger".
	 *
	 * HEAL_PV contient déjà le nombre de PV réellement
	 * restaurés, exactement ce qu'attend :
	 *
	 * uvar(healpv, 1+)
	 */
	if (shouldRefreshTutorial) {
		await refreshTutorialProgress({
			userId: dinoz.user.id,
			dinozId: dinoz.id
		});
	}
	return {
		effects,
		createdDinoz
	};
}

export async function useItemHandler(
	req: FastifyRequest<{
		Params: Params;
	}>,
	reply: FastifyReply
): Promise<UseItemResult> {
	return withUserGameplayLock(req.user.id, () => useItemUnlocked(req, reply));
}

async function hatchEgg(item: ItemFiche, authed: Pick<User, 'id'>) {
	if (!item || !item.effect || item.effect.category != ItemEffect.EGG) {
		throw new ExpectedError('Missing item, egg effect or item is not an egg');
	}
	let race = item.effect.race;
	const dinozActive = await getActiveDinoz(authed.id);
	const player = dinozActive[0].user;
	if (!player) {
		throw new ExpectedError(`Player missing`);
	}
	if (dinozActive.length > 0) {
		const maxDinoz = gameConfig.dinoz.maxQuantity + (player.leader ? 3 : 0) + (player.messie ? 3 : 0);
		if (dinozActive.length >= maxDinoz) {
			throw new ExpectedError('tooManyActiveDinoz');
		}
	}
	let randomDisplay = '0';
	switch (item.itemId) {
		case itemList[Item.MOUEFFE_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '1', '0');
			break;
		case itemList[Item.PIGMOU_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], getRandomNumber(0, 5) === 0 ? '1' : '0', '1', '0');
			break;
		case itemList[Item.WINKS_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '1', '0');
			break;
		case itemList[Item.PLANAILLE_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '1', '0');
			break;
		case itemList[Item.CASTIVORE_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', getLetter(1 + getRandomNumber(0, 2)), '0');
			break;
		case itemList[Item.ROCKY_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '0', '0');
			break;
		case itemList[Item.PTEROZ_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '1', '0');
			break;
		case itemList[Item.NUAGOZ_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '0', '0');
			break;
		case itemList[Item.SIRAIN_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], getRandomNumber(0, 5) === 0 ? '1' : '0', '1', '0');
			break;
		case itemList[Item.HIPPOCLAMP_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '1', '0');
			break;
		case itemList[Item.GORILLOZ_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '1', '0');
			break;
		case itemList[Item.WANWAN_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '1', '0');
			break;
		case itemList[Item.WANWAN_BABY_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '2', '1', '0');
			break;
		case itemList[Item.SANTAZ_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '1', '0');
			break;
		case itemList[Item.FEROSS_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '1', '0');
			break;
		case itemList[Item.FEROSS_EGG_CHRISTMAS].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '2', '2', '0');
			break;
		case itemList[Item.RARE_KABUKI_EGG].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], getRandomNumber(0, 5) === 0 ? '1' : '0', '1', '0');
			break;
		case itemList[Item.RARE_MAHAMUTI_EGG].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '1', '0');
			break;
		case itemList[Item.SOUFFLET_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '1', '0');
			break;
		case itemList[Item.TOUFUFU_BABY_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '0', '1', '0');
			break;
		case itemList[Item.QUETZU_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '1', '0');
			break;
		case itemList[Item.SMOG_EGG].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], getRandomNumber(0, 2) === 0 ? '1' : '0', '0', '0');
			break;
		case itemList[Item.SMOG_EGG_RARE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '0', '2', '0');
			break;
		case itemList[Item.SMOG_EGG_ANNIVERSARY].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '0', '2', '0');
			break;
		case itemList[Item.SMOG_EGG_CHRISTMAS_BLUE].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '1', '0');
			break;
		case itemList[Item.SMOG_EGG_CHRISTMAS_GREEN].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '3', '0');
			break;
		case itemList[Item.TRICERAGNON_EGG_BABY].itemId:
			randomDisplay = generateDinozDisplay(raceList[race], '1', '1', '0');
			break;
		case itemList[Item.CHRISTMAS_EGG].itemId:
			if (getRandomNumber(0, 10) === 0) {
				race = RaceEnum.TRICERAGNON;
				randomDisplay = generateDinozDisplay(raceList[race], '0', '0', '0');
			} else {
				race = RaceEnum.SANTAZ;
				randomDisplay = generateDinozDisplay(raceList[race], '0', getRandomLetter('1'), '0');
			}
			break;
		default:
			randomDisplay = generateDinozDisplay(raceList[race], '0', '0', '0');
			break;
	}
	const dinozCreated = await createDinoz(initializeDinoz(raceList[race], authed.id, randomDisplay));
	const skillsToAdd: SkillDetails[] = Object.values(skillList).filter(
		skill => skill.raceId?.some(raceId => raceId === raceList[race].raceId) && skill.isBaseSkill
	);
	await addMultipleSkillToDinoz(
		dinozCreated.id,
		skillsToAdd.map(skill => skill.id)
	);
	await updateDinozCount(authed.id, 1);
	await updatePoints(authed.id, 1);
	const newDinoz: UserForDinozFiche = {
		id: authed.id,
		engineer: false,
		items: [],
		rewards: [],
		ranking: null,
		dinoz: [
			{
				...dinozCreated,
				status: [],
				skills: [],
				missions: [],
				items: [],
				followers: []
			}
		]
	};
	const createdDinoz = toDinozFiche(newDinoz, dinozCreated.id);
	return {
		race,
		dinoz: createdDinoz
	};
}

function drawUrmaEggReward(): Item {
	if (URMA_EGG_TOTAL_WEIGHT <= 0) {
		throw new Error('Urma egg reward pool has an invalid total weight.');
	}
	const roll = Math.floor(Math.random() * URMA_EGG_TOTAL_WEIGHT);
	let cumulativeWeight = 0;
	for (const reward of URMA_EGG_REWARDS) {
		cumulativeWeight += reward.weight;
		if (roll < cumulativeWeight) {
			return reward.item;
		}
	}
	/*
	 * This should never happen as long as URMA_EGG_TOTAL_WEIGHT
	 * matches the sum of all configured weights.
	 */
	throw new Error('Unable to draw an Urma egg reward.');
}

function canAddItemToInventory(
	user: {
		shopKeeper: boolean;
		items: Pick<UserItems, 'itemId' | 'quantity'>[];
	},
	item: Item
): boolean {
	const itemFiche = itemList[item];
	const inventoryItem = user.items.find(entry => entry.itemId === itemFiche.itemId);
	const maxQuantity = user.shopKeeper ? Math.round(itemFiche.maxQuantity * 1.5) : itemFiche.maxQuantity;
	return !inventoryItem || inventoryItem.quantity < maxQuantity;
}

async function useSpecialItem(
	dinoz: Pick<Dinoz, 'id' | 'life' | 'maxLife' | 'level' | 'raceId'> & {
		status: Pick<DinozStatus, 'statusId'>[];
		skills: Pick<DinozSkills, 'skillId'>[];
		unlockableSkills: Pick<DinozSkillsUnlockable, 'skillId'>[];
		user:
			| (Pick<User, 'id' | 'cooker' | 'shopKeeper'> & {
					items: Pick<UserItems, 'itemId' | 'quantity'>[];
			  })
			| null;
	},
	item: ItemFiche
): Promise<SpecialItemResult | undefined> {
	if (!dinoz.user) {
		throw new ExpectedError(`Dinoz ${dinoz.id} doesn't belong to a player.`);
	}
	if (item.effect?.category !== ItemEffect.SPECIAL) return;
	switch (item.effect.value) {
		case 'ointment':
			if (!dinoz.status.some(status => status.statusId === DinozStatusId.CURSED)) {
				throw new ExpectedError(`NotCursed`, { params: { id: dinoz.user } });
			}
			await removeStatusFromDinoz(dinoz.id, DinozStatusId.CURSED);
			return {
				specialEffect: {
					category: ItemEffect.SPECIAL,
					value: item.name.toLowerCase(),
					effect: 'ointment',
					quantity: 1
				}
			};
		case 'rice':
			await useRice(dinoz);
			return {
				specialEffect: {
					category: ItemEffect.SPECIAL,
					value: item.name.toLowerCase(),
					effect: 'rice',
					quantity: 1
				}
			};
		case 'pampleboum': {
			const initialLife = dinoz.life;
			const healed = heal(dinoz, 15 * (dinoz.user.cooker ? 1.1 : 1));
			const lifeHealed = Math.max(0, healed.life - initialLife);
			await updateDinoz(dinoz.id, healed);
			const pamp = dinoz.user.items.find(entry => entry.itemId === itemList[Item.PAMPLEBOUM_PIT].itemId);
			if (!pamp) {
				await addItemToInventory(dinoz.user.id, itemList[Item.PAMPLEBOUM_PIT].itemId, 1);
			} else if (
				pamp.quantity <
				(dinoz.user.shopKeeper
					? Math.round(1.5 * itemList[Item.PAMPLEBOUM_PIT].maxQuantity)
					: itemList[Item.PAMPLEBOUM_PIT].maxQuantity)
			) {
				await addItemToInventory(dinoz.user.id, itemList[Item.PAMPLEBOUM_PIT].itemId, 1);
			}
			await incrementUserStat(StatTracking.HEAL_PV, dinoz.user.id, lifeHealed);
			return {
				specialEffect: {
					category: ItemEffect.SPECIAL,
					value: item.name.toLowerCase(),
					effect: 'pampleboum',
					quantity: 1
				},
				extraEffects: [{ category: ItemEffect.HEAL, value: lifeHealed }]
			};
		}
		case 'box': {
			const userId = dinoz.user.id;
			const reward = boxOpening(item);
			return prisma.$transaction(async tx => {
				// Consume the box only if it is still available.
				const consumed = await tx.userItems.updateMany({
					where: {
						userId,
						itemId: item.itemId,
						quantity: {
							gte: 1
						}
					},
					data: {
						quantity: {
							decrement: 1
						}
					}
				});
				if (consumed.count !== 1) {
					throw new ExpectedError('notEnoughItems');
				}
				// Remove empty inventory entries.
				await tx.userItems.deleteMany({
					where: {
						userId,
						itemId: item.itemId,
						quantity: 0
					}
				});
				let rewardName: string;
				if ('item' in reward) {
					// Standard inventory reward.
					await tx.userItems.upsert({
						where: {
							itemId_userId: {
								userId,
								itemId: reward.item.itemId
							}
						},
						create: {
							userId,
							itemId: reward.item.itemId,
							quantity: reward.quantity
						},
						update: {
							quantity: {
								increment: reward.quantity
							}
						}
					});
					rewardName = reward.item.name.toLowerCase();
				} else {
					// Treasure tickets go directly to the wallet.
					await addTreasureTicketTx(tx, userId, reward.quantity);
					rewardName = 'treasure_ticket';
				}
				return {
					specialEffect: {
						category: ItemEffect.SPECIAL,
						value: item.name.toLowerCase(),
						effect: rewardName,
						quantity: reward.quantity
					}
				};
			});
		}
		case 'urma_egg': {
			const rewardItem = drawUrmaEggReward();
			const rewardFiche = itemList[rewardItem];
			const canReceiveReward = canAddItemToInventory(dinoz.user, rewardItem);
			if (canReceiveReward) {
				await addItemToInventory(dinoz.user.id, rewardFiche.itemId, 1);
			}
			return {
				specialEffect: {
					category: ItemEffect.SPECIAL,
					value: item.name.toLowerCase(),
					effect: rewardFiche.name.toLowerCase(),
					quantity: canReceiveReward ? 1 : 0
				}
			};
		}
		default:
			throw new ExpectedError(`Special item with ${item.effect.value} value is not implemented`);
	}
}

export const heal = (
	dinoz: Pick<Dinoz, 'id' | 'life' | 'maxLife'> & {
		user: Pick<User, 'id'> | null;
	},
	lifeToAdd: number
) => {
	const lifeMissing = dinoz.maxLife - dinoz.life; // Calculer la quantité de points de vie manquants
	const lifeHealed = Math.min(lifeToAdd, lifeMissing); // Utiliser le plus petit des deux nombres
	if (lifeHealed === 0) throw new ExpectedError('AlreadyAtMaxHealth', { params: { id: dinoz.user } });
	if (dinoz.life === 0) throw new ExpectedError('DinozIsDead', { params: { id: dinoz.user } });
	dinoz.life += Math.round(lifeHealed);
	return {
		id: dinoz.id,
		life: dinoz.life
	};
};

export const resurrect = (
	dinoz: Pick<Dinoz, 'life' | 'id'> & {
		user: Pick<User, 'id'> | null;
	}
) => {
	if (dinoz.life > 0) {
		throw new ExpectedError('DinozIsDead', { params: { id: dinoz.user } });
	}
	dinoz.life = 1;
	return {
		id: dinoz.id,
		life: dinoz.life
	};
};
