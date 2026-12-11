import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import bcrypt from 'bcrypt';

import { loadConfig } from '../../config/config.js';
import { prisma } from '../../prisma.js';
import type { RequestEmailVerificationInput } from '../Schema/accountSecurity.schema.js';
import { invalidateSecurityTokens, lockSecurityUser } from './accountSecurityTransaction.service.js';
import { consumeSecurityRateLimit } from './securityRateLimiter.service.js';
import { hashSecurityToken, issueSecurityToken } from './securityToken.service.js';

const ONE_HOUR_MS = 60 * 60 * 1000;

export async function getAccountSecurity(userId: string) {
	const user = await prisma.user.findUniqueOrThrow({
		where: {
			id: userId
		},
		select: {
			role: true,
			email: true,
			emailVerifiedAt: true,
			sessionVersion: true
		}
	});
	const pending = await prisma.userSecurityToken.findFirst({
		where: {
			userId,
			type: {
				in: ['EMAIL_VERIFICATION', 'EMAIL_CHANGE']
			},
			issuedSessionVersion: user.sessionVersion,
			expiresAt: {
				gt: new Date()
			}
		},
		orderBy: {
			createdAt: 'desc'
		},
		select: {
			targetEmail: true,
			expiresAt: true
		}
	});
	return {
		enabled: loadConfig().accountSecurity.enabled && user.role === 'PLAYER',
		email: user.email,
		emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
		pendingEmail: pending?.targetEmail ?? null,
		pendingEmailExpiresAt: pending?.expiresAt.toISOString() ?? null
	};
}

export async function requestEmailVerification(
	userId: string,
	sessionVersion: number,
	input: RequestEmailVerificationInput
) {
	if (!(await consumeSecurityRateLimit('email-verification-user', userId, 5, ONE_HOUR_MS))) {
		throw new ExpectedError('Security_rate_limit', { statusCode: 429 });
	}
	return prisma.$transaction(async tx => {
		const user = await lockSecurityUser(tx, userId);
		if (!user || user.sessionVersion !== sessionVersion || user.role !== 'PLAYER') {
			throw new ExpectedError('Security_operation_unavailable', { statusCode: 403 });
		}
		const passwordValid = await bcrypt.compare(input.password, user.password);
		if (!passwordValid) {
			throw new ExpectedError('Security_invalid_password', { statusCode: 400 });
		}
		if (user.email === input.email) {
			return null;
		}
		/*
		 * Ne pas révéler si l'adresse appartient
		 * déjà à un autre compte.
		 */
		const existingUser = await tx.user.findUnique({
			where: {
				email: input.email
			},
			select: {
				id: true
			}
		});
		if (existingUser) {
			return null;
		}
		const allowed = await consumeSecurityRateLimit('security-mail-recipient', input.email, 3, ONE_HOUR_MS);
		if (!allowed) {
			return null;
		}
		await tx.userSecurityToken.deleteMany({
			where: {
				userId,
				type: {
					in: ['EMAIL_VERIFICATION', 'EMAIL_CHANGE']
				}
			}
		});
		const token = await issueSecurityToken(tx, {
			userId,
			type: user.email ? 'EMAIL_CHANGE' : 'EMAIL_VERIFICATION',
			sessionVersion: user.sessionVersion,
			targetEmail: input.email
		});
		return {
			email: input.email,
			token,
			language: input.language ?? user.profile?.language
		};
	});
}

export async function verifyEmail(token: string) {
	const tokenHash = hashSecurityToken(token);
	const candidate = await prisma.userSecurityToken.findUnique({
		where: {
			tokenHash
		},
		select: {
			userId: true
		}
	});
	if (!candidate) {
		return null;
	}
	try {
		return await prisma.$transaction(async tx => {
			const user = await lockSecurityUser(tx, candidate.userId);
			if (!user || user.role !== 'PLAYER') {
				return null;
			}
			const storedToken = await tx.userSecurityToken.findUnique({
				where: {
					tokenHash
				}
			});
			const now = new Date();
			if (
				!storedToken ||
				storedToken.userId !== user.id ||
				!storedToken.targetEmail ||
				storedToken.expiresAt <= now ||
				storedToken.issuedSessionVersion !== user.sessionVersion ||
				(storedToken.type !== 'EMAIL_VERIFICATION' && storedToken.type !== 'EMAIL_CHANGE')
			) {
				return null;
			}
			const consumed = await tx.userSecurityToken.deleteMany({
				where: {
					id: storedToken.id,
					tokenHash,
					expiresAt: {
						gt: now
					}
				}
			});
			if (consumed.count !== 1) {
				return null;
			}
			await tx.user.update({
				where: {
					id: user.id
				},
				data: {
					email: storedToken.targetEmail,
					emailVerifiedAt: now
				}
			});
			await invalidateSecurityTokens(tx, user.id);
			return {
				oldEmail: user.email,
				language: user.profile?.language
			};
		});
	} catch (error) {
		/*
		 * Deux comptes ont pu tenter de valider
		 * simultanément la même adresse.
		 */
		if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
			return null;
		}
		throw error;
	}
}

export async function removeVerifiedEmail(userId: string, sessionVersion: number, password: string) {
	return prisma.$transaction(async tx => {
		const user = await lockSecurityUser(tx, userId);
		if (!user || user.sessionVersion !== sessionVersion) {
			throw new ExpectedError('Invalid_credentials', { statusCode: 401 });
		}
		if (!(await bcrypt.compare(password, user.password))) {
			throw new ExpectedError('Security_invalid_password', { statusCode: 400 });
		}
		await tx.user.update({
			where: {
				id: userId
			},
			data: {
				email: null,
				emailVerifiedAt: null
			}
		});
		await invalidateSecurityTokens(tx, userId);
		return {
			oldEmail: user.email,
			language: user.profile?.language
		};
	});
}
