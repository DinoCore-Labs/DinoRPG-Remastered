/**
 * This file contains code derived from or adapted from:
 * Eternaltwin DinoRPG
 * Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/3a73bbc6d751e4916cc5fd2e5f23bc2cfd42fc6d/ed-be/src/business/fightService.ts
 *
 * Copyright in the original contributions remains with the respective
 * authors and contributors.
 *
 * Modified by DinoRPG Remastered contributors from 2026-02-09 through 2026-08-04.
 * See NOTICE.md and the Git history for provenance and modification details.
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { DinozItems } from '@dinorpg/core/models/dinoz/dinozItems.js';
import { DinozStatusId } from '@dinorpg/core/models/dinoz/statusList.js';
import { ItemType } from '@dinorpg/core/models/enums/ItemType.js';
import { MapZone } from '@dinorpg/core/models/enums/MapZone.js';
import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import { StatTracking } from '@dinorpg/core/models/enums/StatsTracking.js';
import { FighterType } from '@dinorpg/core/models/fight/fighterType.js';
import { FightOutcome, FightProcessResult } from '@dinorpg/core/models/fight/fightResult.js';
import { FightRewardOptions } from '@dinorpg/core/models/fight/fightReward.js';
import { ActiveGameEvent, GameEvent } from '@dinorpg/core/models/game/gameEvents.js';
import { Item, itemList } from '@dinorpg/core/models/items/itemList.js';
import { MissionKillGoal } from '@dinorpg/core/models/missions/missionGoal.js';
import { MonsterFiche } from '@dinorpg/core/models/monster/monsterFiche.js';
import { getMonsterKeyById } from '@dinorpg/core/models/monster/monsterKeyMap.js';
import { Monster, monsterList } from '@dinorpg/core/models/monster/monsterList.js';
import { placeListv2, SWAMP_FOG_DAYS } from '@dinorpg/core/models/place/placeListv2.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import { calculatePvExp, getMaxXp } from '@dinorpg/core/utils/dinozUtils.js';
import { FastifyReply, FastifyRequest } from 'fastify';

import {
	Dinoz,
	DinozMissions,
	DinozSkills,
	DinozStatus,
	GameLogType,
	type Prisma,
	User
} from '../../../../prisma/index.js';
import { getCompletedClanActionKeys } from '../../Clan/Service/completedClanActionKeys.service.js';
import gameConfig from '../../config/game.config.js';
import { createCatch, removeCatch, updateCatch } from '../../Dinoz/Controller/dinozCatches.controller.js';
import { addStatusToDinoz, removeStatusFromDinoz } from '../../Dinoz/Controller/dinozStatus.controller.js';
import { getDinozFightDataRequest } from '../../Dinoz/Controller/getDinozFight.controller.js';
import { updateDinoz } from '../../Dinoz/Controller/updateDinoz.controller.js';
import { getUserEventTracking, incrementUserEventProgression } from '../../Events/Service/eventTracking.service.js';
import { getActiveGameEvents } from '../../GameEvent/Service/gameEvent.service.js';
import { safeCreateGameLog } from '../../Gamelog/Controller/gamelog.controller.js';
import { addItemToInventory } from '../../Inventory/Controller/addItem.controller.js';
import { addItemToDinoz } from '../../Inventory/Controller/addItemToDinoz.controller.js';
import { dischargeDinozScale } from '../../Inventory/Controller/dischargeDinozScale.controller.js';
import { removeItem } from '../../Inventory/Controller/removeItem.controller.js';
import { removeItemFromDinoz } from '../../Inventory/Controller/removeItemFromDinoz.controller.js';
import {
	advanceDinozMissionOnFightWon,
	advanceDinozMissionOnMove,
	advanceGroupDinozMissionsOnFightWon
} from '../../Mission/Controller/mission.progress.js';
import { resolveCurrentMission } from '../../Mission/Service/missionCurrent.service.js';
import {
	ActiveMonsterHunt,
	getActiveMonsterHunt,
	getMonsterHuntDailyKills,
	rewardMonsterHuntFight
} from '../../MonsterHunt/Controller/monsterHunt.controller.js';
import { advanceMerguezScenarioOnMerguezUsedTx } from '../../Scenario/Controller/merguezScenario.controller.js';
import { incrementUserStat } from '../../Stats/stats.service.js';
import { joinTransaction } from '../../transaction.js';
import { addMoney, removeMoney } from '../../User/Controller/money.controller.js';
import { calculateXPBonus, isAlive } from '../../utils/dinoz/dinozFiche.mapper.js';
import { generateString, getRandomNumber } from '../../utils/dinoz/displayDinoz.js';
import {
	DinozToGetFighter,
	FightConfiguration,
	FightRules,
	MONSTER_FIGHT_RULES
} from '../../utils/fight/fight.mapper.js';
import generateFight from '../../utils/fight/generateFight.js';
import getFighters from '../../utils/fight/getFighters.js';
import randomBetween from '../../utils/fight/randomBetween.js';
import weightedRandom from '../../utils/fight/weightedRandom.js';
import { createXorShift32, hashStringToInt } from '../../utils/prng.js';
import { ProcessFightInput } from '../Schema/fight.schema.js';
import { resolveClinicFightBackground } from './clinicFightBackground.service.js';
import { claimFightActions, runDirectFight } from './fightTransaction.service.js';
import { movementListener } from './movementListener.service.js';

/**
 * @summary Process a fight
 * @param req
 * @return FightResult
 */
