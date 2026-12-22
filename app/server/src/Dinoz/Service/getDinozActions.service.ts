import { defaultConditionKeyMaps } from '@dinorpg/core/models/conditions/defaultConditionKeyMaps.js';
import { Action, ActionFiche, actionList } from '@dinorpg/core/models/dinoz/dinozActions.js';
import { DinozStatusId } from '@dinorpg/core/models/dinoz/statusList.js';
import { MapZone } from '@dinorpg/core/models/enums/MapZone.js';
import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import { ShopType } from '@dinorpg/core/models/enums/ShopType.js';
import { MissionGoal } from '@dinorpg/core/models/missions/missionGoal.js';
import { placeListv2 } from '@dinorpg/core/models/place/placeListv2.js';
import { Reward } from '@dinorpg/core/models/rewards/rewardList.js';
import { DOJO_SCENARIO_KEY, DOJO_SCENARIO_STEPS } from '@dinorpg/core/models/scenarios/data/dojoScenario.js';
import { shopListV2 } from '@dinorpg/core/models/shop/shopListV2.js';
import { Skill } from '@dinorpg/core/models/skills/skillList.js';
import {
	TRAINING_CENTER_MAX_LEVEL,
	TRAINING_CENTER_PLACE,
	TRAINING_CENTER_REQUIRED_STATUS
} from '@dinorpg/core/models/trainingCenter/trainingCenter.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import { actualPlace, getFollowableDinoz } from '@dinorpg/core/utils/dinozUtils.js';

import { Dinoz, DinozConcentrationState, DinozSkills, DinozState, DinozStatus } from '../../../../prisma/index.js';
import gameConfig from '../../config/game.config.js';
import { listAvailableDialogs } from '../../Dialog/Service/dialog.service.js';
import {
	assertMtDungeonEntry,
	getMtDungeonArchive,
	MtDungeonEntryError,
	resolveMtDungeonAtLeaderPlace
} from '../../Dungeon/Service/mtDungeonRuntime.service.js'; // STEP_20P_ORIGINAL_MT_ACTIONS
import { getSpecificSecret } from '../../jobs/controller/getSpecificSecret.js';
import { type DinozMissionState, resolveCurrentMission } from '../../Mission/Service/missionCurrent.service.js';
import { prisma } from '../../prisma.js';
import { buildConditionContext, BuildConditionContextOptions } from '../../utils/conditions/buildConditionContext.js';
import { checkCondition } from '../../utils/conditions/checkCondition.js';
import { canFreezeDinozAction, canStartUnfreezingDinozAction } from '../../utils/dinoz/canFreezeDinozAction.js';
import { canLevelUp, isAlive } from '../../utils/dinoz/dinozFiche.mapper.js';
import { type CompiledGatherData, getCompiledGather } from '../../utils/gather/gather.compiler.js';
import { UserForConditionCheck } from '../../utils/user/userConditionCheck.js';
import { getActiveDinozCount, getUserMaxDinoz } from '../Controller/getActiveDinoz.js';

type GatherEntry = CompiledGatherData;

type FollowableDinozCandidate = Pick<
	Dinoz,
	| 'id'
	| 'placeId'
	| 'leaderId'
	| 'state'
	| 'life'
	| 'nbrUpFire'
	| 'nbrUpWood'
	| 'nbrUpWater'
	| 'nbrUpLightning'
	| 'nbrUpAir'
	| 'raceId'
> & {
	followers: Pick<Dinoz, 'id' | 'fight' | 'remaining' | 'gather' | 'name'>[];
	skills: Pick<DinozSkills, 'skillId' | 'state'>[];
	items: { itemId: number }[];
};

export type AvailableActionsPreloadedContext = {
	activeDinozCount?: number;
	followableDinozCandidates?: FollowableDinozCandidate[];
	itinerantPlaceId?: number;
};

