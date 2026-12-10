import { GameEvent } from '@dinorpg/core/models/game/gameEvents.js';
import { beforeEach, describe, expect, it } from 'vitest';

import {
	getEventEdition,
	getUserEventTracking,
	getUtcDayStart,
	incrementUserEventProgression,
	resetChristmasDailyProgress
} from '../../src/Events/Service/eventTracking.service.js';
import { prisma } from '../../src/prisma.js';
import { getPlayerEventRanking } from '../../src/Ranking/Controller/getEventRanking.controller.js';
import { cleanDatabase } from '../helpers/database.js';
import { createTestUser } from '../helpers/factories/user.factory.js';

beforeEach(async () => {
	await cleanDatabase();
});

describe('Christmas daily progression reset', () => {
	const eventId = GameEvent.CHRISTMAS;
	async function createTracking(
		userId: string,
		daily: number,
		total: number,
		updatedAt: Date,
		edition = getEventEdition()
	) {
		return prisma.userEventTracking.create({
			data: {
				userId,
				eventId,
				edition,
				daily,
				total,
				updatedAt
			}
		});
	}

	it('resets yesterday kills without changing the total', async () => {
		const user = await createTestUser({ withTutorial: false });
		const now = new Date();
		const yesterday = new Date(getUtcDayStart(now).getTime() - 1);
		const tracking = await createTracking(user.id, 128, 1452, yesterday);
		await resetChristmasDailyProgress(now);
		const updated = await prisma.userEventTracking.findUniqueOrThrow({
			where: { id: tracking.id }
		});
		expect(updated.daily).toBe(0);
		expect(updated.total).toBe(1452);
	});

	it('preserves kills already recorded today', async () => {
		const user = await createTestUser({ withTutorial: false });
		const tracking = await createTracking(user.id, 12, 1464, new Date());
		await resetChristmasDailyProgress();
		const updated = await prisma.userEventTracking.findUniqueOrThrow({
			where: { id: tracking.id }
		});
		expect(updated.daily).toBe(12);
		expect(updated.total).toBe(1464);
	});

	it('returns zero daily kills before the scheduled reset', async () => {
		const user = await createTestUser({ withTutorial: false });
		const yesterday = new Date(getUtcDayStart().getTime() - 1);
		await createTracking(user.id, 128, 1452, yesterday);
		const tracking = await getUserEventTracking(user.id, eventId);
		expect(tracking?.daily).toBe(0);
		expect(tracking?.total).toBe(1452);
	});

	it('returns zero daily kills in the current ranking', async () => {
		const user = await createTestUser({ withTutorial: false });
		const yesterday = new Date(getUtcDayStart().getTime() - 1);
		await createTracking(user.id, 128, 1452, yesterday);
		const ranking = await getPlayerEventRanking(eventId);
		expect(ranking.ranking[0]).toMatchObject({
			dailyKills: 0,
			totalKills: 1452
		});
	});

	it('starts at one when the first Piglou is killed after midnight', async () => {
		const user = await createTestUser({ withTutorial: false });
		const yesterday = new Date(getUtcDayStart().getTime() - 1);
		await createTracking(user.id, 128, 1452, yesterday);
		await incrementUserEventProgression(user.id, eventId, 1);
		const tracking = await getUserEventTracking(user.id, eventId);
		expect(tracking?.daily).toBe(1);
		expect(tracking?.total).toBe(1453);
		await resetChristmasDailyProgress();
		const afterReset = await getUserEventTracking(user.id, eventId);
		expect(afterReset?.daily).toBe(1);
		expect(afterReset?.total).toBe(1453);
	});

	it('increments an existing counter during the same day', async () => {
		const user = await createTestUser({ withTutorial: false });
		await createTracking(user.id, 12, 1464, new Date());
		await incrementUserEventProgression(user.id, eventId, 1);
		const tracking = await getUserEventTracking(user.id, eventId);
		expect(tracking?.daily).toBe(13);
		expect(tracking?.total).toBe(1465);
	});

	it('does not modify previous Christmas editions', async () => {
		const user = await createTestUser({ withTutorial: false });

		const tracking = await createTracking(
			user.id,
			50,
			2500,
			new Date(getUtcDayStart().getTime() - 1),
			getEventEdition() - 1
		);
		await resetChristmasDailyProgress();
		const unchanged = await prisma.userEventTracking.findUniqueOrThrow({
			where: { id: tracking.id }
		});
		expect(unchanged.daily).toBe(50);
		expect(unchanged.total).toBe(2500);
	});
});
