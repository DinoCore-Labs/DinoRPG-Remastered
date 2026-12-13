import bcrypt from 'bcrypt';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { accountSecurityCleanupJob } from '../../src/jobs/handlers/accountSecurityCleanup.js';
import { prisma } from '../../src/prisma.js';
import buildServer from '../../src/server.js';
import {
	getAccountSecurity,
	requestEmailVerification,
	verifyEmail
} from '../../src/User/Service/emailVerification.service.js';
import { requestPasswordReset } from '../../src/User/Service/passwordRecovery.service.js';
import { generateSecurityToken } from '../../src/User/Service/securityToken.service.js';
import { createAuthCookie } from '../helpers/auth.js';
import { cleanDatabase } from '../helpers/database.js';
import { createTestUser, TEST_USER_PASSWORD } from '../helpers/factories/user.factory.js';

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

	it.each(['PLAYER', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN'] as const)(
		'allows email verification and password recovery for %s accounts',
		async role => {
			const user = await createTestUser({ role });
			const email = `${user.id}@example.com`;
			// Email management is available for every role
			const security = await getAccountSecurity(user.id);
			expect(security.enabled).toBe(true);
			expect(security.email).toBeNull();
			// Request email verification
			const verification = await requestEmailVerification(user.id, user.sessionVersion, {
				email,
				password: TEST_USER_PASSWORD,
				language: 'FR'
			});
			expect(verification).not.toBeNull();
			if (!verification) {
				throw new Error('Email verification token was not issued');
			}
			// Verify the email address
			const verified = await verifyEmail(verification.token);
			expect(verified).not.toBeNull();
			const verifiedUser = await prisma.user.findUniqueOrThrow({
				where: {
					id: user.id
				}
			});
			expect(verifiedUser.email).toBe(email);
			expect(verifiedUser.emailVerifiedAt).not.toBeNull();
			// Recovery must remain unavailable during the security delay
			const earlyRecovery = await requestPasswordReset({
				email,
				language: 'FR'
			});
			expect(earlyRecovery).toBeNull();
			// Simulate the expiration of the 24-hour security delay
			await prisma.user.update({
				where: {
					id: user.id
				},
				data: {
					emailVerifiedAt: new Date(Date.now() - 48 * 60 * 60 * 1000)
				}
			});
			// Request password recovery
			const recovery = await requestPasswordReset({
				email,
				language: 'FR'
			});
			expect(recovery).not.toBeNull();
			if (!recovery) {
				throw new Error('Password reset token was not issued');
			}
			// Reset the password
			const result = await resetPasswordService({
				token: recovery.token,
				newPassword: NEW_PASSWORD,
				confirmPassword: NEW_PASSWORD
			});
			expect(result).not.toBeNull();
			const updated = await prisma.user.findUniqueOrThrow({
				where: {
					id: user.id
				}
			});
			expect(await bcrypt.compare(NEW_PASSWORD, updated.password)).toBe(true);
			expect(await bcrypt.compare(TEST_USER_PASSWORD, updated.password)).toBe(false);
			// Password recovery must never modify the account role
			expect(updated.role).toBe(role);
			// Previously issued sessions must be invalidated
			expect(updated.sessionVersion).toBe(user.sessionVersion + 1);
			// Security tokens must be removed
			expect(
				await prisma.userSecurityToken.count({
					where: {
						userId: user.id
					}
				})
			).toBe(0);
		}
	);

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
function resetPasswordService(arg0: { token: any; newPassword: string; confirmPassword: string }) {
	throw new Error('Function not implemented.');
}