export async function processFight(req: FastifyRequest<{ Body: ProcessFightInput }>, reply: FastifyReply) {
	const { fight, dinozData, teamSize, monsterKillCount } = await runDirectFight(
		req.user.id,
		tx => processDirectFightTx(req, tx),
		error => req.log.error({ error }, 'Post-commit fight effect failed')
	);
	const dinozId = dinozData.id;
	safeCreateGameLog(
		{
			type: fight.result ? GameLogType.FightWon : GameLogType.FightLost,
			userId: req.user.id,
			dinozId,
			dinozNameSnapshot: dinozData.name,
			values: [String(1)],
			metadata: {
				source: 'direct',
				monsterCount: monsterKillCount
			}
		},
		req.log
	);
	req.log.info(
		{
			category: 'fight',
			action: 'fight_completed',
			source: 'direct',
			userId: req.user.id,
			dinozId,
			placeId: dinozData.placeId,
			teamSize,
			won: fight.result,
			monsterCount: monsterKillCount,
			requestId: req.id
		},
		'Fight completed'
	);
	return reply.send(fight);
}

async function processDirectFightTx(req: FastifyRequest<{ Body: ProcessFightInput }>, tx: Prisma.TransactionClient) {
	const dinozId = req.body.dinozId;
	const autoReequip = req.body.autoReequip ?? false;
	const dayOfWeek = new Date().getDay();
	const authed = req.user;
	// Get Dinoz info
	const user = await getDinozFightDataRequest(dinozId, authed.id, tx);
	if (!user) throw new ExpectedError('userNotFound', { params: { id: authed.id } });
	const dinozData = user.dinoz.find(d => d.id === dinozId);
	if (!dinozData) throw new ExpectedError('dinozNotFound', { params: { id: dinozId } });
	if (dinozData.concentration) throw new ExpectedError('dinozConcentrating', { params: { dinozId } });
	// Marais Collant - No fight days
	if (
		gameConfig.world.disableSwampFightRules &&
		SWAMP_FOG_DAYS.includes(dayOfWeek) &&
		dinozData.placeId === PlaceEnum.MARAIS_COLLANT
	) {
		throw new ExpectedError('noFight');
	}
	if (dinozData.canRename) {
		throw new ExpectedError(`Dinoz has to be named.`);
	}
	if (dinozData.state !== null) {
		throw new ExpectedError(`Dinoz is not able to fight.`);
	}
	let team = orderFightTeamByActiveDinoz(user.dinoz, dinozId);
	// Go through followers and make those that are unavailable leave the group.
	const unavailableFollowers = team.filter(d => d.life <= 0 || d.state !== null);
	if (unavailableFollowers.length > 0) {
		for (const d of unavailableFollowers) {
			await updateDinoz(d.id, { leader: { disconnect: true } }, tx);
		}
		team = orderFightTeamByActiveDinoz(
			team.filter(d => d.life > 0 && d.state === null),
			dinozId
		);
	}
	if (team.some(d => !d.fight)) {
		throw new ExpectedError('missingIrma', { statusCode: 409 });
	}
	if (!isAlive(dinozData)) {
		throw new ExpectedError(`dead`);
	}
	// Lire l'état de construction avant de déclencher un combat : une erreur de lecture
	// ne doit pas survenir après consommation des actions et attribution des récompenses.
	const clinicClanActionKeys =
		dinozData.placeId === PlaceEnum.CLINIQUE ? await getCompletedClanActionKeys(tx, user.id) : [];
	await claimFightActions(tx, user.id, team);
	// Look for a special action that happens on the fight.
	let fight = await movementListener(user, team, dinozData.placeId, dinozId, { autoReequip, tx });
	// If no fight happened, trigger a regular fight.
	if (!fight) {
		fight = await fightMonstersAtPlace(team, dinozData.placeId, user, { autoReequip, tx });
	}
	// Update player stats
	const monsterKillCount =
		fight.monsterKillCount ??
		fight.fighters.filter(fighter => fighter.type === FighterType.MONSTER || fighter.type === FighterType.BOSS).length;
	if (fight.result) {
		await incrementUserStat(StatTracking.KILL_M, user.id, monsterKillCount, tx);
	}
	// Le lieu du combat reste 38, mais son décor peut être celui de l'alias 129.
	// Les décors spécifiques d'un événement ou d'un scénario gardent la priorité.
	if (fight.place === PlaceEnum.CLINIQUE && !fight.background) {
		fight.background = resolveClinicFightBackground(fight.place, clinicClanActionKeys, fight.background);
	}
	return { fight, dinozData, teamSize: team.length, monsterKillCount };
}

/**
 * @summary Calculates a fight against monsters at a given place, award
 *
 * This method generates the list of monsters encountered by the group.
 * The group of Dinoz will earn experience and gold.
 * The monsters are considered the defending team and in case of draw, the monsters (defenders) are considered as winners.
 *
 * @returns FightProcessResult
 **/
