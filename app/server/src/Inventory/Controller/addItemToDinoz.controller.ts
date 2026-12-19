import { prisma } from '../../prisma.js';

export function addItemToDinoz(dinozId: number, itemId: number, db: Pick<typeof prisma, 'dinozItems'> = prisma) {
	return db.dinozItems.create({
		data: {
			dinozId,
			itemId
		}
	});
}
