import { GAME_RULES_VERSION } from '@dinorpg/core/models/game/gameRules.js';
import fjwt from '@fastify/jwt';
import Fastify from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ACCESS_TOKEN_COOKIE } from '../../src/config/cookie.js';
import { registerDeviceCookie } from '../../src/config/deviceCookie.js';
import gameConfig from '../../src/config/game.config.js';
import { waitForPendingGameLogs } from '../../src/Gamelog/Controller/gamelog.controller.js';
import { prisma } from '../../src/prisma.js';
import { createUser } from '../../src/User/Controller/createUser.controller.js';
import type { CreateUserInput } from '../../src/User/Schema/user.schema.js';
import { cleanDatabase } from '../helpers/database.js';
import { TEST_USER_PASSWORD } from '../helpers/factories/user.factory.js';

const server = Fastify();
let cookie: string;
beforeAll(async () => {
	vi.stubEnv('DEVICE_TOKEN_SECRET', 'test-only-device-token');
	vi.stubEnv('IP_TOKEN_SECRET', 'test-only-ip-token');
	vi.stubEnv('MAX_ACCOUNTS_PER_DEVICE_PER_MONTH', '2');
	vi.stubEnv('MAX_ACCOUNTS_PER_IP_PER_MONTH', '3');
	await registerDeviceCookie(server, 'test_device', 'test-only-cookie-secret-for-signup', true);
	await server.register(fjwt, { secret: 'test-only-jwt-secret-for-signup' });
	server.addHook('preHandler', async req => {
		req.jwt = server.jwt;
	});
	server.get('/', async () => ({ ok: true }));
	server.post<{ Body: CreateUserInput }>('/register', createUser);
	await server.ready();
});
beforeEach(async () => {
	await cleanDatabase();
	const response = await server.inject({ method: 'GET', url: '/' });
	cookie = String(response.headers['set-cookie']).split(';')[0];
});
afterEach(async () => {
	vi.restoreAllMocks();
	await waitForPendingGameLogs();
});
afterAll(async () => {
	await server.close();
	vi.unstubAllEnvs();
});

function register(name: string) {
	return server.inject({
		method: 'POST',
		url: '/register',
		headers: { cookie },
		payload: { name, password: TEST_USER_PASSWORD, gameRulesVersion: GAME_RULES_VERSION }
	});
}

async function expectCounters(count: number) {
	const select = { count: true };
	const expected = count ? [{ count }] : [];
	expect(await prisma.signupDeviceMonthCounter.findMany({ select })).toEqual(expected);
	expect(await prisma.signupIpMonthCounter.findMany({ select })).toEqual(expected);
}

describe('atomic signup', () => {
	it('creates a complete account and only returns public fields', async () => {
		const res = await register('NewPlayer');
		expect(res.statusCode).toBe(201);
		const user = await prisma.user.findUniqueOrThrow({
			where: { name: 'NewPlayer' },
			include: { profile: true, ranking: true, wallets: true, items: true, scenarios: true }
		});
		expect(res.json()).toEqual({ id: user.id, name: user.name });
		expect(res.headers['set-cookie']).toContain(ACCESS_TOKEN_COOKIE + '=');
		expect(user.profile).toMatchObject({ language: null });
		expect(user.ranking).not.toBeNull();
		expect(user.wallets).toHaveLength(3);
		for (const item of gameConfig.general.starterPack) {
			expect(user.items).toContainEqual(expect.objectContaining({ itemId: item.itemId, quantity: item.quantity }));
		}
		expect(user.scenarios).toContainEqual(expect.objectContaining({ scenarioKey: 'tutorial', progression: 0 }));
		await expectCounters(1);
	});

	it('rolls back all writes and hides internal details when signing fails', async () => {
		vi.spyOn(server.jwt, 'sign').mockImplementationOnce(() => {
			throw new Error('private signing detail');
		});
		const res = await register('RetryPlayer');
		expect(res.statusCode).toBe(500);
		expect(res.json()).toEqual({ message: 'Internal Server Error' });
		expect(String(res.headers['set-cookie'])).not.toContain(ACCESS_TOKEN_COOKIE + '=');
		await waitForPendingGameLogs();
		expect(await prisma.gameLog.count()).toBe(0);
		expect(await prisma.user.count()).toBe(0);
		expect(await prisma.userWallet.count()).toBe(0);
		expect(await prisma.ranking.count()).toBe(0);
		expect(await prisma.userProfile.count()).toBe(0);
		expect(await prisma.userItems.count()).toBe(0);
		expect(await prisma.userScenario.count()).toBe(0);
		await expectCounters(0);
		expect((await register('RetryPlayer')).statusCode).toBe(201);
		await expectCounters(1);
	});

	it('charges only successful signups under contention and keeps the monthly limit', async () => {
		const responses = await Promise.all([register('SamePlayer'), register('SamePlayer')]);
		expect(responses.map(res => res.statusCode).sort()).toEqual([201, 401]);
		expect(responses.find(res => res.statusCode === 401)?.json()).toEqual({
			message: 'User already exists with this name'
		});
		await expectCounters(1);
		expect((await register('SecondPlayer')).statusCode).toBe(201);
		expect((await register('ThirdPlayer')).statusCode).toBe(429);
		expect(await prisma.user.count()).toBe(2);
		await expectCounters(2);
	});
});
