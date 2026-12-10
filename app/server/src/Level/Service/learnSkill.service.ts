import { raceList } from '@dinorpg/core/models/dinoz/raceList.js';
import { TournamentPhase } from '@dinorpg/core/models/dojo/tournament.js';
import { ElementType } from '@dinorpg/core/models/enums/ElementType.js';
import { StatTracking } from '@dinorpg/core/models/enums/StatsTracking.js';
import type { LearnSkillData } from '@dinorpg/core/models/skills/learnSkillData.js';
import { Skill, skillList } from '@dinorpg/core/models/skills/skillList.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import { getMaxXp } from '@dinorpg/core/utils/dinozUtils.js';
import { FastifyReply, FastifyRequest } from 'fastify';

import { GameLogType } from '../../../../prisma/index.js';
import gameConfig from '../../config/game.config.js';
import { addMultipleUnlockableSkills } from '../../Dinoz/Controller/addMultipleSkill.controller.js';
import { addSkillToDinoz } from '../../Dinoz/Controller/addSkillToDinoz.controller.js';
import { getFollowingDinoz } from '../../Dinoz/Controller/getFollowingDinoz.controller.js';
import { updateDinoz } from '../../Dinoz/Controller/updateDinoz.controller.js';
import { safeCreateGameLog } from '../../Gamelog/Controller/gamelog.controller.js';
import { prisma } from '../../prisma.js';
import { updatePoints } from '../../Ranking/Controller/updatePoints.js';
import { discoverUserSkillsTx } from '../../Skill/Controller/discoveredUserSkills.controller.js';
import { incrementUserStat } from '../../Stats/stats.service.js';
import { withUserGameplayLock } from '../../utils/database/userGameplayLock.js';
import { hasReincarnated } from '../../utils/dinoz/level.mapper.js';
import TournamentManager from '../../utils/tournamentManager.js';
import { applySkillEffect } from '../Controller/applySkillEffect.controller.js';
import { getDinozForLevelUp } from '../Controller/getDinozForLevelUp.controller.js';
import { removeUnlockableSkillsFromDinoz } from '../Controller/removeUnlockableSkillsFromDinoz.js';
import { getDinozLearnableSkills } from './getDinozLearnableSkills.service.js';
import { getNewDinozDataFromLevelUp } from './getNewDinozDataFromLevelUp.service.js';

type LearnSkillReq = FastifyRequest<{
	Params: { id: string };
	Body: {
		skillIdList: number[];
		tryNumber: number; // si tu valides via schema → number direct
	};
}>;

/**
 * @summary Learn one not spherical skill
 *
 * @param req.params.id Dinoz id
 * @body req.body.skillIdList {Array<number>} -> Id of skills that dinoz wants to learn
 * @body req.body.tryNumber {number} -> Number of level up try (From 1 to 2)
 *
 * @returns LearnSkillData
 */