type DinozToCheckMissionFight = {
	id: number;
	placeId: PlaceEnum | null;
	missions: Pick<DinozMissions, 'id' | 'missionKey' | 'progression' | 'tracking' | 'isCompleted'>[];
};
type FightOptions = FightRewardOptions & { tx?: Prisma.TransactionClient };
type FightMonstersAtPlaceOptions = FightOptions & {
	missionMoveDinozIds?: number[];
	missionKillDinozIds?: number[];
	missionSourceDinozId?: number;
};
export async function fightMonstersAtPlace(
	team: (DinozToGetFighter & DinozToRewardFight & DinozToCheckMissionFight)[],
	placeId: PlaceEnum,
	user: Pick<User, 'id' | 'teacher' | 'cooker'> & { clanId?: number | null } & {
		items: { itemId: number; quantity: number }[];
	},
	options: FightMonstersAtPlaceOptions = {}
) {
	const dayOfWeek = new Date().getDay();
	let monsters = await generateMonsterList(team, placeId, options.missionSourceDinozId, undefined, options.tx);
	// Marais Collant - No fights days.
	if (
		gameConfig.world.disableSwampFightRules &&
		SWAMP_FOG_DAYS.includes(dayOfWeek) &&
		placeId === PlaceEnum.MARAIS_COLLANT
	) {
		monsters = [];
	}
	const fightResult = calculateFightVsMonsters(team, user, placeId, monsters);
	const result = await rewardFightVsMonsters(team, monsters, fightResult, placeId, user, options);
	// Progression des missions après une victoire.
	const winner = fightResult.outcome === FightOutcome.AttackerWin;
	if (winner) {
		const defeatedMonsterKeys = monsters
			.map(monster => getMonsterKeyById(monster.id))
			.filter((key): key is NonNullable<typeof key> => key !== null);

		const missionMoveDinozIds = options.missionMoveDinozIds ?? [];
		// Par défaut, tous les membres du groupe participent
		// à la répartition des objectifs KILL.
		const missionKillDinozIds = options.missionKillDinozIds ?? team.map(dinoz => dinoz.id);
		if (missionMoveDinozIds.length > 0 || (defeatedMonsterKeys.length > 0 && missionKillDinozIds.length > 0)) {
			await joinTransaction(options.tx, async tx => {
				// Les objectifs AT restent individuels.
				for (const dinozId of missionMoveDinozIds) {
					await advanceDinozMissionOnMove(tx, {
						dinozId,
						place: placeId
					});
				}
				// Les objectifs KILL sont maintenant répartis
				// entre les membres du groupe.
				if (defeatedMonsterKeys.length > 0 && missionKillDinozIds.length > 0) {
					await advanceGroupDinozMissionsOnFightWon(tx, {
						dinozIds: missionKillDinozIds,
						defeatedMonsterKeys,
						place: placeId,
						zone: placeListv2[placeId]?.map
					});
				}
			});
		}
	}
	return result;
}

/**
 * @summary Calculates a fight against monsters
 * If a seed is provided, the fight will be played using said seed. If not a seed will be generated.
 * Rules are:
 * - capture is authorized
 * - stats are disabled
 *
 * The monsters are considered the defending team and in case of draw, the monsters (defenders) are considered as winners.
 *
 * @returns FightProcessResult
 **/
export function calculateFightVsMonsters(
	team: DinozToGetFighter[],
	user: Pick<User, 'id' | 'cooker'> & { clanId?: number | null },
	place: PlaceEnum,
	monsters?: MonsterFiche[],
	seed?: string,
	allies?: MonsterFiche[],
	options?: {
		timeout?: number;
		timeoutVisible?: boolean;
		kabukiTotemOpening?: boolean;
		scriptedEncounter?: 'kabuki_yakuzi_forges' | 'kabuki_yakuzi_gorges' | 'kabuki_igor_corail';
	}
): FightProcessResult {
	const rng_seed = seed ?? generateString(20);
	const rng = createXorShift32(hashStringToInt(rng_seed));

	const fighters = getFighters(
		{
			dinozList: team,
			monsterList: allies ?? []
		},
		{
			dinozList: [],
			monsterList: monsters ?? []
		},
		place,
		rng
	);

	const fightConfiguration: FightConfiguration = {
		seed: rng_seed,
		timeout: options?.timeout,
		timeoutVisible: options?.timeoutVisible,
		kabukiTotemOpening: options?.kabukiTotemOpening,
		scriptedEncounter: options?.scriptedEncounter,

		// Flags
		rules: MONSTER_FIGHT_RULES,

		// Teams
		attackerHasCook: user.cooker,
		defenderHasCook: false,

		// Fighters
		initialDinozList: team,
		fighters,

		// Place
		place
	};

	return generateFight(fightConfiguration, place, rng);
}

/**
 * @summary Calculates a fight between two teams
 * If a seed is provided, the fight will be played using said seed. If not a seed will be generated.
 * Rules are:
 * - capture is not authorized
 * - stats are enabled
 *
 * The monsters are considered the defending team and in case of draw, the monsters (defenders) are considered as winners.
 *
 * @returns FightProcessResult
 **/
