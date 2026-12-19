import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';

import { Prisma } from '../../../../prisma/index.js';
import { type CreateGameLogInput, safeCreateGameLog } from '../../Gamelog/Controller/gamelog.controller.js';
import { prisma } from '../../prisma.js';

export async function runGatherTransaction<T>(
	userId: string,
	work: (tx: Prisma.TransactionClient, logs: CreateGameLogInput[]) => Promise<T>
): Promise<T> {
	const logs: CreateGameLogInput[] = [];
	try {
		const result = await prisma.$transaction(
			async tx => {
				// Grids and tickets are shared by all Dinoz of the same player.
				const key = `gather:${userId}`;
				await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0::bigint))`;
				return work(tx, logs);
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
		);
		for (const log of logs) safeCreateGameLog(log);
		return result;
	} catch (error) {
		if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
			throw new ExpectedError('Gather conflict', { statusCode: 409 });
		}
		throw error;
	}
}
