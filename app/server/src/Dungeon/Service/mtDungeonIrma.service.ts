/** Dungeon-only action restoration. Prioritizes each exhausted member's daily actions
 * (`remaining > 0`) before spending a real Irma Potion (`remaining <= 0`).
 * The run revision and all item/action mutations share one serializable transaction.
 */
import { StatTracking } from '@dinorpg/core/models/enums/StatsTracking.js';
import { Item, itemList } from '@dinorpg/core/models/items/itemList.js';

import { Prisma } from '../../../../prisma/index.js';
import { prisma } from '../../prisma.js';
import { mtDungeonDependencies } from './mtDungeonRuntime.service.js';
import type { MtSessionIdentity } from './mtDungeonSession.service.js';

export class MtDungeonIrmaError extends Error {
	constructor(
		public readonly code:
			'not-found' | 'conflict' | 'party-defeated' | 'invalid-party' | 'actions-ready' | 'not-enough-irma'
	) {
		super(`MT dungeon Irma: ${code}`);
	}
}

export async function useMtDungeonIrma(
	identity: MtSessionIdentity,
	revision: number
): Promise<{ used: number; dailyUsed: number; stock: number }> {
	if (!Number.isSafeInteger(revision) || revision < 0) throw new MtDungeonIrmaError('conflict');
	const deps = mtDungeonDependencies();
	return deps
		.withLock(identity.userId, async () =>
			prisma.$transaction(
				async tx => {
					const run = await tx.mtDungeonRun.findFirst({
						where: {
							userId: identity.userId,
							leaderDinozId: identity.leaderDinozId,
							leaderDinoz: { userId: identity.userId }
						},
						select: { id: true, revision: true }
					});
					if (!run) throw new MtDungeonIrmaError('not-found');
					if (run.revision !== revision) throw new MtDungeonIrmaError('conflict');
					const members = await tx.dinoz.findMany({
						where: {
							userId: identity.userId,
							OR: [{ id: identity.leaderDinozId }, { leaderId: identity.leaderDinozId }]
						},
						select: { id: true, leaderId: true, life: true, fight: true, remaining: true }
					});
					if (!members.some(member => member.id === identity.leaderDinozId && member.leaderId === null))
						throw new MtDungeonIrmaError('invalid-party');
					if (members.every(member => member.life <= 0)) throw new MtDungeonIrmaError('party-defeated');
					const exhausted = members.filter(member => member.life > 0 && !member.fight);
					if (!exhausted.length) throw new MtDungeonIrmaError('actions-ready');
					const dailyIds = exhausted.filter(member => member.remaining > 0).map(member => member.id);
					const irmaIds = exhausted.filter(member => member.remaining <= 0).map(member => member.id);
					const irmaId = itemList[Item.POTION_IRMA].itemId;
					const stock = await tx.userItems.findUnique({
						where: { itemId_userId: { itemId: irmaId, userId: identity.userId } },
						select: { quantity: true }
					});
					const currentStock = stock?.quantity ?? 0;
					if (irmaIds.length > 0) {
						if (currentStock < irmaIds.length) throw new MtDungeonIrmaError('not-enough-irma');
						const spent = await tx.userItems.updateMany({
							where: { itemId: irmaId, userId: identity.userId, quantity: { gte: irmaIds.length } },
							data: { quantity: { decrement: irmaIds.length } }
						});
						if (spent.count !== 1) throw new MtDungeonIrmaError('conflict');
						const restoredIrma = await tx.dinoz.updateMany({
							where: { userId: identity.userId, id: { in: irmaIds }, fight: false },
							data: { fight: true, gather: true }
						});
						if (restoredIrma.count !== irmaIds.length) throw new MtDungeonIrmaError('conflict');
						await tx.userTracking.upsert({
							where: { stat_userId: { stat: StatTracking.ITEM_USED, userId: identity.userId } },
							update: { quantity: { increment: irmaIds.length } },
							create: { stat: StatTracking.ITEM_USED, userId: identity.userId, quantity: irmaIds.length }
						});
					}
					if (dailyIds.length > 0) {
						const restoredDaily = await tx.dinoz.updateMany({
							where: { userId: identity.userId, id: { in: dailyIds }, fight: false, remaining: { gt: 0 } },
							data: { fight: true, gather: true, remaining: { decrement: 1 } }
						});
						if (restoredDaily.count !== dailyIds.length) throw new MtDungeonIrmaError('conflict');
					}
					return { used: irmaIds.length, dailyUsed: dailyIds.length, stock: currentStock - irmaIds.length };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
			)
		)
		.catch(error => {
			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034')
				throw new MtDungeonIrmaError('conflict');
			throw error;
		});
}
