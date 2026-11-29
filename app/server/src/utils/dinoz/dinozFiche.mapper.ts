import { Condition } from '@dinorpg/core/models/conditions/conditions.js';
import { defaultConditionKeyMaps } from '@dinorpg/core/models/conditions/defaultConditionKeyMaps.js';
import { DinozFiche, DinozFicheLite, DinozPublicFiche } from '@dinorpg/core/models/dinoz/dinozFiche.js';
import { DinozRestInfos } from '@dinorpg/core/models/dinoz/dinozRest.js';
import { DinozStatusId } from '@dinorpg/core/models/dinoz/statusList.js';
import { TournamentPhase } from '@dinorpg/core/models/dojo/tournament.js';
import { ItemType } from '@dinorpg/core/models/enums/ItemType.js';
import { Item, itemList } from '@dinorpg/core/models/items/itemList.js';
import { DinozCurrentMission } from '@dinorpg/core/models/missions/missionCurrent.js';
import { getClinicDisplayPlaceId } from '@dinorpg/core/models/place/clinicPlace.js';
import { placeListv2 } from '@dinorpg/core/models/place/placeListv2.js';
import { Skill, skillList } from '@dinorpg/core/models/skills/skillList.js';
import { evalCondition } from '@dinorpg/core/models/utils/conditions/evalConditions.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import { actualPlace, getMaxXp, getRace } from '@dinorpg/core/utils/dinozUtils.js';

import {
	Dinoz,
	DinozItems,
	DinozMissions,
	DinozSkills,
	DinozState,
	DinozStatus,
	Ranking,
	User,
	UserItems,
	UserRewards
} from '../../../../prisma/index.js';
import { getMissionDefinitionByKey } from '../../Mission/Controller/mission.registry.js';
import { resolveDisplayedMissionGoal } from '../../Mission/Service/missionCurrent.service.js';
import { buildConditionContext } from '../conditions/buildConditionContext.js';
import { UserForConditionCheck } from '../user/userConditionCheck.js';

type Config = {
	dinoz: {
		maxLevel: number;
	};
};

