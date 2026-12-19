import { prisma } from '../../prisma.js';

export const removeItem = async (
	userId: string,
	itemId: number,
	quantity: number,
	tx?: Pick<typeof prisma, 'userItems'>
) => {
	if (tx) {
		const spent = await tx.userItems.updateMany({
			where: { userId, itemId, quantity: { gte: quantity } },
			data: { quantity: { decrement: quantity } }
		});
		if (spent.count !== 1) throw new Error('Inventory changed during re-equipment');
		await tx.userItems.deleteMany({ where: { userId, itemId, quantity: 0 } });
		return;
	}
	const item = await prisma.userItems.update({
		where: {
			itemId_userId: {
				itemId,
				userId
			}
		},
		data: {
			quantity: {
				decrement: quantity
			}
		}
	});

	// Delete item if quantity is <= 0
	if (item.quantity <= 0) {
		await prisma.userItems.delete({
			where: {
				itemId_userId: {
					itemId,
					userId
				}
			}
		});
	}
};