export async function getItinerantPlaceId(): Promise<number> {
	const itinerant = await getSpecificSecret('itinerant');
	if (!itinerant) {
		throw new ExpectedError(`No itinerant merchant place found.`);
	}
	return +itinerant.value;
}

function getPlaceGatherEntries(place: { gathers?: number[] }): GatherEntry[] {
	return (place.gathers ?? []).map(type => getCompiledGather(type));
}

function pushUniqueAction(actions: ActionFiche[], action: ActionFiche) {
	const exists = actions.some(
		existing =>
			existing.name === action.name &&
			existing.imgName === action.imgName &&
			existing.prop === action.prop &&
			existing.forDinoz === action.forDinoz
	);
	if (!exists) {
		actions.push(action);
	}
}

function getGatherActionFiche(gather: GatherEntry): ActionFiche {
	const fiche = actionList[gather.action];
	if (fiche) {
		return fiche;
	}
	return {
		name: gather.action,
		imgName: 'act_gather'
	} as ActionFiche;
}

function getDialogActionFiche(dialog: { id: string; name: string; resumePhaseId?: string }): ActionFiche {
	return {
		...actionList[Action.NPC],
		prop: dialog.id,
		label: dialog.name,
		dialogPhaseId: dialog.resumePhaseId
	};
}

function getMissionActionFiche(goal: MissionGoal, currentPlace: PlaceEnum): ActionFiche | null {
	switch (goal.type) {
		case 'TALK':
			if (goal.place != null && goal.place !== currentPlace) {
				return null;
			}
			return {
				...actionList[Action.MISSION],
				prop: 'mission',
				label: goal.nameKey
			};
		case 'FIGHT':
			return {
				...actionList[Action.MISSION],
				imgName: actionList[Action.FIGHT].imgName,
				prop: 'mission',
				label: 'missions.actions.fight'
			};
		case 'FIGHT_ACTION': {
			const fightAction = goal.fightAction;
			if (fightAction.place != null && fightAction.place !== currentPlace) {
				return null;
			}
			return {
				...actionList[Action.MISSION],
				imgName: actionList[Action.FIGHT].imgName,
				prop: 'mission',
				label: fightAction.nameKey
			};
		}
		case 'USE_ITEM':
		case 'USE_MONEY':
		case 'USE_INGREDIENT':
			if (goal.place !== currentPlace) {
				return null;
			}
			return {
				...actionList[Action.MISSION],
				prop: 'mission',
				label: goal.nameKey
			};
		case 'ACTION':
			if (goal.place != null && goal.place !== currentPlace) {
				return null;
			}
			return {
				...actionList[Action.MISSION],
				prop: 'mission',
				label: goal.nameKey
			};
		case 'VALIDATE':
			if (goal.place !== null && goal.place !== currentPlace) {
				return null;
			}
			//console.log('goal.nameKey', goal.nameKey);
			//console.log(goal.place, currentPlace);
			return {
				...actionList[Action.MISSION],
				prop: 'mission',
				label: 'missions.validate'
			};
		default:
			return null;
	}
}

/**
 * @summary Get available action from dinoz
 */
