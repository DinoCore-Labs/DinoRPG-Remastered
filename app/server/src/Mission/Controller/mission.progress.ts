import { MapZone } from '@dinorpg/core/models/enums/MapZone.js';
import type { MissionDefinition } from '@dinorpg/core/models/missions/mission.js';
import type { MissionGoal, MissionKillGoal } from '@dinorpg/core/models/missions/missionGoal.js';
import type { MonsterKey } from '@dinorpg/core/models/monster/monsterKey.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';

import type { Prisma } from '../../../../prisma/index.js';
import { getMissionDefinitionByKey } from './mission.registry.js';
import { applyMissionRewards } from './mission.rewards.js';

type MissionTransaction = Prisma.TransactionClient;

export type MissionProgressResult = {
	missionKey: string;
	progression: number;
	tracking: number;
	isCompleted: boolean;
} | null;

type ActiveMissionState = {
	savedMission: {
		id: number;
		updatedAt: Date;
		missionKey: string;
		progression: number;
		tracking: number;
		isCompleted: boolean;
	};
	definition: MissionDefinition;
	currentGoal: MissionGoal | null;
};

async function getActiveMissionState(tx: MissionTransaction, dinozId: number): Promise<ActiveMissionState | null> {
	const savedMission = await tx.dinozMissions.findFirst({
		where: {
			dinozId,
			isCompleted: false
		},
		select: {
			id: true,
			updatedAt: true,
			missionKey: true,
			progression: true,
			tracking: true,
			isCompleted: true
		}
	});
	if (!savedMission) {
		return null;
	}
	const definition = getMissionDefinitionByKey(savedMission.missionKey);
	const currentGoal = definition.goals[savedMission.progression] ?? null;
	return {
		savedMission,
		definition,
		currentGoal
	};
}

async function finalizeMissionProgress(
	tx: MissionTransaction,
	params: {
		dinozId: number;
		previous: ActiveMissionState['savedMission'];
		nextProgression: number;
		nextTracking: number;
		definition: MissionDefinition;
	}
): Promise<MissionProgressResult> {
	const { previous, dinozId, definition } = params;
	const next = {
		progression: params.nextProgression,
		tracking: params.nextTracking,
		isCompleted: params.nextProgression >= definition.goals.length
	};
	// Only the transaction that advances the observed mission may award its rewards.
	const { count } = await tx.dinozMissions.updateMany({
		where: {
			id: previous.id,
			dinozId,
			missionKey: previous.missionKey,
			progression: previous.progression,
			tracking: previous.tracking,
			updatedAt: previous.updatedAt,
			isCompleted: false
		},
		data: next
	});
	if (count !== 1) {
		throw new ExpectedError('Mission has already progressed.', { statusCode: 409 });
	}
	if (next.isCompleted) {
		await applyMissionRewards(tx, { dinozId, definition });
	}
	return { missionKey: previous.missionKey, ...next };
}

function countKilledMatches(goal: MissionKillGoal, defeatedMonsterKeys: MonsterKey[]): number {
	const goalMonsterKeys = goal.kill.monsterKeys;
	if (!goalMonsterKeys || goalMonsterKeys.length === 0) {
		return defeatedMonsterKeys.length;
	}
	return defeatedMonsterKeys.reduce((count, monsterKey) => {
		return goalMonsterKeys.includes(monsterKey) ? count + 1 : count;
	}, 0);
}

export async function advanceDinozMissionOnMove(
	tx: MissionTransaction,
	params: { dinozId: number; place: number }
): Promise<MissionProgressResult> {
	const activeMission = await getActiveMissionState(tx, params.dinozId);
	if (!activeMission || !activeMission.currentGoal) {
		return null;
	}
	const goal = activeMission.currentGoal;
	if (goal.type !== 'AT') {
		return null;
	}
	if (goal.place === null || goal.place !== params.place) {
		return null;
	}
	return finalizeMissionProgress(tx, {
		dinozId: params.dinozId,
		previous: activeMission.savedMission,
		nextProgression: activeMission.savedMission.progression + 1,
		nextTracking: 0,
		definition: activeMission.definition
	});
}

