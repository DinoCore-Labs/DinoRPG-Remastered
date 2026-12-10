import gameConfig from '../../config/game.config.js';
import { getEffectiveDailyProgress, getEventEdition } from '../../Events/Service/eventTracking.service.js';
import { getGameEventDateRange } from '../../GameEvent/Service/gameEvent.service.js';
import { prisma } from '../../prisma.js';

function getDaysSinceEventStart(eventId: string, edition: number): number {
	const eventDetails = gameConfig.events.find(event => event.event === eventId);
	if (!eventDetails) {
		return 1;
	}
	const referenceDate = new Date(Date.UTC(edition, 11, 31, 12));
	const range = getGameEventDateRange(eventDetails, referenceDate);
	if (!range) {
		return 1;
	}
	const startDate = Date.UTC(range.start.year, range.start.month - 1, range.start.day);
	const endDate = Date.UTC(range.end.year, range.end.month - 1, range.end.day);
	const now = new Date();
	const currentDate =
		edition === now.getUTCFullYear()
			? Math.min(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()), endDate)
			: endDate;
	const diffTime = currentDate - startDate;
	if (diffTime < 0) {
		return 1;
	}
	return Math.max(1, Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1);
}

export async function getPlayerEventRanking(
	eventId: string,
	page: number = 1,
	pageSize: number = 50,
	edition = getEventEdition()
) {
	const skip = (page - 1) * pageSize;
	const trackings = await prisma.userEventTracking.findMany({
		where: { eventId, edition },
		orderBy: { total: 'desc' },
		skip,
		take: pageSize,
		include: {
			user: {
				select: {
					id: true,
					name: true,
					clan: {
						select: { name: true, id: true, langs: true }
					}
				}
			}
		}
	});
	const totalCount = await prisma.userEventTracking.count({ where: { eventId, edition } });
	const daysSinceStart = getDaysSinceEventStart(eventId, edition);
	const now = new Date();
	const isCurrentEdition = edition === getEventEdition(now);
	return {
		eventId,
		edition,
		total: totalCount,
		page,
		pageSize,
		ranking: trackings.map((t, index) => ({
			position: skip + index + 1,
			user: { id: t.user.id, name: t.user.name },
			clanName: t.user.clan?.name,
			clanId: t.user.clan?.id,
			languages: t.user.clan?.langs,
			totalKills: t.total,
			dailyKills: isCurrentEdition ? getEffectiveDailyProgress(t, now) : t.daily,
			averageKills: (t.total / daysSinceStart).toFixed(1)
		}))
	};
}

export async function getClanEventRanking(
	eventId: string,
	page: number = 1,
	pageSize: number = 50,
	edition = getEventEdition()
) {
	const skip = (page - 1) * pageSize;
	const [trackings, totalCount] = await Promise.all([
		prisma.clanEventTracking.findMany({
			where: {
				eventId,
				edition
			},
			orderBy: {
				total: 'desc'
			},
			skip,
			take: pageSize
		}),
		prisma.clanEventTracking.count({
			where: {
				eventId,
				edition
			}
		})
	]);
	const daysSinceStart = getDaysSinceEventStart(eventId, edition);
	return {
		eventId,
		edition,
		total: totalCount,
		page,
		pageSize,
		ranking: trackings.map((tracking, index) => ({
			position: skip + index + 1,
			clanName: tracking.clanName,
			clanId: tracking.clanId,
			languages: tracking.clanLangs,
			totalKills: tracking.total,
			averageKills: (tracking.total / daysSinceStart).toFixed(1)
		}))
	};
}

export async function getSpecificClanEventRank(
	eventId: string,
	targetClanId: number,
	edition = getEventEdition()
): Promise<number | null> {
	const target = await prisma.clanEventTracking.findUnique({
		where: {
			eventId_edition_clanId: {
				eventId,
				edition,
				clanId: targetClanId
			}
		},
		select: {
			total: true
		}
	});
	if (!target) {
		return null;
	}
	const clansAhead = await prisma.clanEventTracking.count({
		where: {
			eventId,
			edition,
			total: {
				gt: target.total
			}
		}
	});
	return clansAhead + 1;
}

export async function getEventRankingEditions(eventId: string): Promise<number[]> {
	const [playerEditions, clanEditions] = await Promise.all([
		prisma.userEventTracking.findMany({
			where: {
				eventId
			},
			select: {
				edition: true
			},
			distinct: ['edition']
		}),
		prisma.clanEventTracking.findMany({
			where: {
				eventId
			},
			select: {
				edition: true
			},
			distinct: ['edition']
		})
	]);
	const editions = new Set<number>();
	for (const row of playerEditions) {
		editions.add(row.edition);
	}
	for (const row of clanEditions) {
		editions.add(row.edition);
	}
	return Array.from(editions).sort((a, b) => b - a);
}
