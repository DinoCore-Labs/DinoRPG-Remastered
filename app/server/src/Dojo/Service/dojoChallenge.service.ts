/**
 * This file contains code derived from or adapted from:
 * Eternaltwin DinoRPG
 * Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/staging/ed-be/src/business/dojoService.ts
 *
 * Copyright in the original contributions remains with the respective
 * authors and contributors.
 *
 * Modified by DinoRPG Remastered contributors on 2026-08-31.
 * See NOTICE.md and the Git history for provenance and modification details.
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { Challenge, parseChallenge } from '@dinorpg/core/models/dojo/challenge.js';
import {
	DOJO_FIGHT_COST,
	DOJO_OPPONENT_IN_SERIE,
	DOJO_REPUTATION_CHALLENGE,
	DOJO_REPUTATION_WIN
} from '@dinorpg/core/models/dojo/constants.js';
import { TournamentPhase } from '@dinorpg/core/models/dojo/tournament.js';
import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import { FightOutcome } from '@dinorpg/core/models/fight/fightResult.js';
import { Skill } from '@dinorpg/core/models/skills/skillList.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { Prisma } from '../../../../prisma/index.js';
import { calculateFightBetweenPlayers } from '../../Fight/Service/fight.service.js';
import { prisma } from '../../prisma.js';
import { addTreasureTicketTx, removeMoneyTx } from '../../User/Controller/money.controller.js';
import { DOJO_CHALLENGE_RULES } from '../../utils/fight/fight.mapper.js';
import { TournamentManager } from '../../utils/tournamentManager.js';
import { getDojo } from '../Controller/dojo.controller.js';
import {
	cleanCurrentOpponentTeam,
	createOpponentTeam,
	generateRandomChallenge,
	getChallengeTeam,
	getDojoChallengePreparationRequest,
	getPlayerDinozInformationForTeam,
	pickOpponentIds,
	replaceMyTeam
} from '../Controller/dojoChallenge.controller.js';
import { challengeFightSchema, createMyTeamSchema, skipOpponentSchema } from '../Schema/dojo.schema.js';
import { archiveFight, getDinozForDojoFight } from './dojoTest.service.js';

type ChallengeMember = { id: string; dinozId: number };

async function recordChallenge(
	tx: Prisma.TransactionClient,
	userId: string,
	dojoId: string,
	tournamentId: string,
	opponent: ChallengeMember,
	action: { type: 'skip' } | { type: 'fight'; fighter: ChallengeMember; victory: boolean }
) {
	// Serialize the last two opponents of a series, even if they are different.
	const rows = await tx.$queryRaw<{ id: string }[]>`
		SELECT id FROM dojo WHERE id = ${dojoId}::uuid AND "userId" = ${userId}::uuid FOR UPDATE
	`;
	if (!rows.length) throw new ExpectedError('dojo.tournament.dojoNotFound');
	const dojo = await tx.dojo.findUniqueOrThrow({
		where: { id: dojoId },
		select: {
			dailyReset: true,
			activeChallenge: true,
			reputation: true,
			DojoChallengeHistory: { select: { victory: true } }
		}
	});
	if (dojo.dailyReset <= 0) throw new ExpectedError('dojo.challenge.noSeriesLeft', { statusCode: 409 });

	if (action.type === 'fight') {
		const { fighter } = action;
		const used = await tx.dojoTeam.updateMany({
			where: { id: fighter.id, dojoId, dinozId: fighter.dinozId, fighted: false },
			data: { fighted: true }
		});
		if (used.count !== 1) throw new ExpectedError('dinoz already fighted', { statusCode: 409 });
	}

	const achieved = action.type === 'skip' || action.victory;
	const changed = await tx.dojoOpponents.updateMany({
		where: {
			id: opponent.id,
			dojoId,
			dinozId: opponent.dinozId,
			achieved: false,
			...(action.type === 'skip' ? { fighted: true } : {})
		},
		data: { fighted: true, achieved }
	});
	if (changed.count !== 1) throw new ExpectedError('opponent already defeated', { statusCode: 409 });
	await removeMoneyTx(tx, userId, DOJO_FIGHT_COST);
	await tx.tournament.update({
		where: { id: tournamentId },
		data: { cashPrice: { increment: DOJO_FIGHT_COST } }
	});
	if (achieved) {
		const completed = await tx.dojoOpponents.count({ where: { dojoId, achieved: true } });
		if (completed === DOJO_OPPONENT_IN_SERIE) {
			await tx.dojo.update({ where: { id: dojoId }, data: { dailyReset: { decrement: 1 } } });
			await addTreasureTicketTx(tx, userId, 1);
		}
	}
	return dojo;
}

export async function skipOpponent(req: FastifyRequest, reply: FastifyReply) {
	const userId = req.user.id;
	const body = skipOpponentSchema.parse(req.body);

	const tournament = await TournamentManager.getCurrentTournamentState(prisma);

	if (!tournament || tournament.phase !== TournamentPhase.QUALIFICATION) {
		throw new ExpectedError('dojo.tournament.qualificationOver');
	}

	const user = await getDojoChallengePreparationRequest(userId);

	if (!user.dojo) {
		throw new ExpectedError('dojo.tournament.dojoNotFound');
	}

	const myDojo = user.dojo;
	const opponent = myDojo.DojoOpponents.find(d => d.dinozId === body.dinozId);
	if (!opponent) {
		throw new ExpectedError('opponent not found');
	}

	if (!opponent.fighted) {
		throw new ExpectedError('opponent not fighted');
	}

	if (opponent.achieved) {
		throw new ExpectedError('opponent already defeated', { statusCode: 409 });
	}

	await prisma.$transaction(async tx => {
		const ranking = await recordChallenge(tx, userId, myDojo.id, tournament.id, opponent, { type: 'skip' });
		const victory = ranking.DojoChallengeHistory.filter(h => h.victory).length;
		const worth = victory / (ranking.DojoChallengeHistory.length + 1);
		await tx.dojoChallengeHistory.create({
			data: {
				myDinozId: 0, // A skip involves none of the player's dinoz
				opponentId: body.dinozId,
				challenge: JSON.stringify(ranking.activeChallenge),
				victory: false,
				achieved: false,
				dojo: { connect: { id: myDojo.id } }
			}
		});
		await tx.ranking.update({
			where: { userId: userId },
			data: { dojo: Math.round(worth * ranking.reputation) }
		});
	});

	return reply.send();
}

export async function fightChallenge(req: FastifyRequest, reply: FastifyReply) {
	const userId = req.user.id;
	const body = challengeFightSchema.parse(req.body);

	const tournament = await TournamentManager.getCurrentTournamentState(prisma);

	if (!tournament || tournament.phase !== TournamentPhase.QUALIFICATION) {
		throw new ExpectedError('dojo.tournament.qualificationOver');
	}

	const user = await getDojoChallengePreparationRequest(userId);

	if (!user.dojo) {
		throw new ExpectedError('dojo.tournament.dojoNotFound');
	}

	const myDinoz = user.dojo.team.find(d => d.dinozId === body.myDinozId);
	const opponent = user.dojo.DojoOpponents.find(d => d.dinozId === body.opponentId);
	if (!myDinoz || !opponent) {
		throw new ExpectedError('dinoz not found');
	}

	if (myDinoz.fighted || opponent.achieved) {
		throw new ExpectedError('dinoz already fighted', { statusCode: 409 });
	}

	const leftTeam = await getDinozForDojoFight([body.myDinozId]);
	const rightTeam = await getDinozForDojoFight([body.opponentId]);

	// Remove items from dinoz for the fight and set life to maxLife
	rightTeam.map(d => {
		d.items = [];
		d.life = d.maxLife;
		// Remove Trou noir, Sylphides and Hypnose
		d.skills = d.skills.filter(
			s => s.skillId !== Skill.TROU_NOIR && s.skillId !== Skill.HYPNOSE && s.skillId !== Skill.SYLPHIDES
		);
	});
	leftTeam.map(d => {
		d.items = [];
		d.life = d.maxLife;
		// Remove Trou noir, Sylphides and Hypnose
		d.skills = d.skills.filter(
			s => s.skillId !== Skill.TROU_NOIR && s.skillId !== Skill.HYPNOSE && s.skillId !== Skill.SYLPHIDES
		);
	});

	const fightResult = calculateFightBetweenPlayers(
		DOJO_CHALLENGE_RULES,
		leftTeam,
		false,
		rightTeam,
		false,
		PlaceEnum.DOJO,
		100
	);

	let victory = false;

	// Only defeating the opponent or having more % hp left on timeout give a victory. Defeat, having less % hp on timeout and tie give a defeat.

	// The winner and loser will be calculated based on the remaining hp (%) in case of timeout
	// That is, the loser will be the one with lowest endingHp / startingHp
	// To avoid comparing non-integer numbers, instead of comparing
	// "attack.endingHp / attack.startingHp" with "defense.endingHp / defense.startingHp"
	// Compare: "attack.endingHp * defense.startingHp' with "defense.endingHp * attack.startingHp"
	const left = fightResult.stats.attack.endingHp * fightResult.stats.defense.startingHp;
	const right = fightResult.stats.defense.endingHp * fightResult.stats.attack.startingHp;
	if (
		fightResult.outcome === FightOutcome.AttackerWin ||
		(fightResult.outcome === FightOutcome.Timeout && left > right)
	) {
		victory = true;
	}

	const dojoId = user.dojo.id;
	const newChallenge = generateRandomChallenge();
	const { fightArchive, activeChallenge, challengeWon } = await prisma.$transaction(async tx => {
		const dojo = await recordChallenge(tx, userId, dojoId, tournament.id, opponent, {
			type: 'fight',
			fighter: myDinoz,
			victory
		});
		const activeChallenge = (dojo.activeChallenge as Challenge | null) ?? generateRandomChallenge();
		const challengeWon = parseChallenge(activeChallenge, fightResult.stats) <= 0 && victory;
		const fightArchive = await archiveFight(
			fightResult,
			victory,
			userId,
			rightTeam.length > 0 ? rightTeam[0].userId : null,
			JSON.stringify({ placeId: PlaceEnum.DOJO }),
			tx
		);

		const addedReputation = victory ? DOJO_REPUTATION_WIN + (challengeWon ? DOJO_REPUTATION_CHALLENGE : 0) : 0;
		const newReputation = dojo.reputation + addedReputation;
		const totalCombats = dojo.DojoChallengeHistory.length + 1;
		const totalVictoires = dojo.DojoChallengeHistory.filter(h => h.victory).length + (victory ? 1 : 0);
		const worth = totalVictoires / totalCombats;
		const newDojoPoints = Math.round(worth * newReputation);

		await tx.dojo.update({
			where: { id: dojoId },
			data: {
				reputation: { increment: addedReputation },
				activeChallenge: newChallenge,
				DojoChallengeHistory: {
					create: {
						myDinozId: body.myDinozId,
						opponentId: body.opponentId,
						challenge: JSON.stringify(activeChallenge),
						victory: fightArchive.result,
						achieved: challengeWon
					}
				}
			}
		});
		await tx.ranking.update({
			where: { userId },
			data: { dojo: newDojoPoints }
		});
		return { fightArchive, activeChallenge, challengeWon };
	});

	return reply.send({
		fight: fightArchive,
		stats: fightResult.stats,
		challengeWon: challengeWon,
		victory,
		challenge: activeChallenge,
		nextChallenge: newChallenge
	});
}

export async function createMyTeam(req: FastifyRequest, reply: FastifyReply) {
	const userId = req.user.id;
	const body = createMyTeamSchema.parse(req.body);

	const tournament = await TournamentManager.getCurrentTournamentState(prisma);

	if (!tournament || tournament.phase !== TournamentPhase.QUALIFICATION) {
		throw new ExpectedError('dojo.tournament.qualificationOver');
	}

	let myDojo = await getDojo(userId);

	if (!myDojo) {
		throw new ExpectedError('dojo.tournament.dojoNotFound');
	}

	if (myDojo.dailyReset <= 0) {
		throw new ExpectedError('dojo.challenge.noSeriesLeft');
	}

	if (body.team.length < 5 || body.team.length > 10) {
		throw new ExpectedError('wrong number of dinoz in team');
	}

	const playerDinoz = await getPlayerDinozInformationForTeam(userId);

	if (!body.team.every(id => playerDinoz.dinoz.map(d => d.id).includes(id))) {
		throw new ExpectedError('wrong player dinoz');
	}

	// Fill DOJO_OPPONENT_IN_SERIE (5) opponents
	const team = playerDinoz.dinoz.filter(d => body.team.includes(d.id));

	if (team.some(d => d.level < 10)) {
		throw new ExpectedError('dinoz level too low');
	}
	const opponentIds = await pickOpponentIds(team, myDojo.userId);
	const newChallenge = generateRandomChallenge();

	return reply.send(await replaceMyTeam(body.team, opponentIds, myDojo.id, newChallenge));
}

export async function getMyTeam(req: FastifyRequest, reply: FastifyReply) {
	const userId = req.user.id;
	let myDojo = await getChallengeTeam(userId);

	if (!myDojo) {
		throw new ExpectedError('dojo not found');
	}

	if (myDojo.team.length === 0) {
		return reply.send(myDojo);
	}

	if ((myDojo.DojoOpponents.length === 0 || myDojo.DojoOpponents.every(d => d.achieved)) && myDojo.dailyReset > 0) {
		myDojo.team = await cleanCurrentOpponentTeam(myDojo.id);
		myDojo.DojoOpponents = await createOpponentTeam(
			myDojo.team.map(d => ({
				id: d.dinoz.id,
				level: d.dinoz.level
			})),
			myDojo
		);
	}

	if (!myDojo.activeChallenge) {
		const newChallenge = generateRandomChallenge();
		await prisma.dojo.update({
			where: { id: myDojo.id },
			data: { activeChallenge: newChallenge }
		});
		myDojo.activeChallenge = newChallenge;
	}

	return reply.send(myDojo);
}

export async function abandonChallenge(req: FastifyRequest, reply: FastifyReply) {
	const userId = req.user.id;

	const tournament = await TournamentManager.getCurrentTournamentState(prisma);

	if (!tournament || tournament.phase !== TournamentPhase.QUALIFICATION) {
		throw new ExpectedError('dojo.tournament.qualificationOver');
	}

	const user = await getDojoChallengePreparationRequest(userId);

	if (!user.dojo) {
		throw new ExpectedError('dojo.tournament.dojoNotFound');
	}

	const myDojo = user.dojo;

	if (myDojo.team.length === 0) {
		throw new ExpectedError('dojo.challenge.noActiveSeries');
	}

	await prisma.$transaction(async tx => {
		await tx.dojoOpponents.deleteMany({
			where: { dojoId: myDojo.id }
		});
		await tx.dojoTeam.deleteMany({
			where: { dojoId: myDojo.id }
		});
		const current = await tx.dojo.findUnique({
			where: { id: myDojo.id },
			select: { dailyReset: true }
		});
		await tx.dojo.update({
			where: { id: myDojo.id },
			data: {
				dailyReset: Math.max(0, (current?.dailyReset ?? 1) - 1),
				activeChallenge: Prisma.DbNull
			}
		});
	});

	const updatedTeam = await getChallengeTeam(userId);
	return reply.send(updatedTeam);
}