export function calculateFightBetweenPlayers(
	rules: FightRules,
	teamA: DinozToGetFighter[],
	cookerA: boolean,
	teamB: DinozToGetFighter[],
	cookerB: boolean,
	place: PlaceEnum,
	timeout?: number,
	seed?: string
): FightProcessResult {
	const rng_seed = seed ?? generateString(20);
	const rng = createXorShift32(hashStringToInt(rng_seed));

	const usedIds = new Set<number>();
	const preparedTeamA = teamA.map(dinoz => {
		let id = dinoz.id;
		if (usedIds.has(id)) {
			let candidateId = id + 10_000_000;
			while (usedIds.has(candidateId)) {
				candidateId++;
			}
			id = candidateId;
		}
		usedIds.add(id);
		return { ...dinoz, id };
	});

	const preparedTeamB = teamB.map(dinoz => {
		let id = dinoz.id;
		if (usedIds.has(id)) {
			let candidateId = id + 10_000_000;
			while (usedIds.has(candidateId)) {
				candidateId++;
			}
			id = candidateId;
		}
		usedIds.add(id);
		return { ...dinoz, id };
	});

	const fighters = getFighters(
		{
			dinozList: preparedTeamA,
			monsterList: []
		},
		{
			dinozList: preparedTeamB,
			monsterList: []
		},
		place,
		rng
	);

	const initialDinozList = [...preparedTeamA, ...preparedTeamB];

	const fightConfiguration: FightConfiguration = {
		seed: rng_seed,

		// Timeout
		timeout: timeout ?? 1000,

		// Flags
		rules,

		// Teams
		attackerHasCook: cookerA,
		defenderHasCook: cookerB,

		// Fighters
		initialDinozList,
		fighters,

		// Place
		place
	};

	return generateFight(fightConfiguration, place, rng);
}

