import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';

import { Prisma } from '../../../../prisma/index.js';
import { prisma } from '../../prisma.js';
import { withCommitEffects } from '../../transaction.js';

export async function runDirectFight<T>(
	userId: string,
	work: (tx: Prisma.TransactionClient) => Promise<T>,
	onError: (error: unknown) => void
): Promise<T> {
	return withCommitEffects(async () => {
		try {
			return await prisma.$transaction(
				async tx => {
					// The leader and its followers can be selected by overlapping requests.
					const key = `fight:${userId}`;
					await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0::bigint))`;
					return work(tx);
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15000 }
			);
		} catch (error) {
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
				throw new ExpectedError('Fight conflict', { statusCode: 409 });
			}
			throw error;
		}
	}, onError);
}

export async function claimFightActions(
	tx: Prisma.TransactionClient,
	userId: string,
	team: { id: number; placeId: number; leaderId: number | null; life: number }[]
) {
	if (!team.length) throw new ExpectedError('missingIrma', { statusCode: 409 });
	const claimed = await tx.dinoz.updateMany({
		where: {
			userId,
			fight: true,
			state: null,
			OR: team.map(({ id, placeId, leaderId, life }) => ({ id, placeId, leaderId, life }))
		},
		data: { fight: false }
	});
	if (claimed.count !== team.length) throw new ExpectedError('missingIrma', { statusCode: 409 });
}
