import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';

import type { Prisma } from '../../../../prisma/index.js';

export async function updateGrid(
	tx: Prisma.TransactionClient,
	userId: string,
	previous: { id: number; grid: number[] },
	grid: number[]
) {
	const { count } = await tx.userGather.updateMany({
		where: { id: previous.id, userId, grid: { equals: previous.grid } },
		data: { grid }
	});
	if (count !== 1) {
		throw new ExpectedError('Gather grid changed', { statusCode: 409 });
	}
}
