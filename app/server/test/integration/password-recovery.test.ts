import bcrypt from 'bcrypt';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { accountSecurityCleanupJob } from '../../src/jobs/handlers/accountSecurityCleanup.js';
import { prisma } from '../../src/prisma.js';
import buildServer from '../../src/server.js';
import { generateSecurityToken } from '../../src/User/Service/securityToken.service.js';
import { createAuthCookie } from '../helpers/auth.js';
import { cleanDatabase } from '../helpers/database.js';
import { createTestUser } from '../helpers/factories/user.factory.js';

vi.hoisted(() => {
	vi.stubEnv('ACCOUNT_RECOVERY_ENABLED', 'true');
	vi.stubEnv('SECURITY_RATE_LIMIT_SECRET', 'test_security_rate_limit_secret_1234567890');
	vi.stubEnv('SMTP_HOST', 'smtp.example.invalid');
	vi.stubEnv('SMTP_PORT', '465');
	vi.stubEnv('SMTP_SECURE', 'true');
	vi.stubEnv('SMTP_USER', 'test@example.invalid');
	vi.stubEnv('SMTP_PASSWORD', 'test-only-password');
	vi.stubEnv('SMTP_FROM', 'test@example.invalid');
	vi.stubEnv('SMTP_FROM_NAME', 'DinoRPG Test');
});

vi.mock('../../src/Mail/Service/securityMail.service.js', () => ({
	sendSecurityMail: vi.fn().mockResolvedValue(undefined)
}));

let server: FastifyInstance;

const NEW_PASSWORD = 'New-DinoRPG-Password-2026!';

async function createRecoveryUser() {
	const user = await createTestUser();
	return prisma.user.update({
		where: {
			id: user.id
		},
		data: {
			email: `${user.id}@example.com`,
			emailVerifiedAt: new Date(Date.now() - 48 * 60 * 60 * 1000)
		}
	});
}

async function createResetToken(userId: string, sessionVersion: number, expired = false) {
	const { token, tokenHash } = generateSecurityToken();
	await prisma.userSecurityToken.create({
		data: {
			userId,
			tokenHash,
			type: 'PASSWORD_RESET',
			issuedSessionVersion: sessionVersion,
			expiresAt: new Date(Date.now() + (expired ? -60_000 : 1_800_000))
		}
	});
	return token;
}

function resetPassword(token: string) {
	return server.inject({
		method: 'POST',
		url: '/api/users/password/reset',
		payload: {
			token,
			newPassword: NEW_PASSWORD,
			confirmPassword: NEW_PASSWORD
		}
	});
}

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
	try {
		await server?.close();
	} finally {
		vi.unstubAllEnvs();
	}
});

describe('password recovery', () => {
	it('resets the password with a valid token', async () => {
		const user = await createRecoveryUser();
		const token = await createResetToken(user.id, user.sessionVersion);
		const response = await resetPassword(token);
		expect(response.statusCode).toBe(204);
		const updated = await prisma.user.findUniqueOrThrow({
			where: {
				id: user.id
			}
		});
		expect(await bcrypt.compare(NEW_PASSWORD, updated.password)).toBe(true);
		expect(updated.sessionVersion).toBe(user.sessionVersion + 1);
	});

	it('rejects an expired token', async () => {
		const user = await createRecoveryUser();
		const token = await createResetToken(user.id, user.sessionVersion, true);
		const response = await resetPassword(token);
		expect(response.statusCode).toBe(400);
	});

	it('prevents token reuse', async () => {
		const user = await createRecoveryUser();
		const token = await createResetToken(user.id, user.sessionVersion);
		const first = await resetPassword(token);
		const second = await resetPassword(token);
		expect(first.statusCode).toBe(204);
		expect(second.statusCode).toBe(400);
	});

	it('prevents concurrent token consumption', async () => {
		const user = await createRecoveryUser();
		const token = await createResetToken(user.id, user.sessionVersion);
		const results = await Promise.all([resetPassword(token), resetPassword(token)]);
		expect(results.map(result => result.statusCode).sort()).toEqual([204, 400]);
	});

	it('invalidates previously issued JWTs', async () => {
		const user = await createRecoveryUser();
		const oldCookie = createAuthCookie(server, user);
		const token = await createResetToken(user.id, user.sessionVersion);
		const reset = await resetPassword(token);
		expect(reset.statusCode).toBe(204);
		const response = await server.inject({
			method: 'GET',
			url: '/api/users/me',
			headers: {
				cookie: oldCookie
			}
		});
		expect(response.statusCode).toBe(401);
	});

	it('rejects tokens created before session invalidation', async () => {
		const user = await createRecoveryUser();
		const token = await createResetToken(user.id, user.sessionVersion);
		await prisma.user.update({
			where: {
				id: user.id
			},
			data: {
				sessionVersion: {
					increment: 1
				}
			}
		});
		const response = await resetPassword(token);
		expect(response.statusCode).toBe(400);
	});

	it('rejects administrator password recovery', async () => {
		const user = await createRecoveryUser();
		const token = await createResetToken(user.id, user.sessionVersion);
		await prisma.user.update({
			where: {
				id: user.id
			},
			data: {
				role: 'ADMIN'
			}
		});
		const response = await resetPassword(token);
		expect(response.statusCode).toBe(400);
	});

	it('automatically removes expired tokens', async () => {
		const user = await createRecoveryUser();
		await createResetToken(user.id, user.sessionVersion, true);
		await accountSecurityCleanupJob();
		const tokens = await prisma.userSecurityToken.findMany({
			where: {
				userId: user.id
			}
		});
		expect(tokens).toHaveLength(0);
	});
});