export type UserForDinozFiche = Parameters<typeof toDinozFiche>[0];
export const toDinozFiche = (
	user: Pick<User, 'id' | 'engineer'> & {
		items: Pick<UserItems, 'itemId' | 'quantity'>[];
		rewards: Pick<UserRewards, 'rewardId'>[];
		//quests: Pick<PlayerQuest, 'questId' | 'progression'>[];
		ranking: Pick<Ranking, 'dinozCount' | 'points'> | null;
		dinoz: (Pick<
			Dinoz,
			| 'id'
			| 'name'
			| 'display'
			| 'state'
			| 'stateTimer'
			| 'level'
			| 'leaderId'
			| 'life'
			| 'maxLife'
			| 'experience'
			| 'raceId'
			| 'placeId'
			| 'nbrUpFire'
			| 'nbrUpWood'
			| 'nbrUpWater'
			| 'nbrUpLightning'
			| 'nbrUpAir'
			| 'order'
			| 'remaining'
			| 'fight'
			| 'gather'
		> & {
			missions?: Pick<DinozMissions, 'missionKey' | 'progression' | 'tracking' | 'isCompleted'>[];
			items: Pick<DinozItems, 'itemId' | 'equippedAt'>[];
			status: Pick<DinozStatus, 'statusId'>[];
			skills: Pick<DinozSkills, 'skillId' | 'state'>[];
			followers: Pick<Dinoz, 'id' | 'fight' | 'remaining' | 'gather' | 'name'>[];
			TournamentTeam?: { tournamentId: string | null }[];
		})[];
	},
	activeDinoz: number,
	restInfos?: DinozRestInfos | null,
	currentTournament?: { id: string; levelLimit: number; phase?: TournamentPhase } | null,
	completedClanActionKeys: string[] = []
): DinozFiche => {
	const userForCondition = structuredClone(user);
	const dinoz = user.dinoz.find(d => d.id === activeDinoz);
	if (!dinoz) {
		throw new ExpectedError('Inexistant dinoz');
	}
	userForCondition.dinoz = [dinoz];
	const conditionContext = buildConditionContext(userForCondition, dinoz.id, defaultConditionKeyMaps, {
		completedClanActionKeys
	});
	return {
		id: dinoz.id,
		name: dinoz.name,
		display: dinoz.display,
		state: dinoz.state,
		stateTimer: dinoz.stateTimer?.toISOString(),
		level: dinoz.level,
		currentMission: getCurrentMission(dinoz),
		leaderId: dinoz.leaderId,
		followers: dinoz.followers,
		life: dinoz.life,
		maxLife: dinoz.maxLife,
		experience: dinoz.experience,
		maxExperience: getMaxXp(dinoz),
		race: getRace(dinoz.raceId),
		placeId: dinoz.placeId,
		displayPlaceId: getClinicDisplayPlaceId(dinoz.placeId, completedClanActionKeys),
		items: dinoz.items?.map(item => item.itemId),
		lockedMagicItems: dinoz.items
			?.filter(item => {
				const fiche = itemList[item.itemId as Item];
				return fiche?.itemType === ItemType.MAGICAL;
			})
			.map(item => ({ itemId: item.itemId, equippedAt: item.equippedAt.toISOString() })),
		maxItems: backpackSlot(user.engineer, dinoz),
		status: dinoz.status?.sort((a, b) => a.statusId - b.statusId),
		borderPlace:
			dinoz.state !== null || !dinoz.fight || dinoz.leaderId
				? []
				: actualPlace(dinoz)
						.moves.filter(move => {
							if (move.condition && !evalCondition(conditionContext, move.condition)) {
								return false;
							}
							const targetPlace = placeListv2[move.target];
							if (!targetPlace) {
								throw new Error(`Place ${move.target} doesn't exist.`);
							}
							return true;
						})
						.map(move => move.target),
		nbrUpFire: dinoz.nbrUpFire,
		nbrUpWood: dinoz.nbrUpWood,
		nbrUpWater: dinoz.nbrUpWater,
		nbrUpLightning: dinoz.nbrUpLightning,
		nbrUpAir: dinoz.nbrUpAir,
		actions: [],
		skills: dinoz.skills,
		order: dinoz.order,
		remaining: dinoz.remaining,
		fight: dinoz.fight,
		gather: dinoz.gather,
		rest: restInfos ?? null,
		//missions: dinoz.missions,
		//concentration: dinoz.concentration,
		tournament:
			currentTournament &&
			currentTournament.phase !== TournamentPhase.ENDED &&
			dinoz.TournamentTeam?.find(team => team.tournamentId === currentTournament.id)
				? { id: currentTournament.id, levelLimit: currentTournament.levelLimit }
				: null
		//build: dinoz.build ?? undefined
	};
};

export const toDinozFicheLite = (
	dinoz: Pick<
		Dinoz,
		'id' | 'name' | 'display' | 'leaderId' | 'life' | 'maxLife' | 'experience' | 'placeId' | 'order' | 'state' | 'level'
	> & {
		status: Pick<DinozStatus, 'statusId'>[];
	}
): DinozFicheLite => {
	return {
		id: dinoz.id,
		name: dinoz.name,
		display: dinoz.display,
		leaderId: dinoz.leaderId,
		life: dinoz.life,
		maxLife: dinoz.maxLife,
		experience: dinoz.experience,
		maxExperience: getMaxXp(dinoz),
		placeId: dinoz.placeId,
		order: dinoz.order,
		state: dinoz.state
	};
};

export const toDinozPublicFiche = (
	dinoz: Pick<Dinoz, 'id' | 'name' | 'display' | 'state' | 'level' | 'raceId' | 'life' | 'maxLife' | 'order'> & {
		status: Pick<DinozStatus, 'statusId'>[];
	}
): DinozPublicFiche => {
	return {
		id: dinoz.id,
		name: dinoz.name,
		display: dinoz.display,
		isFrozen: dinoz.state === DinozState.frozen,
		level: dinoz.level,
		life: dinoz.life,
		maxLife: dinoz.maxLife,
		race: getRace(dinoz.raceId),
		status: dinoz.status?.map(status => status.statusId).sort((a, b) => a - b),
		order: dinoz.order
	};
};

export const canChangeSkillState = (dinoz: { status: Pick<DinozStatus, 'statusId'>[] }) => {
	return dinoz.status.some(status => status.statusId === DinozStatusId.STRATEGY_IN_130_LESSONS);
};