export async function getAvailableActions(
	dinoz: Pick<
		Dinoz,
		| 'id'
		| 'level'
		| 'experience'
		| 'leaderId'
		| 'fight'
		| 'gather'
		| 'remaining'
		| 'maxLife'
		| 'state'
		| 'placeId'
		| 'life'
		| 'raceId'
	> & {
		followers: Pick<Dinoz, 'id' | 'fight' | 'remaining' | 'gather' | 'name'>[];
		status: Pick<DinozStatus, 'statusId'>[];
		skills: Pick<DinozSkills, 'skillId' | 'state'>[];
		missions: DinozMissionState[];
		items: { itemId: number }[];
		tournament?: { levelLimit: number } | null;
	},
	user: UserForConditionCheck,
	conditionOptions: BuildConditionContextOptions = {},
	preloadedContext: AvailableActionsPreloadedContext = {}
) {
	const availableActions: ActionFiche[] = [];
	// MT status="soin" : immobilisé durant l'heure de traitement.
	// Le GET fiche/menu termine automatiquement le soin dès que l'échéance est passée.
	if (dinoz.state === DinozState.clinic) return [];
	// MT: members of an active run see the dungeon map action (plus level-up if ready).
	const activeRun = await prisma.mtDungeonRun.findFirst({
		where: { userId: user.id, leaderDinozId: dinoz.leaderId ?? dinoz.id },
		select: { leaderDinozId: true }
	});
	if (activeRun) {
		const dungeonActions: ActionFiche[] = [{ ...actionList[Action.DUNGEON], prop: activeRun.leaderDinozId }];
		if (canLevelUp(dinoz, gameConfig)) {
			dungeonActions.push(actionList[Action.LEVEL_UP]);
		}
		return dungeonActions;
	}

	const concentration = await prisma.dinozConcentration.findUnique({
		where: {
			dinozId: dinoz.id
		},
		select: {
			session: {
				select: {
					state: true
				}
			}
		}
	});
	if (concentration) {
		if (concentration.session.state === DinozConcentrationState.OPEN) {
			return [actionList[Action.ENTER_PORTAL]];
		}
		return [actionList[Action.STOP_CONCEN]];
	}

	const isDefendingControl = await prisma.devourerControl.findFirst({
		where: { dinozs: { some: { id: dinoz.id } } },
		include: { dinozs: true }
	});
	if (isDefendingControl) {
		const actions: ActionFiche[] = [actionList[Action.DEFENDING_DEVOURER]];
		if (!dinoz.leaderId && isDefendingControl.userId === user.id) {
			actions.push(actionList[Action.STOP_DEFEND_TOWER]);
		}
		return actions;
	}

	const dinozPlace = actualPlace(dinoz);
	const placeGatherEntries = getPlaceGatherEntries(dinozPlace);
	const normalGatherEntries = placeGatherEntries.filter(gather => !gather.cost);
	const specialGatherEntries = placeGatherEntries.filter(gather => Boolean(gather.cost));
	const contextCache = new Map<number, ReturnType<typeof buildConditionContext>>();

	function getContext(activeDinozId: number) {
		const cached = contextCache.get(activeDinozId);
		if (cached) return cached;

		const context = buildConditionContext(user, activeDinozId, defaultConditionKeyMaps, conditionOptions);
		contextCache.set(activeDinozId, context);
		return context;
	}

	if (dinoz.state === DinozState.unfreezing) {
		return [actionList[Action.CONGEL]];
	}

	if (dinoz.state === DinozState.selling) {
		return [actionList[Action.MARKET]];
	}

	const maxDinoz = getUserMaxDinoz({
		leader: user.leader,
		messie: user.messie
	});
	//console.log('maxDinoz', maxDinoz);

	// Unfreeze action
	if (dinoz.state === DinozState.frozen) {
		const activeDinozCount = preloadedContext.activeDinozCount ?? (await getActiveDinozCount(user.id));
		//console.log("dinoz actifs:", activeDinozCount);
		//console.log("maxDinoz:", maxDinoz);
		if (canStartUnfreezingDinozAction(dinoz.state, activeDinozCount, maxDinoz)) {
			return [actionList[Action.STOP_CONGEL]];
		}
		return [];
	}

	// Stop rest action
	if (dinoz.state === DinozState.resting) {
		return [actionList[Action.STOP_REST]];
	}
	if (dinoz.leaderId) {
		availableActions.push(actionList[Action.UNFOLLOW]);
		availableActions.push(actionList[Action.CHANGE_LEADER]);
	} else {
		const potentialDinozToFollow =
			preloadedContext.followableDinozCandidates?.filter(
				candidate => candidate.id !== dinoz.id && candidate.state === null
			) ??
			(await prisma.dinoz.findMany({
				where: {
					id: { not: dinoz.id },
					userId: user.id,
					state: null
				},
				select: {
					id: true,
					placeId: true,
					leaderId: true,
					state: true,
					life: true,
					raceId: true,
					followers: {
						select: {
							id: true,
							fight: true,
							remaining: true,
							gather: true,
							name: true
						}
					},
					skills: {
						select: {
							skillId: true,
							state: true
						}
					},
					items: {
						select: { itemId: true }
					},
					nbrUpFire: true,
					nbrUpWood: true,
					nbrUpWater: true,
					nbrUpLightning: true,
					nbrUpAir: true
				}
			}));
		const dinozToFollow = getFollowableDinoz(
			potentialDinozToFollow.map(candidate => ({
				...candidate,
				skills: candidate.skills,
				followers: candidate.followers,
				items: candidate.items.map(i => i.itemId)
			})),
			{ ...dinoz, items: dinoz.items.map(i => i.itemId) }
		);
		if (dinozToFollow.length > 0 && isAlive(dinoz) && dinoz.followers.length === 0) {
			availableActions.push(actionList[Action.FOLLOW]);
		}
	}
	if (dinoz.followers.length > 0) {
		availableActions.push(actionList[Action.DISBAND]);
	}
	// If dinoz is not alive, only show resurrect action
	if (!isAlive(dinoz)) {
		availableActions.push(actionList[Action.RESURRECT]);
		if (
			dinoz.skills.some(s => s.skillId === Skill.REINCARNATION) &&
			dinoz.level >= 40 &&
			!dinoz.status.some(
				s => s.statusId === DinozStatusId.REINCARNATION || s.statusId === DinozStatusId.SPECIAL_REINCARNATION
			)
		) {
			availableActions.push(actionList[Action.REINCARNATION]);
		}
		return availableActions;
	}
	const currentContext = getContext(dinoz.id);
	const canGatherHere = normalGatherEntries.some(gatherFound => checkCondition(gatherFound.condition, currentContext));

	// New action
	if ((!dinoz.leaderId && (!dinoz.fight || !dinoz.gather)) || (dinoz.leaderId && !dinoz.gather && canGatherHere)) {
		if (dinoz.remaining > 0) {
			availableActions.push(actionList[Action.ACTION]);
		} else {
			availableActions.push(actionList[Action.IRMA]);
		}
	}
	// New group actions
	if (
		dinoz.followers.length > 0 &&
		(!dinoz.fight || !dinoz.gather || dinoz.followers.filter(f => !f.fight).length > 0)
	) {
		let index = availableActions.indexOf(actionList[Action.IRMA]);
		if (index >= 0) {
			availableActions.splice(index, 1);
		}
		if (dinoz.remaining <= 0 || dinoz.followers.filter(f => !f.fight).length > 0) {
			index = availableActions.indexOf(actionList[Action.ACTION]);
			if (index >= 0) {
				availableActions.splice(index, 1);
			}
			if (dinoz.followers.some(follower => follower.remaining > 0)) {
				availableActions.push(actionList[Action.ACTION]);
			} else {
				availableActions.push(actionList[Action.IRMAS]);
			}
		}
	}
	if (!dinoz.leaderId && dinoz.fight && dinoz.followers.filter(f => !f.fight).length <= 0) {
		availableActions.push(actionList[Action.FIGHT]);
	}
	// Rest action
	if (dinoz.life < Math.round(dinoz.maxLife / 2) && dinoz.fight) {
		availableActions.push(actionList[Action.REST]);
	}
	// Normal gather
	if (dinoz.gather) {
		for (const gatherFound of normalGatherEntries) {
			if (checkCondition(gatherFound.condition, currentContext)) {
				pushUniqueAction(availableActions, getGatherActionFiche(gatherFound));
			}
		}
	}
	// Special gather
	for (const gatherFound of specialGatherEntries) {
		const passes = checkCondition(gatherFound.condition, currentContext);
		if (passes) {
			pushUniqueAction(availableActions, getGatherActionFiche(gatherFound));
		}
	}
	if (dinoz.placeId === PlaceEnum.FORCEBRUT && dinoz.status.some(s => s.statusId === DinozStatusId.TOURNA)) {
		availableActions.push(actionList[Action.FB_TOURNAMENT]);
	}
	// Dig action
	if (
		dinoz.status.some(
			status => status.statusId === DinozStatusId.SHOVEL || status.statusId === DinozStatusId.ENHANCED_SHOVEL
		)
	) {
		availableActions.push(actionList[Action.DIG]);
	}
	// Itinerant merchant
	const itinerantPlaceId = preloadedContext.itinerantPlaceId ?? (await getItinerantPlaceId());
	const itinerantShop = Object.values(shopListV2)
		.filter(shop => shop.type === ShopType.ITINERANT)
		.find(shop => checkCondition(shop.condition, currentContext));
	if (itinerantShop && itinerantPlaceId === dinoz.placeId) {
		availableActions.push({
			name: actionList[Action.ITINERANTSHOP].name,
			imgName: actionList[Action.ITINERANTSHOP].imgName,
			prop: itinerantShop.shopId
		});
	}
	// Normal shop
	const shopAvailable = Object.values(shopListV2).filter(
		shop =>
			shop.placeId === dinoz.placeId &&
			shop.placeId !== PlaceEnum.NOWHERE &&
			checkCondition(shop.condition, currentContext)
	);
	if (shopAvailable.length > 0) {
		availableActions.push(
			...shopAvailable.map(shop => ({
				name: actionList[Action.SHOP].name,
				imgName: actionList[Action.SHOP].imgName,
				prop: shop.shopId
			}))
		);
	}
	// Level up action
	if (canLevelUp(dinoz, gameConfig)) {
		availableActions.push(actionList[Action.LEVEL_UP]);
	}
	// Market action
	if (dinoz.placeId === PlaceEnum.PLACE_DU_MARCHE) {
		availableActions.push(actionList[Action.MARKET]);
	}
	// Freeze action
	if (canFreezeDinozAction(dinoz)) {
		availableActions.push(actionList[Action.CONGEL]);
	}
	// Dialogs
	const availableDialogs = await listAvailableDialogs({
		userId: user.id,
		dinozId: dinoz.id
	});
	for (const dialog of availableDialogs) {
		pushUniqueAction(availableActions, getDialogActionFiche(dialog));
	}
	/*console.log(
		'[missions:getAvailableActions]',
		dinoz.missions.map(m => ({
			id: m.id,
			key: m.missionKey,
			progression: m.progression,
			tracking: m.tracking,
			isCompleted: 'isCompleted' in m ? m.isCompleted : '__missing__'
		}))
	);*/
	// Mission action
	const resolvedMission = resolveCurrentMission(dinoz.missions, dinoz.placeId);
	/*console.log('[missions:resolvedCurrentMission]', {
		resolvedKey: resolvedMission?.definition.key ?? null,
		currentGoal: resolvedMission?.currentGoal ?? null,
		currentPlace: actualPlace(dinoz).placeId
	});*/
	if (resolvedMission?.currentGoal?.type === 'WAIT') {
		return [];
	}
	if (resolvedMission?.currentGoal) {
		const missionAction = getMissionActionFiche(resolvedMission.currentGoal, actualPlace(dinoz).placeId);
		//console.log('[missions:missionAction]', missionAction);
		if (missionAction) {
			pushUniqueAction(availableActions, missionAction);
		}
	}
	const canUseTrainingCenter =
		dinoz.placeId === TRAINING_CENTER_PLACE &&
		dinoz.level < TRAINING_CENTER_MAX_LEVEL &&
		dinoz.status.some(status => status.statusId === TRAINING_CENTER_REQUIRED_STATUS);
	if (canUseTrainingCenter) {
		pushUniqueAction(availableActions, actionList[Action.CEF]);
	}

	// Devourer control actions
	const devourerPlaces = [PlaceEnum.DEVOREUSE_DE_L_EST, PlaceEnum.DEVOREUSE_DU_NORD, PlaceEnum.DEVOREUSE_DE_L_OUEST];
	if (devourerPlaces.includes(dinoz.placeId)) {
		// Only solo dinoz or group leader can initiate control actions
		if (!dinoz.leaderId && dinoz.fight) {
			const control = await prisma.devourerControl.findUnique({ where: { placeId: dinoz.placeId } });
			if (control) {
				if (control.userId !== user.id) {
					const fullUser = await prisma.user.findUnique({
						where: { id: user.id },
						select: { devourerAttacksLeft: true }
					});
					if (fullUser && fullUser.devourerAttacksLeft > 0) {
						pushUniqueAction(availableActions, actionList[Action.TOWER_ATTACK]);
					}
				}
			} else {
				pushUniqueAction(availableActions, actionList[Action.TOWER_DEFEND]);
			}
		}
	}

	const currentPlaceDef = placeListv2[dinoz.placeId as PlaceEnum];
	if (currentPlaceDef?.map === MapZone.DINOLAND) {
		const isDojoUnlocked = checkCondition(
			{
				type: 'scenario',
				key: DOJO_SCENARIO_KEY,
				progression: DOJO_SCENARIO_STEPS.UNLOCKED,
				compare: 'eq'
			},
			currentContext
		);
		if (isDojoUnlocked) {
			pushUniqueAction(availableActions, actionList[Action.BUILD_DOJO]);
		}
	}
	if (
		dinoz.placeId === PlaceEnum.CIMETIERE &&
		dinoz.life > 0 &&
		dinoz.state === null &&
		user.rewards.some(reward => reward.rewardId === Reward.DEMON)
	) {
		pushUniqueAction(availableActions, actionList[Action.DEMON_SHOP]);
	}
	// The authoritative start endpoint resolves again under the gameplay lock.
	if (dinoz.leaderId === null && dinoz.life > 0 && dinoz.state === null) {
		try {
			const identity = { userId: user.id, leaderDinozId: dinoz.id };
			const dungeonId = await resolveMtDungeonAtLeaderPlace(getMtDungeonArchive(), identity);
			await assertMtDungeonEntry(getMtDungeonArchive(), identity, `${dungeonId}_0`);
			pushUniqueAction(availableActions, actionList[Action.DUNGEON_ENTER]);
		} catch (error) {
			if (!(error instanceof MtDungeonEntryError)) throw error;
		}
	}

	// Follower actions (placed after all leader actions)
	if (dinoz.followers.length > 0) {
		// Follower mission actions
		for (const follower of dinoz.followers) {
			const followerDinoz = user.dinoz?.find(d => d.id === follower.id);
			if (!followerDinoz || followerDinoz.life <= 0 || !followerDinoz.missions) {
				continue;
			}
			const followerMission = resolveCurrentMission(
				followerDinoz.missions as unknown as DinozMissionState[],
				dinoz.placeId
			);
			if (followerMission?.currentGoal && followerMission.currentGoal.type !== 'WAIT') {
				const missionAction = getMissionActionFiche(followerMission.currentGoal, actualPlace(dinoz).placeId);
				if (missionAction) {
					pushUniqueAction(availableActions, {
						...missionAction,
						forDinoz: follower.id
					});
				}
			}
		}

		// Follower gather actions
		for (const follower of dinoz.followers) {
			if (!follower.gather) {
				continue;
			}
			const followerContext = getContext(follower.id);
			for (const gatherFound of normalGatherEntries) {
				if (checkCondition(gatherFound.condition, followerContext)) {
					pushUniqueAction(availableActions, {
						...getGatherActionFiche(gatherFound),
						forDinoz: follower.id
					});
				}
			}
		}
	}

	return availableActions;
}