export async function advanceDinozMissionOnTalk(
	tx: MissionTransaction,
	params: {
		dinozId: number;
		npcKey: string;
	}
): Promise<MissionProgressResult> {
	const activeMission = await getActiveMissionState(tx, params.dinozId);
	if (!activeMission || !activeMission.currentGoal) {
		return null;
	}
	const goal = activeMission.currentGoal;
	if (goal.type !== 'TALK') {
		return null;
	}
	if (!goal.npcKey || goal.npcKey !== params.npcKey) {
		return null;
	}
	return finalizeMissionProgress(tx, {
		dinozId: params.dinozId,
		previous: activeMission.savedMission,
		nextProgression: activeMission.savedMission.progression + 1,
		nextTracking: 0,
		definition: activeMission.definition
	});
}

export async function advanceDinozMissionOnAction(
	tx: MissionTransaction,
	params: {
		dinozId: number;
		actionKey: string;
	}
): Promise<MissionProgressResult> {
	const activeMission = await getActiveMissionState(tx, params.dinozId);
	if (!activeMission || !activeMission.currentGoal) {
		return null;
	}
	const goal = activeMission.currentGoal;
	if (goal.type !== 'ACTION') {
		return null;
	}
	if (!goal.actionKey || goal.actionKey !== params.actionKey) {
		return null;
	}
	return finalizeMissionProgress(tx, {
		dinozId: params.dinozId,
		previous: activeMission.savedMission,
		nextProgression: activeMission.savedMission.progression + 1,
		nextTracking: 0,
		definition: activeMission.definition
	});
}

export async function advanceDinozMissionOnFight(
	tx: MissionTransaction,
	params: {
		dinozId: number;
	}
): Promise<MissionProgressResult> {
	const activeMission = await getActiveMissionState(tx, params.dinozId);
	if (!activeMission || !activeMission.currentGoal) {
		return null;
	}
	const goal = activeMission.currentGoal;
	if (goal.type !== 'FIGHT') {
		return null;
	}
	return finalizeMissionProgress(tx, {
		dinozId: params.dinozId,
		previous: activeMission.savedMission,
		nextProgression: activeMission.savedMission.progression + 1,
		nextTracking: 0,
		definition: activeMission.definition
	});
}

export async function advanceDinozMissionOnFightWon(
	tx: MissionTransaction,
	params: {
		dinozId: number;
		defeatedMonsterKeys: MonsterKey[];
		place?: number | null;
		zone?: MapZone | null;
	}
): Promise<MissionProgressResult> {
	const activeMission = await getActiveMissionState(tx, params.dinozId);
	if (!activeMission || !activeMission.currentGoal) {
		return null;
	}
	const goal = activeMission.currentGoal;
	if (goal.type !== 'KILL') {
		return null;
	}
	if (goal.kill.place != null && goal.kill.place !== params.place) {
		return null;
	}
	if (goal.kill.zone != null && goal.kill.zone !== params.zone) {
		return null;
	}
	const killedCount = countKilledMatches(goal, params.defeatedMonsterKeys);
	if (killedCount <= 0) {
		return null;
	}
	const nextTracking = activeMission.savedMission.tracking + killedCount;
	if (nextTracking < goal.kill.count) {
		return finalizeMissionProgress(tx, {
			dinozId: params.dinozId,
			previous: activeMission.savedMission,
			nextProgression: activeMission.savedMission.progression,
			nextTracking,
			definition: activeMission.definition
		});
	}
	return finalizeMissionProgress(tx, {
		dinozId: params.dinozId,
		previous: activeMission.savedMission,
		nextProgression: activeMission.savedMission.progression + 1,
		nextTracking: 0,
		definition: activeMission.definition
	});
}

/**
 * Répartit les monstres vaincus entre les Dinoz du groupe.
 *
 * Priorité : chef de groupe, puis suiveurs.
 * Un monstre ne peut faire progresser qu'un seul Dinoz.
 * Le passage au Dinoz suivant se fait dès que le précédent
 * a atteint son objectif KILL.
 */