export type DinozToRewardFight = Parameters<typeof rewardFightVsMonsters>[0][number];
export async function rewardFightVsMonsters(
	team: (Pick<Dinoz, 'id' | 'name' | 'level' | 'experience' | 'life' | 'placeId'> & {
		status: Pick<DinozStatus, 'statusId'>[];
		skills: Pick<DinozSkills, 'skillId'>[];
		items: Pick<DinozItems, 'itemId'>[];
	})[],
	monsters: MonsterFiche[],
	fightResult: FightProcessResult,
	place: PlaceEnum,
	user: Pick<User, 'id' | 'teacher'> & { clanId?: number | null } & { items: { itemId: number; quantity: number }[] },
	options: FightOptions = {}
) {
	if (!team.length) {
		throw new ExpectedError('userNotFound');
	}

	for (const dinoz of team) {
		const attacker = fightResult.attackers.find(a => a.dinozId === dinoz.id);
		if (!attacker || !Number.isSafeInteger(attacker.hpLost) || attacker.hpLost < 0 || attacker.hpLost > dinoz.life) {
			const fighter = fightResult.fighters.find(f => f.id === dinoz.id && f.attacker);
			throw new Error(
				`Invalid fight HP loss: ${JSON.stringify({
					seed: fightResult.seed,
					dinozId: dinoz.id,
					hpLost: String(attacker?.hpLost),
					life: dinoz.life,
					startingHp: fighter?.startingHp,
					outcome: fightResult.outcome
				})}`
			);
		}
	}

	// Victory and rewards against monsters are granted only by defeating them. Tie counts as defeat.
	const victory = fightResult.outcome === FightOutcome.AttackerWin;

	const userId = user.id;

	const monsterHuntResult =
		victory && !options.disableMonsterHuntReward
			? await rewardMonsterHuntFight(userId, monsters, undefined, undefined, options.tx)
			: {
					loot: [],
					rewards: []
				};

	const XP_NEWB_BONUS = [15, 10, 6.6, 4.3, 2.5];

	// let teamLevel = 0;
	// teamLevel += dinozData.level;

	const goldFactor = 1.0;
	let totalWinXP = 0;

	const teamLevel = team.reduce((acc, dinoz) => acc + dinoz.level, 0);

	let fgold = 0;
	let levelup = false;
	let gold = 0;

	for (const d of team) {
		//TODO escape
		/*//if escaped, no XP !
		if( Lambda.has( escaped, r.f) )
			continue;*/

		let xp = 0;
		const cur = d.level / teamLevel;

		/** Restrict the use of low level dinoz in order to make easy money **/
		let gfact = 1.0;
		if (d.experience >= getMaxXp(d) && d.level <= 5) gfact = 0.1;
		/** Dinoz with malediction not generating gold **/
		//if (d.status.some(status => status.statusId === DinozStatusId.CURSED)) {
		//	gfact = 0.0;
		//}

		for (const f of monsters) {
			const factor = f.level >= d.level ? 1 : 4 / (4 + (d.level - f.level));
			let monsterXp = (f.xp ?? 10) * factor * cur;
			fgold += (f.gold ?? 1.0) * factor * cur * gfact;
			// newbie bonus
			if (d.level <= 5) monsterXp += XP_NEWB_BONUS[d.level - 1] * cur;
			// bonus for fighters of same level of the monster
			if (Math.abs(f.level - d.level) <= 5 && f.xpBonus) monsterXp += f.xpBonus;
			xp += monsterXp;
		}

		xp = calculatePvExp(xp, d.level, gameConfig.dinoz.maxLevel, gameConfig.dinoz.initialMaxLevel);

		xp = calculateXPBonus(d, xp, user);
		xp = Math.max(0, Math.round(xp * (options.xpMultiplier ?? 1)));
		const max = getMaxXp(d);
		if (d.experience >= max) {
			// No xp if the dinoz was already at max
			levelup = true;
			xp = 0;
		} else if (d.experience + xp >= max) {
			// Else, allow xp overflow (should happen only once) and raise levelup flag
			levelup = true;
		}
		totalWinXP += xp;

		const attacker = fightResult.attackers.find(a => a.dinozId === d.id);
		if (!attacker) {
			throw new ExpectedError(`Attacker ${d.id} doesn't exist.`);
		}

		await updateDinoz(
			d.id,
			{
				life: {
					decrement: attacker.hpLost
				},
				experience: {
					increment: victory ? xp : 0
				}
			},
			options.tx
		);

		const xpEarned = victory ? xp : 0;

		if (xpEarned > 0) {
			safeCreateGameLog({
				type: GameLogType.XPEarned,
				userId,
				dinozId: d.id,
				dinozNameSnapshot: d.name,
				values: [String(xpEarned)],
				metadata: {
					source: 'fight',
					level: d.level,
					previousExperience: d.experience,
					newExperience: d.experience + totalWinXP,
					levelup
				}
			});
		}

		if (attacker.hpLost > 0) {
			safeCreateGameLog({
				type: GameLogType.HPLost,
				userId,
				dinozId: d.id,
				dinozNameSnapshot: d.name,
				values: [String(attacker.hpLost)],
				metadata: {
					source: 'fight',
					previousLife: d.life,
					newLife: Math.max(0, d.life - attacker.hpLost)
				}
			});
		}

		if (attacker.hpLost >= d.life) {
			safeCreateGameLog({
				type: GameLogType.Death,
				userId,
				dinozId: d.id,
				dinozNameSnapshot: d.name,
				metadata: {
					source: 'fight',
					placeId: d.placeId
				}
			});
		}

		// Log death if dinoz is dead
		if (attacker.hpLost >= d.life) {
			await incrementUserStat(StatTracking.DEATHS, userId, 1, options.tx);
		}

		// Add statuses
		for (const status of attacker.statusGained) {
			if (d.status.some(s => s.statusId === status)) continue;

			await addStatusToDinoz(d.id, status, options.tx);
		}

		// Handle dinoz statuses
		for (const dinozStatus of d.status) {
			if (dinozStatus.statusId === DinozStatusId.FIRE_CHARM || dinozStatus.statusId === DinozStatusId.WATER_CHARM) {
				// 1/11 chance to remove charm
				if (randomBetween(0, 10) === 0) {
					await removeStatusFromDinoz(d.id, dinozStatus.statusId, options.tx);
				}
			}
		}

		gold += (getRandomNumber(0, 36) + 43) * 10; // Gold base average: 610
	}

	const napo = team.filter(d => d.items.some(i => i.itemId === Item.GOLDEN_NAPODINO)).length;
	const fprob = getRandomNumber(0, 100) - 10 * napo;

	let goldMultiplier = 1;
	if (fprob < 1) goldMultiplier = 10;
	else if (fprob < 11) goldMultiplier = 3;

	let teamSizeMalus = 1;
	for (let i = 2; i <= team.length; i++) {
		teamSizeMalus -= 0.5 * Math.pow(0.1, i - 2);
	}
	// Apply malus only if fgold is above or equal to 1.
	const malus = fgold >= 1 ? fgold * teamSizeMalus : fgold;
	gold = Math.round(gold * goldMultiplier * goldFactor * malus);

	const goldLost = fightResult.attackers.reduce((partialSum, a) => partialSum + a.goldLost, 0);
	gold -= goldLost;
	if (monsters.length === 0) {
		gold = 0;
	}

	// Check events monsters
	const eventMonsters = monsters.filter(m => m.events && m.events.length > 0);
	let itemWon = undefined;
	let itemWonQuantity = 0;

	for (const monster of eventMonsters) {
		if (!victory || !monster.events?.length) {
			continue;
		}
		const activeMonsterEvents = monster.events.filter(event =>
			getActiveGameEvents().some(active => active.event === event)
		);
		for (const event of activeMonsterEvents) {
			await incrementUserEventProgression(userId, event, 1, undefined, options.tx);

			switch (event) {
				case GameEvent.CHRISTMAS:
					if (Math.floor(Math.random() * 100) < 5) {
						// 5% chance to get a ticket from a pigloo
						itemWon = Item.CHRISTMAS_TICKET;
						itemWonQuantity++;
						await addItemToInventory(userId, Item.CHRISTMAS_TICKET, 1, options.tx);
					}
					break;
				default:
					break;
			}
		}
	}

	// If attackers won
	if (!options.disableGoldReward) {
		if (victory) {
			await addMoney(userId, gold, options.tx);
		} else if (goldLost) {
			await removeMoney(userId, goldLost, options.tx);
		}
	}

	// Items used
	const merguezPerPlayer: Record<string, number> = {};
	const autoReequippedItems: Record<number, number> = {};
	const missingReequipItems: Record<number, number> = {};
	for (const fighter of [...fightResult.attackers, ...fightResult.defenders]) {
		for (const itemUsed of fighter.itemsUsed) {
			const itemRef = itemList[itemUsed];
			const isPermanentItem = itemUsed === Item.GOLDEN_NAPODINO || itemUsed === Item.BAMBOO_FRIEND;
			const isConsumableClassicItem = itemRef.itemType === ItemType.CLASSIC && !isPermanentItem;
			// Remove only consumable classic items.
			// Golden Napodino and Bamboo Friend are permanent equipped items.
			if (isConsumableClassicItem) {
				await removeItemFromDinoz(fighter.dinozId, itemUsed, options.tx);
				if (options.autoReequip && fighter.userId === user.id) {
					const inventoryItem = user.items.find(i => i.itemId === itemUsed);
					if (inventoryItem && inventoryItem.quantity > 0) {
						inventoryItem.quantity--;
						await removeItem(user.id, itemUsed, 1, options.tx);
						await addItemToDinoz(fighter.dinozId, itemUsed, options.tx);
						autoReequippedItems[itemUsed] = (autoReequippedItems[itemUsed] || 0) + 1;
					} else {
						missingReequipItems[itemUsed] = (missingReequipItems[itemUsed] || 0) + 1;
					}
				}
			}
			if (itemUsed === Item.SCALE && fighter.dinozId) {
				await dischargeDinozScale(fighter.dinozId, options.tx);
			}
			if (fighter.userId && itemUsed === Item.GOBLIN_MERGUEZ) {
				if (!merguezPerPlayer[fighter.userId]) {
					merguezPerPlayer[fighter.userId] = 0;
				}
				merguezPerPlayer[fighter.userId]++;
			}
			safeCreateGameLog({
				type: GameLogType.ItemUsed,
				userId: fighter.userId,
				dinozId: fighter.dinozId,
				values: [String(itemUsed)],
				metadata: {
					source: 'fight',
					itemId: itemUsed
				}
			});
		}
	}

	// Handle goblin merguez
	for (const [userId, merguezUsed] of Object.entries(merguezPerPlayer)) {
		await incrementUserStat(StatTracking.MERGUEZ, userId, merguezUsed, options.tx);
		await joinTransaction(options.tx, tx =>
			advanceMerguezScenarioOnMerguezUsedTx(tx, {
				userId,
				usedCount: merguezUsed
			})
		);
	}

	// Catches
	for (const dinozCatch of fightResult.catches) {
		if (!dinozCatch.id) {
			// New catch
			// Ignore dead catch
			if (dinozCatch.hp <= 0) continue;
			// Create catch
			await createCatch(dinozCatch.dinozId, dinozCatch.monsterId, dinozCatch.hp, options.tx);
		} else {
			// Existing catch
			// Delete catch if dead
			if (dinozCatch.hp <= 0) {
				await removeCatch(dinozCatch.id, options.tx);
				continue;
			}
			// Update catch
			await updateCatch(dinozCatch.id, dinozCatch.hp, options.tx);
		}
	}

	const fighters = fightResult.fighters.map(f => {
		return {
			id: f.id,
			type: f.type,
			name: f.name,
			display: f.display,
			attacker: f.attacker,
			maxHp: f.maxHp,
			startingHp: f.startingHp,
			currentHp: f.startingHp,
			energy: f.energy,
			maxEnergy: f.maxEnergy,
			energyRecovery: f.energyRecovery,
			costume: f.costume,
			dark: f.dark,
			size: f.size,
			entrance: f.entrance
		};
	});
	return {
		fighters: fighters,
		goldEarned: options.disableGoldReward ? 0 : victory ? gold : -goldLost,
		xpEarned: victory ? totalWinXP : 0,
		levelUp: victory ? levelup : false,
		totalHpLost: fightResult.attackers.reduce((partialSum, a) => partialSum + a.hpLost, 0),
		result: victory,
		history: fightResult.steps,
		hpLost: fightResult.attackers.map(a => ({
			id: a.dinozId,
			hpLost: a.hpLost
		})),
		itemsUsed: fightResult.attackers.map(a => ({
			id: a.dinozId,
			itemsUsed: a.itemsUsed
		})),
		place: place,
		itemWon: itemWon,
		itemWonQuantity: itemWonQuantity,
		monsterHuntLoot: monsterHuntResult.loot.length > 0 ? monsterHuntResult.loot : undefined,
		monsterHuntRewards: monsterHuntResult.rewards.length > 0 ? monsterHuntResult.rewards : undefined,
		autoReequipped: Object.entries(autoReequippedItems).map(([id, count]) => ({ itemId: Number(id), count })),
		missingReequip: Object.entries(missingReequipItems).map(([id, count]) => ({ itemId: Number(id), count }))
	};
}

