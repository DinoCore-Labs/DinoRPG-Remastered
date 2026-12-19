import { prisma } from '../../prisma.js';

export function addItemToInventory(
	userId: string,
	itemId: number,
	quantity: number,
	db: Pick<typeof prisma, 'userItems'> = prisma
) {
	return db.userItems.upsert({
		where: { itemId_userId: { itemId, userId } },
		create: { userId, itemId, quantity: quantity },
		update: { quantity: { increment: quantity } }
	});
}
