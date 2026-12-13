import bcrypt from 'bcrypt';

import { prisma } from '../../prisma.js';
import { SALT_ROUNDS } from '../Controller/createUser.controller.js';
import type { ForgotPasswordInput, ResetPasswordInput } from '../Schema/accountSecurity.schema.js';
import { lockSecurityUser, replaceUserPassword } from './accountSecurityTransaction.service.js';
import { consumeSecurityRateLimit } from './securityRateLimiter.service.js';
import { hashSecurityToken, issueSecurityToken } from './securityToken.service.js';

const ONE_HOUR_MS = 60 * 60 * 1000;

/*
 * Un délai de sécurité s'applique après la validation
 * d'une nouvelle adresse.
 */
const EMAIL_SECURITY_DELAY_MS = 24 * ONE_HOUR_MS;

function isRecoveryEmailEligible(emailVerifiedAt: Date | null): boolean {
	return Boolean(emailVerifiedAt && Date.now() - emailVerifiedAt.getTime() >= EMAIL_SECURITY_DELAY_MS);
}

export async function requestPasswordReset(input: ForgotPasswordInput) {
	const allowed = await consumeSecurityRateLimit('security-mail-recipient', input.email, 3, ONE_HOUR_MS);
	if (!allowed) {
		return null;
	}
	const candidate = await prisma.user.findUnique({
		where: {
			email: input.email
		},
		select: {
			id: true
		}
	});
	if (!candidate) {
		return null;
	}
	return prisma.$transaction(async tx => {
		const user = await lockSecurityUser(tx, candidate.id);
		if (
			!user ||
			user.role !== 'PLAYER' ||
			!user.email ||
			user.email !== input.email ||
			!isRecoveryEmailEligible(user.emailVerifiedAt)
		) {
			return null;
		}
		const token = await issueSecurityToken(tx, {
			userId: user.id,
			type: 'PASSWORD_RESET',
			sessionVersion: user.sessionVersion
		});
		return {
			email: user.email,
			token,
			language: user.profile?.language ?? input.language
		};
	});
}

export async function resetPassword(input: ResetPasswordInput) {
	const tokenHash = hashSecurityToken(input.token);
	const candidate = await prisma.userSecurityToken.findUnique({
		where: {
			tokenHash
		},
		select: {
			userId: true,
			type: true,
			expiresAt: true
		}
	});
	if (!candidate || candidate.type !== 'PASSWORD_RESET' || candidate.expiresAt <= new Date()) {
		return null;
	}
	const passwordHash = await bcrypt.hash(input.newPassword, SALT_ROUNDS);
	return prisma.$transaction(async tx => {
		const user = await lockSecurityUser(tx, candidate.userId);
		if (!user || user.role !== 'PLAYER' || !user.email || !isRecoveryEmailEligible(user.emailVerifiedAt)) {
			return null;
		}
		const token = await tx.userSecurityToken.findUnique({
			where: {
				tokenHash
			}
		});
		const now = new Date();
		if (
			!token ||
			token.userId !== user.id ||
			token.type !== 'PASSWORD_RESET' ||
			token.expiresAt <= now ||
			token.issuedSessionVersion !== user.sessionVersion
		) {
			return null;
		}
		const consumed = await tx.userSecurityToken.deleteMany({
			where: {
				id: token.id,
				tokenHash,
				expiresAt: {
					gt: now
				}
			}
		});
		if (consumed.count !== 1) {
			return null;
		}
		await replaceUserPassword(tx, user.id, passwordHash);
		return {
			email: user.email,
			language: user.profile?.language
		};
	});
}
