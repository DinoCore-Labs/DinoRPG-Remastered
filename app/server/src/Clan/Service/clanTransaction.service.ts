import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';

import { Prisma } from '../../../../prisma/index.js';
import { prisma } from '../../prisma.js';

export async function runClanTransaction<T>(callback: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			return await prisma.$transaction(callback, {
				isolationLevel: Prisma.TransactionIsolationLevel.Serializable
			});
		} catch (error) {
			const retryable =
				error instanceof Prisma.PrismaClientKnownRequestError && (error.code === 'P2034' || error.code === 'P2002');

			if (!retryable) {
				throw error;
			}

			if (attempt === 2) {
				break;
			}
		}
	}
	throw new ExpectedError('clanIngredientRequest.concurrentUpdate', {
		statusCode: 409
	});
}
