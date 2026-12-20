import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';

import type { Prisma } from '../../../../prisma/index.js';

// Le Dinoz ne peut pas changer de lieu entre la vérification et les effets du PNJ.
export async function lockDinozPlace(tx: Prisma.TransactionClient, userId: string, dinozId: number): Promise<number> {
	const [dinoz] = await tx.$queryRaw<{ placeId: number }[]>`
		SELECT "placeId" FROM "Dinoz"
		WHERE id = ${dinozId} AND "userId" = ${userId}::uuid
		FOR UPDATE
	`;
	if (!dinoz) {
		throw new ExpectedError(`You are not allowed to access dinoz "${dinozId}"`, { statusCode: 403 });
	}
	return dinoz.placeId;
}
