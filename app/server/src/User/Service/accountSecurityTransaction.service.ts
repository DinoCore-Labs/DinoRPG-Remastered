import type { Prisma } from '../../../../prisma/index.js';

export async function lockSecurityUser(tx: Prisma.TransactionClient, userId: string) {
	const rows = await tx.$queryRaw<{ id: string }[]>`
		SELECT "id"
		FROM "User"
		WHERE "id" = ${userId}::uuid
		FOR UPDATE
	`;
	if (rows.length === 0) {
		return null;
	}
	return tx.user.findUnique({
		where: {
			id: userId
		},
		select: {
			id: true,
			role: true,
			password: true,
			email: true,
			emailVerifiedAt: true,
			sessionVersion: true,
			profile: {
				select: {
					language: true
				}
			}
		}
	});
}

export async function invalidateSecurityTokens(tx: Prisma.TransactionClient, userId: string): Promise<void> {
	await tx.userSecurityToken.deleteMany({
		where: {
			userId
		}
	});
}

export async function replaceUserPassword(
	tx: Prisma.TransactionClient,
	userId: string,
	hashedPassword: string
): Promise<void> {
	await tx.user.update({
		where: {
			id: userId
		},
		data: {
			password: hashedPassword,
			sessionVersion: {
				increment: 1
			}
		}
	});
	await invalidateSecurityTokens(tx, userId);
}