/**
 * Calculate the probability of a monster to appear
 * @param dinozLevel Level of the dinoz
 * @param p Probability of the monster to appear
 * @param monsterLvl Level of the monster
 * @returns The probability of the monster to appear
 */
function monsterLevelProba(dinozLevel: number, p: number, monsterLvl: number): number {
	let delta = dinozLevel - monsterLvl;
	// If monster level is higher than dinoz level
	if (delta < 0) {
		// If monster is too high level p = 0
		if (delta < -3) return 0;
		delta = -delta * 3;
	}
	delta = Math.pow(delta, 1.5);
	return Math.round((p * 1000) / (3 + delta));
}

function eventMonsterProba(
	dinozLevel: number,
	p: number,
	monsterLvl: number,
	event: ActiveGameEvent,
	eventMonsterKilled: number
) {
	let eventFactor = 1;
	if (event.softCap !== undefined && eventMonsterKilled > event.softCap) {
		eventFactor = 0.3 * Math.exp(-0.039 * (eventMonsterKilled - event.softCap));
	}
	let delta = dinozLevel - monsterLvl;
	if (delta < 0) {
		if (delta < -3) {
			return 0;
		}
		delta = -delta * 3;
	}
	delta = Math.pow(delta, 1.5);
	const probability = Math.round((p * 1000) / (3 + delta));
	return Math.round(probability * eventFactor);
}

