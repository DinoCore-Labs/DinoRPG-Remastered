import { createHash, randomBytes } from 'node:crypto';

import type { Prisma, UserSecurityTokenType } from '../../../../prisma/index.js';

export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

export function hashSecurityToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

export function generateSecurityToken() {
	const token = randomBytes(32).toString('base64url');
	return {
		token,
		tokenHash: hashSecurityToken(token)
	};
}

interface IssueSecurityTokenInput {
	userId: string;
	type: UserSecurityTokenType;
	sessionVersion: number;
	targetEmail?: string;
}

export async function issueSecurityToken(
	tx: Prisma.TransactionClient,
	input: IssueSecurityTokenInput
): Promise<string> {
	const { token, tokenHash } = generateSecurityToken();
	const now = new Date();
	const ttl = input.type === 'PASSWORD_RESET' ? PASSWORD_RESET_TTL_MS : EMAIL_VERIFICATION_TTL_MS;
	await tx.userSecurityToken.upsert({
		where: {
			userId_type: {
				userId: input.userId,
				type: input.type
			}
		},
		create: {
			userId: input.userId,
			type: input.type,
			tokenHash,
			targetEmail: input.targetEmail ?? null,
			issuedSessionVersion: input.sessionVersion,
			expiresAt: new Date(now.getTime() + ttl)
		},
		update: {
			tokenHash,
			targetEmail: input.targetEmail ?? null,
			issuedSessionVersion: input.sessionVersion,
			createdAt: now,
			expiresAt: new Date(now.getTime() + ttl)
		}
	});
	return token;
}