export async function learnSkillUnlocked(req: LearnSkillReq, _reply: FastifyReply): Promise<LearnSkillData> {
	const authed = req.user;
	const dinozId = Number(req.params.id);
	const skillIdList = req.body.skillIdList ?? [];
	const tryNumber = Number(req.body.tryNumber);
	const result: LearnSkillData = { newMaxExperience: 0 };
	// --- Fetch dinoz for level up ---
	let dinozSkills = await getDinozForLevelUp(dinozId);
	if (!dinozSkills) {
		throw new ExpectedError('dinozNotFound', { params: { id: dinozId } });
	}
	// --- Ownership ---
	if (!dinozSkills.user || dinozSkills.user.id !== authed.id) {
		throw new ExpectedError(`Dinoz ${dinozId} doesn't belong to player ${authed.id}`, { statusCode: 403 });
	}
	// --- Reincarnation check ---
	if (skillIdList.includes(Skill.REINCARNATION) && hasReincarnated(dinozSkills.status)) {
		throw new ExpectedError('reincarnationNotPossible', {
			statusCode: 400,
			params: {
				id: dinozId
			}
		});
	}
	// --- Tournament / canLevelUp ---
	let canLevelUp = false;
	const tournament = await TournamentManager.getCurrentTournamentState(prisma);
	const dinozTournament =
		tournament &&
		tournament.phase !== TournamentPhase.ENDED &&
		dinozSkills.TournamentTeam?.some(team => team.tournamentId === tournament.id)
			? tournament
			: null;
	canLevelUp = dinozSkills.level < gameConfig.dinoz.maxLevel;
	if (dinozTournament && dinozSkills.level >= dinozTournament.levelLimit) {
		throw new ExpectedError('tournamentMaxLevelLimitReached');
	}
	if (!canLevelUp) {
		throw new ExpectedError('dinozCannotLvlUp', { params: { id: dinozId } });
	}
	// must be named
	if (dinozSkills.canRename) {
		throw new ExpectedError(`Dinoz has to be named.`, { statusCode: 400 });
	}
	// race
	const dinozRaceId = dinozSkills.raceId;
	const dinozRace = Object.values(raceList).find(r => r.raceId === dinozRaceId);
	if (!dinozRace) {
		throw new ExpectedError(`Dinoz race ${dinozRaceId} doesn't exist.`, { statusCode: 500 });
	}
	// --- compute learnables/unlockables for this tryNumber ---
	const skills = getDinozLearnableSkills(req, dinozSkills, dinozRace, dinozId, tryNumber);
	const isLearnableSkills =
		skillIdList.length === 1 && skillIdList.every(skillId => skills.learnableSkills.some(s => s.skillId === skillId));
	const isUnlockableSkills =
		skillIdList.length === skills.unlockableSkills.length &&
		skillIdList.every(skillId => skills.unlockableSkills.some(s => s.skillId === skillId));
	if (!isLearnableSkills && !isUnlockableSkills) {
		throw new ExpectedError(`Dinoz ${dinozId} can't learn this`, { statusCode: 400 });
	}
	// --- Apply learn ---
	if (isUnlockableSkills) {
		await removeUnlockableSkillsFromDinoz(dinozId, skillIdList);
	} else {
		const wantedSkillId = skillIdList[0];
		const skill = Object.values(skillList).find(s => s.id === wantedSkillId);
		if (!skill) {
			throw new ExpectedError(`Skill ${wantedSkillId} doesn't exist.`, { statusCode: 404 });
		}
		dinozSkills = await addSkillToDinozWithEffects({
			dinozId,
			userId: authed.id,
			skillId: wantedSkillId,
			state: true,
			computeUnlockables: true
		});
		const discovery = await prisma.$transaction(tx =>
			discoverUserSkillsTx(tx, {
				userId: authed.id,
				skillIds: [wantedSkillId]
			})
		);
		result.discoveredSkill = discovery.discoveredSkills[0];
		result.rewardUnlocked = discovery.rewardUnlocked;
	}
	// --- Update dinoz data (level up resolution) ---
	const newDinozData = getNewDinozDataFromLevelUp(dinozId, tryNumber, dinozSkills, dinozRace);
	await updateDinoz(newDinozData.id, newDinozData);
	// Update player points + logs
	await updatePoints(dinozSkills.user.id, 1);
	safeCreateGameLog(
		{
			type: GameLogType.LevelUp,
			userId: dinozSkills.user.id,
			userNameSnapshot: dinozSkills.user.name,
			dinozId: dinozSkills.id,
			dinozNameSnapshot: dinozSkills.name,
			values: [String(1)],
			metadata: {
				source: 'skill',
				previousLevel: dinozSkills.level,
				newLevel: newDinozData.level,
				tryNumber,
				learnedSkillIds: skillIdList,
				element: skills.element
			}
		},
		req.log
	);
	result.newMaxExperience = getMaxXp({
		level: newDinozData.level,
		status: dinozSkills.status
	});
	// Stats
	await incrementUserStat(StatTracking.LVL_UP, dinozSkills.user.id, 1);
	switch (skills.element) {
		case ElementType.FIRE:
			await incrementUserStat(StatTracking.UP_FIRE, dinozSkills.user.id, 1);
			break;
		case ElementType.WATER:
			await incrementUserStat(StatTracking.UP_WATER, dinozSkills.user.id, 1);
			break;
		case ElementType.WOOD:
			await incrementUserStat(StatTracking.UP_WOOD, dinozSkills.user.id, 1);
			break;
		case ElementType.LIGHTNING:
			await incrementUserStat(StatTracking.UP_LIGHTNING, dinozSkills.user.id, 1);
			break;
		case ElementType.AIR:
			await incrementUserStat(StatTracking.UP_AIR, dinozSkills.user.id, 1);
			break;
		default:
			break;
	}
	return result;
}