export async function advanceGroupDinozMissionsOnFightWon(
	tx: MissionTransaction,
	params: {
		dinozIds: number[];
		defeatedMonsterKeys: MonsterKey[];
		place?: number | null;
		zone?: MapZone | null;
	}
): Promise<NonNullable<MissionProgressResult>[]> {
	if (params.defeatedMonsterKeys.length === 0) {
		return [];
	}
	const candidates: {
		dinozId: number;
		activeMission: ActiveMissionState;
		goal: MissionKillGoal;
		tracking: number;
	}[] = [];
	// Les identifiants arrivent dans l'ordre de priorité du groupe.
	for (const dinozId of new Set(params.dinozIds)) {
		const activeMission = await getActiveMissionState(tx, dinozId);
		if (!activeMission || activeMission.currentGoal?.type !== 'KILL') {
			continue;
		}
		const goal = activeMission.currentGoal;
		if (goal.kill.place != null && goal.kill.place !== params.place) {
			continue;
		}
		if (goal.kill.zone != null && goal.kill.zone !== params.zone) {
			continue;
		}
		if (activeMission.savedMission.tracking >= goal.kill.count) {
			continue;
		}
		candidates.push({
			dinozId,
			activeMission,
			goal,
			tracking: activeMission.savedMission.tracking
		});
	}
	let currentCandidateIndex = 0;
	// Chaque monstre est traité une seule fois.
	for (const monsterKey of params.defeatedMonsterKeys) {
		const candidate = candidates[currentCandidateIndex];
		if (!candidate) {
			break;
		}
		const expectedMonsterKeys = candidate.goal.kill.monsterKeys;
		if (expectedMonsterKeys?.length && !expectedMonsterKeys.includes(monsterKey)) {
			continue;
		}
		candidate.tracking += 1;
		// La mission KILL est terminée : priorité au Dinoz suivant.
		if (candidate.tracking >= candidate.goal.kill.count) {
			currentCandidateIndex += 1;
		}
	}
	const results: NonNullable<MissionProgressResult>[] = [];
	// Chaque Dinoz est enregistré une seule fois par combat.
	for (const candidate of candidates) {
		const previousTracking = candidate.activeMission.savedMission.tracking;
		if (candidate.tracking === previousTracking) {
			continue;
		}
		const goalCompleted = candidate.tracking >= candidate.goal.kill.count;
		const result = await finalizeMissionProgress(tx, {
			dinozId: candidate.dinozId,
			previous: candidate.activeMission.savedMission,
			nextProgression: candidate.activeMission.savedMission.progression + (goalCompleted ? 1 : 0),
			nextTracking: goalCompleted ? 0 : candidate.tracking,
			definition: candidate.activeMission.definition
		});
		if (result) {
			results.push(result);
		}
	}
	return results;
}

export async function advanceDinozMissionOnWait(
	tx: MissionTransaction,
	dinozId: number
): Promise<MissionProgressResult> {
	const activeMission = await getActiveMissionState(tx, dinozId);
	if (!activeMission || !activeMission.currentGoal) {
		return null;
	}
	const goal = activeMission.currentGoal;
	if (goal.type !== 'WAIT') {
		return null;
	}
	const elapsedSeconds = Math.floor((Date.now() - activeMission.savedMission.updatedAt.getTime()) / 1000);
	if (elapsedSeconds < goal.duration) {
		return null;
	}

	return finalizeMissionProgress(tx, {
		dinozId,
		previous: activeMission.savedMission,
		nextProgression: activeMission.savedMission.progression + 1,
		nextTracking: 0,
		definition: activeMission.definition
	});
}

export async function unlockDinozMission(
	tx: MissionTransaction,
	params: {
		dinozId: number;
		missionKey: string;
	}
): Promise<MissionProgressResult> {
	const activeMission = await getActiveMissionState(tx, params.dinozId);
	if (!activeMission || !activeMission.currentGoal) {
		return null;
	}
	if (activeMission.savedMission.missionKey !== params.missionKey) {
		return null;
	}
	if (activeMission.currentGoal.type !== 'LOCK') {
		return null;
	}
	return finalizeMissionProgress(tx, {
		dinozId: params.dinozId,
		previous: activeMission.savedMission,
		nextProgression: activeMission.savedMission.progression + 1,
		nextTracking: 0,
		definition: activeMission.definition
	});
}
