import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import { Item } from '@dinorpg/core/models/items/itemList.js';
import { afterAll, beforeEach, expect, it } from 'vitest';

import { GameLogType } from '../../../prisma/index.js';
import { waitForPendingGameLogs } from '../../src/Gamelog/Controller/gamelog.controller.js';
import {
	advanceDinozMissionOnFightWon,
	advanceDinozMissionOnMove,
	advanceGroupDinozMissionsOnFightWon
} from '../../src/Mission/Controller/mission.progress.js';
import { prisma } from '../../src/prisma.js';
import { cleanDatabase } from '../helpers/database.js';
import { createTestDinoz } from '../helpers/factories/dinoz.factory.js';
import { createTestUser } from '../helpers/factories/user.factory.js';

beforeEach(async () => {
	await cleanDatabase();
});

afterAll(async () => {
	await waitForPendingGameLogs();
});

async function setup(tracking = 1, missionKey = 'atk') {
	const { id: userId } = await createTestUser({ withTutorial: false });
	const addMember = async () => {
		const { id: dinozId } = await createTestDinoz({ userId, placeId: PlaceEnum.DINOVILLE });
		return prisma.dinozMissions.create({ data: { dinozId, missionKey, tracking } });
	};
	const { id, dinozId } = await addMember();
	const state = () => prisma.dinozMissions.findUniqueOrThrow({ where: { id } });
	const gold = async () => (await prisma.userWallet.findFirstOrThrow({ where: { userId, type: 'GOLD' } })).amount;
	const pies = async () =>
		(await prisma.userItems.findFirst({ where: { userId, itemId: Item.MEAT_PIE } }))?.quantity ?? 0;
	const kill = () =>
		prisma.$transaction(tx =>
			advanceDinozMissionOnFightWon(tx, { dinozId, defeatedMonsterKeys: ['goupi'], place: PlaceEnum.DINOVILLE })
		);
	return { userId, dinozId, state, gold, pies, kill, addMember };
}

it('grants the last Goupi reward once across solo and group progression', async () => {
	const { userId, dinozId, state, gold, pies, kill } = await setup();
	const before = await gold();
	const groupKill = () =>
		prisma.$transaction(tx =>
			advanceGroupDinozMissionsOnFightWon(tx, {
				dinozIds: [dinozId],
				defeatedMonsterKeys: ['goupi'],
				place: PlaceEnum.DINOVILLE
			})
		);
	const results = await Promise.allSettled([kill(), groupKill()]);
	let completed = 0;
	for (const result of results) {
		if (result.status === 'rejected') {
			expect(result.reason).toMatchObject({ statusCode: 409 });
		} else {
			const entries = Array.isArray(result.value) ? result.value : [result.value];
			completed += entries.filter(entry => entry?.isCompleted).length;
		}
	}
	expect({ completed, gold: (await gold()) - before, pies: await pies() }).toEqual({
		completed: 1,
		gold: 2000,
		pies: 1
	});
	expect(await kill()).toBeNull();
	expect(await state()).toMatchObject({ progression: 1, tracking: 0, isCompleted: true });
	expect(await prisma.gameLog.count({ where: { userId, type: GameLogType.MissionFinished } })).toBe(1);
});

it('tracks partial progress and gives each group member one matching kill', async () => {
	const { dinozId, state, gold, pies, kill, addMember } = await setup(0);
	const other = await addMember();
	const before = await gold();
	await kill();
	expect(await state()).toMatchObject({ progression: 0, tracking: 1, isCompleted: false });
	expect(await gold()).toBe(before);
	expect(await pies()).toBe(0);
	await prisma.$transaction(tx =>
		advanceGroupDinozMissionsOnFightWon(tx, {
			dinozIds: [dinozId, other.dinozId],
			defeatedMonsterKeys: ['goupi', 'goupi'],
			place: PlaceEnum.DINOVILLE
		})
	);
	expect(await state()).toMatchObject({ isCompleted: true });
	expect(await prisma.dinozMissions.findUniqueOrThrow({ where: { id: other.id } })).toMatchObject({
		tracking: 1,
		isCompleted: false
	});
	expect(await gold()).toBe(before + 2000);
	expect(await pies()).toBe(1);
});

it('does not skip the next goal when an arrival is repeated', async () => {
	const { dinozId, state } = await setup(0, 'move');
	const arrive = () =>
		prisma.$transaction(tx => advanceDinozMissionOnMove(tx, { dinozId, place: PlaceEnum.UNIVERSITE }));
	expect(await arrive()).toMatchObject({ progression: 1, isCompleted: false });
	expect(await arrive()).toBeNull();
	expect(await state()).toMatchObject({ progression: 1, tracking: 0, isCompleted: false });
});

it('rolls back the mission and item if the gold credit fails', async () => {
	const { userId, kill, state, pies } = await setup();
	await prisma.userWallet.deleteMany({ where: { userId, type: 'GOLD' } });
	await expect(kill()).rejects.toMatchObject({ code: 'P2025' });
	expect(await state()).toMatchObject({ progression: 0, tracking: 1, isCompleted: false });
	expect(await pies()).toBe(0);
});