function monsterHuntMonsterProba(
	dinozLevel: number,
	spawnWeight: number,
	monsterLvl: number,
	hunt: ActiveMonsterHunt,
	dailyKills: number
): number {
	let huntFactor = 1;
	if (dailyKills > hunt.softCap) {
		huntFactor = 0.3 * Math.exp(-0.039 * (dailyKills - hunt.softCap));
	}
	let delta = dinozLevel - monsterLvl;
	if (delta < 0) {
		if (delta < -3) {
			return 0;
		}
		delta = -delta * 3;
	}
	delta = Math.pow(delta, 1.5);
	const probability = Math.round((spawnWeight * 1000) / (3 + delta));
	return Math.round(probability * huntFactor);
}

function getMonsterActiveEvent(monster: MonsterFiche, activeEvents: ActiveGameEvent[]): ActiveGameEvent | undefined {
	if (!monster.events?.length) {
		return undefined;
	}
	return activeEvents.find(activeEvent => monster.events?.includes(activeEvent.event));
}

/**
 * @summary Return a list of monsters to fight
 * @param team List of dinoz
 * @param placeOfFight Place of the fight
 * @returns List of monsters to fight
 */
export async function generateMonsterList(
	team: (Pick<Dinoz, 'id' | 'level' | 'placeId'> & {
		userId?: string | null;
		missions?: Pick<DinozMissions, 'id' | 'missionKey' | 'progression' | 'tracking' | 'isCompleted'>[];
	})[],
	placeOfFight: PlaceEnum,
	missionSourceDinozId?: number,
	dungeonMonsterKeys?: readonly string[],
	db?: Prisma.TransactionClient
): Promise<MonsterFiche[]> {
	const dungeonRoster = dungeonMonsterKeys === undefined ? null : new Set(dungeonMonsterKeys);
	let teamPowerLevel = 0;
	let greatestFighterLevel = 0;
	for (const dinoz of team) {
		teamPowerLevel += dinoz.level;
		if (dinoz.level > greatestFighterLevel) {
			greatestFighterLevel = dinoz.level;
		}
	}
	const diff = (team.length + 2) / (team.length * 2 + 1);
	teamPowerLevel = Math.round(teamPowerLevel * diff);
	const specialProb = getRandomNumber(0, 100);
	const place = Object.values(placeListv2).find(entry => entry.placeId === placeOfFight);
	if (!place) {
		throw new ExpectedError(`This place doesn't exist.`);
	}
	// Game Events
	const activeEvents = getActiveGameEvents();
	let eventMonsterKilled = 0;
	if (activeEvents.length > 0 && team[0].userId) {
		const playerEvent = await getUserEventTracking(team[0].userId, activeEvents[0].event, undefined, db);
		eventMonsterKilled = playerEvent?.daily ?? 0;
	}
	// Monster Hunt
	const activeMonsterHunt = await getActiveMonsterHunt(undefined, db);
	let monsterHuntDailyKills = 0;
	if (activeMonsterHunt && team[0].userId) {
		monsterHuntDailyKills = await getMonsterHuntDailyKills(activeMonsterHunt.id, team[0].userId, undefined, db);
	}

	// Donner la priorité au Dinoz actif, puis à ses suiveurs.
	const orderedMissionTeam =
		missionSourceDinozId == null
			? team
			: [
					...team.filter(dinoz => dinoz.id === missionSourceDinozId),
					...team.filter(dinoz => dinoz.id !== missionSourceDinozId)
				];

	let missionKillGoal: MissionKillGoal | null = null;
	for (const member of orderedMissionTeam) {
		if (!member.missions?.length) {
			continue;
		}

		const mission = resolveCurrentMission(member.missions, placeOfFight);

		if (!mission || mission.currentGoal?.type !== 'KILL') {
			continue;
		}

		const goal = mission.currentGoal;
		if (goal?.type !== 'KILL') {
			continue;
		}
		if (goal.kill.place != null && goal.kill.place !== placeOfFight) {
			continue;
		}
		if (goal.kill.zone != null && goal.kill.zone !== place.map) {
			continue;
		}
		if (mission.state.tracking >= goal.kill.count) {
			continue;
		}
		missionKillGoal = goal;
		break;
	}
	const missionKillMonsterKeys = new Set(missionKillGoal?.kill.monsterKeys ?? []);
	const missionKillForce = Boolean(missionKillGoal?.kill.force);
	// A forced mission may override a monster's natural spawn zone
	// only when the mission explicitly defines a location.
	const missionKillAllowsOutsideZone =
		missionKillForce && (missionKillGoal?.kill.place != null || missionKillGoal?.kill.zone != null);
	const MISSION_MONSTER_ODDS_MULTIPLIER = 1.5;
	function isLeaderMissionMonster(monster: MonsterFiche): boolean {
		const monsterKey = getMonsterKeyById(monster.id);
		return monsterKey !== null && missionKillMonsterKeys.has(monsterKey);
	}
	const activeEventNames = new Set(activeEvents.map(event => event.event));
	const availableMonsters = Object.values(monsterList).filter(monster => {
		// MT dungeons have their own canonical XML monster roster.
		if (dungeonRoster !== null) {
			return dungeonRoster.has(getMonsterKeyById(monster.id) ?? '');
		}
		// Febrez is inserted once per encounter using the original 30% event chance.
		if (monster.id === Monster.FEBREZA) {
			return false;
		}
		if (monster.places && !monster.places.includes(place.placeId)) {
			return false;
		}
		if (monster.events && monster.events.length > 0 && !monster.events.some(event => activeEventNames.has(event))) {
			return false;
		}
		// Natural monster spawn zone.
		if (monster.zones.includes(place.map)) {
			return true;
		}
		// Only geographically restricted missions may override
		// the natural spawn zone of their targeted monsters.
		return missionKillAllowsOutsideZone && isLeaderMissionMonster(monster);
	});
	const availableMonsterHuntMonsters =
		dungeonRoster !== null
			? []
			: (activeMonsterHunt?.monsters.filter(entry => {
					if (entry.globalSpawn) {
						return true;
					}
					const monster = entry.monster;
					if (monster.places?.length && !monster.places.includes(place.placeId)) {
						return false;
					}
					return monster.zones.includes(place.map);
				}) ?? []);
	const forcedMissionMonsterPool = availableMonsters.filter(monster => isLeaderMissionMonster(monster));
	const monsters = availableMonsters.map(monster => {
		if (dungeonRoster === null && isLeaderMissionMonster(monster)) {
			return {
				monster,
				p: monsterLevelProba(greatestFighterLevel, monster.odds * MISSION_MONSTER_ODDS_MULTIPLIER, monster.level)
			};
		}
		if (monster.special) {
			const display = monster.odds >= specialProb;
			return {
				monster,
				p: monsterLevelProba(greatestFighterLevel, display ? 100 : 0, monster.level)
			};
		}
		const monsterEvent = getMonsterActiveEvent(monster, activeEvents);
		if (monsterEvent) {
			return {
				monster,
				p: eventMonsterProba(greatestFighterLevel, monster.odds, monster.level, monsterEvent, eventMonsterKilled)
			};
		}
		return {
			monster,
			p: monsterLevelProba(greatestFighterLevel, monster.odds, monster.level)
		};
	});
	const monsterHuntMonsters =
		activeMonsterHunt === null
			? []
			: availableMonsterHuntMonsters.map(entry => ({
					monster: entry.monster,
					p: monsterHuntMonsterProba(
						greatestFighterLevel,
						entry.spawnWeight,
						entry.monster.level,
						activeMonsterHunt,
						monsterHuntDailyKills
					)
				}));
	const encounterMonsters = [...monsters, ...monsterHuntMonsters];
	let monsterLevel = 0;
	const monsterArray: MonsterFiche[] = [];
	let total = 0;
	for (const monsterEntry of encounterMonsters) {
		if (monsterEntry.p === null) {
			monsterLevel += monsterEntry.monster.level;
			monsterArray.push(monsterEntry.monster);
		} else {
			total += monsterEntry.p;
		}
	}
	if (monsterArray.length === 0 && total === 0) {
		for (const monsterEntry of encounterMonsters) {
			monsterEntry.p = 100;
		}
	}
	const mdelta = Math.max(Math.round(teamPowerLevel / 4), 2);
	const ml = encounterMonsters
		.filter(entry => entry.p > 0)
		.map(entry => ({
			monster: entry.monster,
			odds: entry.p
		}));
	if (
		dungeonRoster === null &&
		missionKillForce &&
		forcedMissionMonsterPool.length > 0 &&
		!monsterArray.some(monster => isLeaderMissionMonster(monster))
	) {
		const forcedMonster = weightedRandom(
			forcedMissionMonsterPool.map(monster => ({
				monster,
				odds: Math.max(monster.odds, 1)
			}))
		).monster;
		monsterArray.push(forcedMonster);
		monsterLevel += forcedMonster.level;
	}
	if (ml.length === 0) {
		return monsterArray;
	}
	while (monsterLevel < teamPowerLevel) {
		if (dungeonRoster !== null && monsterArray.length >= 24) break;
		const selectedMonster = weightedRandom(ml).monster;
		let count = 1;
		if (selectedMonster.groups) {
			const weightedGroup = weightedRandom(selectedMonster.groups).quantity;
			count += weightedGroup;
		}
		for (let i = 0; i < count; i++) {
			if (dungeonRoster !== null && monsterArray.length >= 24) break;
			monsterLevel += selectedMonster.level;
			monsterArray.push(selectedMonster);
			if (selectedMonster.groups && count > 1 && monsterLevel >= teamPowerLevel) {
				break;
			}
		}
		if (selectedMonster.special) {
			break;
		}
		monsterLevel += mdelta;
	}
	// Valentine: one Febrez in 30% of regular encounters, only in the nine MT zones.
	const valentineZones = [
		MapZone.DINOLAND,
		MapZone.DINOWEST,
		MapZone.JUNGLE,
		MapZone.ILES,
		MapZone.GTOUTCHAUD,
		MapZone.STEPPE,
		MapZone.NIMBAO,
		MapZone.ILEMONSTRE,
		MapZone.CAUSHEMESH
	];
	if (
		dungeonRoster === null &&
		activeEventNames.has(GameEvent.VALENTINE) &&
		valentineZones.includes(place.map) &&
		Math.random() < 0.3
	) {
		monsterArray.push(monsterList[Monster.FEBREZA]);
	}
	return monsterArray;
}

function orderFightTeamByActiveDinoz<T extends { id: number }>(team: T[], activeDinozId: number): T[] {
	const activeDinoz = team.find(dinoz => dinoz.id === activeDinozId);
	if (!activeDinoz) {
		return team;
	}
	return [activeDinoz, ...team.filter(dinoz => dinoz.id !== activeDinozId)];
}
