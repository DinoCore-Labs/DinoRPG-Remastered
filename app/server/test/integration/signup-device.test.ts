import { randomUUID } from 'crypto';
import Fastify from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { registerDeviceCookie } from '../../src/config/deviceCookie.js';
import { prisma } from '../../src/prisma.js';
import { enforceSignupLimits } from '../../src/User/Service/signupLimiter.service.js';
import { hmacToken } from '../../src/utils/signupLimits.js';
import { cleanDatabase } from '../helpers/database.js';

const server = Fastify();
const name = 'test_browser';
const deviceSecret = 'test-only-device-token';
const ip = '192.0.2.1';

beforeAll(async () => {
	vi.stubEnv('DEVICE_TOKEN_SECRET', deviceSecret);
	vi.stubEnv('IP_TOKEN_SECRET', 'test-only-ip-token');
	vi.stubEnv('MAX_ACCOUNTS_PER_DEVICE_PER_MONTH', '2');
	vi.stubEnv('MAX_ACCOUNTS_PER_IP_PER_MONTH', '3');
	await registerDeviceCookie(server, name, 'test-only-cookie-secret-for-signup', true);
	server.get('/', async () => ({ ok: true }));
	server.post('/signup', async req => {
		await enforceSignupLimits(req);
		return { ok: true };
	});
	await server.ready();
});

beforeEach(async () => {
	await cleanDatabase();
});

afterAll(async () => {
	await server.close();
	vi.unstubAllEnvs();
});

async function issue(cookie?: string) {
	const res = await server.inject({ method: 'GET', url: '/', headers: cookie ? { cookie } : {} });
	expect(res.statusCode).toBe(200);
	const header = String(res.headers['set-cookie']);
	expect(header).toContain(name + '=');
	expect(header).toContain('HttpOnly');
	expect(header).toContain('Secure');
	expect(header).toContain('SameSite=Lax');
	return header.split(';')[0];
}

function signup(cookie?: string, remoteAddress = ip) {
	return server.inject({ method: 'POST', url: '/signup', remoteAddress, headers: cookie ? { cookie } : {} });
}

describe('signup device verification', () => {
	it('requires the browser to return the cookie before counting a signup', async () => {
		const res = await signup();
		expect(res.statusCode).toBe(400);
		expect(res.headers['set-cookie']).toBeDefined();
		expect(await prisma.signupDeviceMonthCounter.count()).toBe(0);
		expect(await prisma.signupIpMonthCounter.count()).toBe(0);
	});

	it('rejects unsigned, tampered, wrong-name and signed malformed values', async () => {
		const valid = await issue();
		const bad = [
			name + '=' + randomUUID(),
			valid + 'x',
			valid.replace(name + '=', 'dz_device='),
			name + '=' + encodeURIComponent(server.signCookie('invalid'))
		];
		for (const cookie of bad) {
			const res = await signup(cookie);
			expect(res.statusCode).toBe(400);
			expect(res.headers['set-cookie']).toBeDefined();
		}
		expect(await prisma.signupDeviceMonthCounter.count()).toBe(0);
		expect(await prisma.signupIpMonthCounter.count()).toBe(0);
	});

	it('replaces legacy cookies without signing a client-chosen identifier', async () => {
		const legacy = randomUUID();
		const cookie = await issue(name + '=' + legacy);
		const verified = server.unsignCookie(decodeURIComponent(cookie.slice(name.length + 1)));
		if (!verified.valid) throw new Error('Invalid signature');
		expect(verified.value).not.toBe(legacy);
		expect(verified.value).toMatch(/^[a-f0-9-]{36}$/);
		const res = await signup(cookie);
		expect(res.statusCode).toBe(200);
		expect(res.headers['set-cookie']).toBeUndefined();
		const row = await prisma.signupDeviceMonthCounter.findFirstOrThrow();
		expect(row.deviceToken).toBe(hmacToken(deviceSecret, verified.value));
	});

	it('keeps the device quota across changes of network', async () => {
		const cookie = await issue();
		expect((await signup(cookie)).statusCode).toBe(200);
		expect((await signup(cookie, '192.0.2.2')).statusCode).toBe(200);
		expect((await signup(cookie, '192.0.2.3')).statusCode).toBe(429);
		expect(await prisma.signupIpMonthCounter.count()).toBe(2);
	});

	it('keeps the network quota across new cookies and rolls back a rejected device debit', async () => {
		for (let i = 0; i < 3; i++) expect((await signup(await issue())).statusCode).toBe(200);
		const cookie = await issue();
		expect((await signup(cookie, '::ffff:192.0.2.1')).statusCode).toBe(429);
		expect(await prisma.signupDeviceMonthCounter.count()).toBe(3);
		expect((await signup(cookie, '192.0.2.2')).statusCode).toBe(200);
	});

	it('limits simultaneous requests for the same browser', async () => {
		const cookie = await issue();
		const responses = await Promise.all(Array.from({ length: 5 }, () => signup(cookie)));
		expect(responses.map(res => res.statusCode).sort()).toEqual([200, 200, 429, 429, 429]);
		expect((await prisma.signupDeviceMonthCounter.findFirstOrThrow()).count).toBe(2);
		expect((await prisma.signupIpMonthCounter.findFirstOrThrow()).count).toBe(2);
	});

	it('limits simultaneous new browsers on the same network', async () => {
		const cookies = await Promise.all(Array.from({ length: 5 }, () => issue()));
		const responses = await Promise.all(cookies.map(cookie => signup(cookie)));
		expect(responses.map(res => res.statusCode).sort()).toEqual([200, 200, 200, 429, 429]);
		expect(await prisma.signupDeviceMonthCounter.count()).toBe(3);
	});
});