export const knowSkillId = (
	dinoz: {
		skills: Pick<DinozSkills, 'skillId'>[];
	},
	skillId: number
) => {
	return dinoz.skills.some(skill => skill.skillId === skillId);
};

export const remainingXPToLevelUp = (
	dinoz: Pick<Dinoz, 'experience' | 'level'> & {
		status: Pick<DinozStatus, 'statusId'>[];
	}
) => {
	return getMaxXp(dinoz) - dinoz.experience;
};

export const isMaxLevel = (dinoz: Pick<Dinoz, 'level'>, config: Config) => dinoz.level >= config.dinoz.maxLevel;

export const canLevelUp = (
	dinoz: Pick<Dinoz, 'level' | 'experience'> & {
		status: Pick<DinozStatus, 'statusId'>[];
		tournament?: { levelLimit: number } | null;
	},
	config: Config
) => {
	const maxExperience = getMaxXp(dinoz);
	if (dinoz.tournament && dinoz.level >= dinoz.tournament.levelLimit) {
		return false;
	}
	return maxExperience > 0 && dinoz.experience >= maxExperience && !isMaxLevel(dinoz, config);
};

export const backpackSlot = (
	engineer: boolean,
	dinoz: Pick<Dinoz, 'id'> & {
		skills: Pick<DinozSkills, 'skillId'>[];
		status: Pick<DinozStatus, 'statusId'>[];
	}
) => {
	let total = 2;
	if (dinoz.skills.find(skill => skill.skillId === skillList[Skill.POCHE_VENTRALE].id)) total++;
	if (dinoz.skills.find(skill => skill.skillId === skillList[Skill.SURPLIS_DHADES].id)) total++;
	if (dinoz.status.find(status => status.statusId === DinozStatusId.BACKPACK)) total++;
	if (engineer) total++;

	// TODO: Check for other dinoz storekeeper here
	return total;
};

export const isAlive = (dinoz: Pick<Dinoz, 'life'>) => dinoz.life > 0;

export const calculateXPBonus = (
	dinoz: Pick<Dinoz, 'id'> & {
		skills: Pick<DinozSkills, 'skillId'>[];
		status: Pick<DinozStatus, 'statusId'>[];
		items: Pick<DinozItems, 'itemId'>[];
	},
	xp: number,
	user: Pick<User, 'id' | 'teacher'>
) => {
	let f = 1.0;
	if (dinoz.skills.some(s => s.skillId === Skill.INTELLIGENCE)) f *= 1.05;
	if (user.teacher) f *= 1.05;
	if (dinoz.items.some(i => i.itemId === Item.ENCYCLOPEDIA)) f *= 1.15;
	if (dinoz.status.some(s => s.statusId === DinozStatusId.CURSED)) f *= 0;
	return Math.round(xp * f);
};

export const canGoToThisPlace = (
	user: UserForConditionCheck,
	condition: Condition,
	activeDinoz: number,
	completedClanActionKeys: string[] = []
) => {
	const context = buildConditionContext(user, activeDinoz, defaultConditionKeyMaps, {
		completedClanActionKeys
	});
	return evalCondition(context, condition);
};

export const getCurrentMission = (dinoz: {
	placeId: number | null;
	missions?: Pick<DinozMissions, 'missionKey' | 'progression' | 'tracking' | 'isCompleted'>[];
}): DinozCurrentMission | null => {
	const activeMission = dinoz.missions?.find(mission => !mission.isCompleted);
	if (!activeMission) {
		return null;
	}
	const definition = getMissionDefinitionByKey(activeMission.missionKey);
	const persistedGoalIndex = activeMission.progression;
	const persistedGoal = definition.goals[persistedGoalIndex] ?? null;
	const displayedGoal = resolveDisplayedMissionGoal({
		goals: definition.goals,
		currentGoalIndex: persistedGoalIndex,
		currentGoal: persistedGoal,
		tracking: activeMission.tracking,
		currentPlaceId: dinoz.placeId
	});

	return {
		key: definition.key,
		group: definition.group,
		nameKey: definition.nameKey,
		beginKey: definition.beginKey,
		endKey: definition.endKey,
		progression: activeMission.progression,
		tracking: activeMission.tracking,
		currentGoalIndex: displayedGoal.currentGoalIndex,
		currentGoal: displayedGoal.currentGoal
	};
};