type DinozForLevelUp = NonNullable<Awaited<ReturnType<typeof getDinozForLevelUp>>>;
export async function addSkillToDinozWithEffects(params: {
	dinozId: number;
	userId: string;
	skillId: number;
	state?: boolean;
	computeUnlockables?: boolean;
}): Promise<DinozForLevelUp> {
	const { dinozId, userId, skillId, state = true, computeUnlockables = true } = params;
	const dinozSkills = await getDinozForLevelUp(dinozId);
	if (!dinozSkills) {
		throw new ExpectedError('dinozNotFound', { params: { id: dinozId } });
	}
	if (!dinozSkills.user || dinozSkills.user.id !== userId) {
		throw new ExpectedError(`Dinoz ${dinozId} doesn't belong to player ${userId}`, { statusCode: 403 });
	}
	if (skillId === Skill.REINCARNATION && hasReincarnated(dinozSkills.status)) {
		throw new ExpectedError('reincarnationNotPossible', {
			statusCode: 400,
			params: {
				id: dinozId
			}
		});
	}
	const alreadyHasSkill = dinozSkills.skills.some(ds => ds.skillId === skillId);
	if (alreadyHasSkill) {
		throw new ExpectedError(`Dinoz ${dinozId} already has skill ${skillId}`, { statusCode: 400 });
	}
	const skill = Object.values(skillList).find(s => s.id === skillId);
	if (!skill) {
		throw new ExpectedError(`Skill ${skillId} doesn't exist.`, { statusCode: 404 });
	}
	await applySkillEffect(dinozSkills, skill, userId);
	await addSkillToDinoz(dinozId, skillId, state);
	// Important : recharger le Dinoz après application des effets.
	// Sinon les stats locales restent stale et le level up écrase les bonus.
	const updatedDinozSkills = await getDinozForLevelUp(dinozId);
	if (!updatedDinozSkills) {
		throw new ExpectedError('dinozNotFound', { params: { id: dinozId } });
	}
	if (skill.id === Skill.BRAVE) {
		const dinoz = await getFollowingDinoz(dinozId);
		if (dinoz && dinoz.followers.length > 0) {
			for (const follower of dinoz.followers) {
				await updateDinoz(follower.id, { leader: { disconnect: true } });
			}
		} else if (dinoz && dinoz.leaderId) {
			await updateDinoz(dinozId, { leader: { disconnect: true } });
		}
	}
	if (computeUnlockables) {
		const newUnlockableSkills = Object.values(skillList)
			.filter(s => s.unlockedFrom?.some(id => id === skillId))
			.filter(s =>
				s.unlockedFrom?.every(id => updatedDinozSkills.skills.some(existingSkill => existingSkill.skillId === id))
			)
			.filter(s => !s.raceId || s.raceId.includes(updatedDinozSkills.raceId))
			.filter(s => s.id !== Skill.REINCARNATION || !hasReincarnated(updatedDinozSkills.status))
			.map(s => ({
				skillId: s.id,
				dinozId
			}));

		if (newUnlockableSkills.length > 0) {
			await addMultipleUnlockableSkills(newUnlockableSkills);
		}
	}
	return updatedDinozSkills;
}

export async function learnSkill(req: LearnSkillReq, reply: FastifyReply): Promise<LearnSkillData> {
	return withUserGameplayLock(req.user.id, () => learnSkillUnlocked(req, reply));
}
