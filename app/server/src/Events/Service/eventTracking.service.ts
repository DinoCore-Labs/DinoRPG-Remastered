import { GameEvent } from '@dinorpg/core/models/game/gameEvents.js';

import type { Prisma } from '../../../../prisma/index.js';
import { getGameCalendarYear } from '../../GameEvent/Service/gameEvent.service.js';
import { prisma } from '../../prisma.js';
import { joinTransaction } from '../../transaction.js';

export function getUtcDayStart(now = new Date()): Date {
	return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function getEffectiveDailyProgress(tracking: { daily: number; updatedAt: Date }, now = new Date()): number {
	return tracking.updatedAt < getUtcDayStart(now) ? 0 : tracking.daily;
}

export function getEventEdition(date = new Date()): number {
	return getGameCalendarYear(date);
}

export async function resetChristmasDailyProgress(now = new Date()) {
	return prisma.userEventTracking.updateMany({
		where: {
			eventId: GameEvent.CHRISTMAS,
			edition: getEventEdition(now),
			daily: { gt: 0 },
			updatedAt: { lt: getUtcDayStart(now) }
		},
		data: {
			daily: 0
		}
	});
}

export async function incrementUserEventProgression(
	userId: string,
	eventId: string,
	amount: number,
	edition = getEventEdition(),
	db?: Prisma.TransactionClient
) {
	const user = await (db ?? prisma).user.findUnique({
		where: {
			id: userId
		},
		select: {
			clan: {
				select: {
					id: true,
					name: true,
					langs: true
				}
			}
		}
	});
	await joinTransaction(db, async tx => {
		const now = new Date();
		// Reset an outdated daily counter before recording today's kills.
		const reset = await tx.userEventTracking.updateMany({
			where: {
				eventId,
				edition,
				userId,
				updatedAt: { lt: getUtcDayStart(now) }
			},
			data: {
				daily: amount,
				total: { increment: amount },
				updatedAt: now
			}
		});
		if (reset.count === 0) {
			await tx.userEventTracking.upsert({
				where: {
					eventId_edition_userId: {
						eventId,
						edition,
						userId
					}
				},
				create: {
					eventId,
					edition,
					userId,
					daily: amount,
					total: amount,
					updatedAt: now
				},
				update: {
					daily: { increment: amount },
					total: { increment: amount },
					updatedAt: now
				}
			});
		}
		if (user?.clan) {
			await tx.clanEventTracking.upsert({
				where: {
					eventId_edition_clanId: {
						eventId,
						edition,
						clanId: user.clan.id
					}
				},
				create: {
					eventId,
					edition,
					clanId: user.clan.id,
					clanName: user.clan.name,
					clanLangs: user.clan.langs,
					total: amount
				},
				update: {
					total: {
						increment: amount
					}
				}
			});
		}
	});
}

export async function getUserEventTracking(
	userId: string,
	eventId: string,
	edition = getEventEdition(),
	db: Prisma.TransactionClient = prisma
) {
	const tracking = await db.userEventTracking.findUnique({
		where: {
			eventId_edition_userId: {
				eventId,
				edition,
				userId
			}
		}
	});
	if (!tracking) return null;
	return {
		...tracking,
		daily: getEffectiveDailyProgress(tracking)
	};
}
