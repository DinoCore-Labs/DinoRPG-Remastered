import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '../../src/prisma.js';
import buildServer from '../../src/server.js';
import { createAuthCookie } from '../helpers/auth.js';
import { cleanDatabase } from '../helpers/database.js';
import { createTestDinoz } from '../helpers/factories/dinoz.factory.js';
import { createTestUser } from '../helpers/factories/user.factory.js';

let server: FastifyInstance;

beforeAll(async () => {
	server = await buildServer({
		startBackgroundJobs: false
	});
	await server.ready();
});

beforeEach(async () => {
	await cleanDatabase();
});

afterAll(async () => {
	await server?.close();
});

async function setup(placeId: PlaceEnum) {
	const user = await createTestUser({ withTutorial: false });
	const dinoz = await createTestDinoz({ userId: user.id, placeId, canRename: false });
	const headers = { cookie: createAuthCookie(server, user) };
	return {
		moveAway: () => prisma.dinoz.update({ where: { id: dinoz.id }, data: { placeId: PlaceEnum.DINOVILLE } }),
		dialog: (action: string) =>
			server.inject({
				method: 'POST',
				url: `/api/dialog/papy_joe/${action}?dinozId=${dinoz.id}`,
				headers,
				payload: action === 'start' ? undefined : { phaseId: 'begin' }
			}),
		missions: (path: string, method: 'GET' | 'POST' = 'GET') =>
			server.inject({ method, url: `/api/missions/dinoz/${dinoz.id}/${path}`, headers })
	};
}

describe('NPC location checks', () => {
	it('refuses direct access to a remote dialogue and its mission offers', async () => {
		const { dialog, missions } = await setup(PlaceEnum.DINOVILLE);
		expect((await dialog('start')).statusCode).toBe(403);
		expect((await missions('groups/papy_joe')).statusCode).toBe(403);
		expect((await missions('mission/fish')).statusCode).toBe(403);
		expect((await missions('mission/fish/start', 'POST')).statusCode).toBe(403);
		expect(await prisma.dinozMissions.count()).toBe(0);
	});

	it('rechecks the location after opening a valid dialogue and mission list', async () => {
		const { dialog, missions, moveAway } = await setup(PlaceEnum.PAPY_JOE);
		expect((await dialog('start')).statusCode).toBe(200);
		expect((await dialog('links/missions')).statusCode).toBe(200);
		expect((await missions('groups/papy_joe')).statusCode).toBe(200);
		expect((await missions('mission/fish')).statusCode).toBe(200);
		await moveAway();
		expect((await dialog('resume')).statusCode).toBe(403);
		expect((await dialog('links/missions')).statusCode).toBe(403);
		expect((await missions('groups/papy_joe')).statusCode).toBe(403);
		expect((await missions('mission/fish/start', 'POST')).statusCode).toBe(403);
		expect(await prisma.dinozMissions.count()).toBe(0);
	});

	it('keeps the active mission accessible from the Dinoz HUD after leaving', async () => {
		const { missions, moveAway } = await setup(PlaceEnum.PAPY_JOE);
		expect((await missions('mission/fish/start', 'POST')).statusCode).toBe(200);
		await moveAway();
		expect((await missions('groups/papy_joe')).statusCode).toBe(403);
		const detail = await missions('mission/fish');
		expect(detail.statusCode).toBe(200);
		expect(detail.json().status).toBe('IN_PROGRESS');
		expect((await missions('mission/fish/stop', 'POST')).statusCode).toBe(200);
	});
});
