import { Prisma } from '../../../../prisma/index.js';

export async function createGrid(tx: Prisma.TransactionClient, grid: Prisma.UserGatherCreateInput) {
	return tx.userGather.create({
		data: grid,
		include: {
			user: { select: { id: true } }
		}
	});
}
