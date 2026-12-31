import { ChannelType, type Message, PermissionFlagsBits } from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { TicketType } from '../generated/prisma/client.js';

export async function visibleTypes(guildId: string, admin: boolean, roles: string[]) {
	const staffRoles = roles.filter(id => id !== guildId);
	if (!admin && !staffRoles.length) return [];
	const rows = await prisma.ticketCategory.findMany({
		where: admin ? {} : { staffRoleId: { in: staffRoles } },
		select: { type: true }
	});
	return rows.map(row => row.type);
}

export async function recordReply(message: Message) {
	if (
		!message.guildId ||
		message.guildId !== process.env.GUILD_ID ||
		message.channel.type !== ChannelType.GuildText ||
		message.system ||
		message.author.bot ||
		message.webhookId ||
		!message.member
	)
		return;
	const admin = message.member.permissions.has(PermissionFlagsBits.Administrator);
	const roles = [...message.member.roles.cache.keys()].filter(id => id !== message.guildId);
	if (!admin && !roles.length) return;
	const at = new Date(message.createdTimestamp);
	// A conditional write keeps the earliest event even if handlers complete out of order.
	await prisma.ticket.updateMany({
		where: {
			guildId: message.guildId,
			channelId: message.channelId,
			authorId: { not: message.author.id },
			...(admin ? {} : { category: { staffRoleId: { in: roles } } }),
			status: { not: 'CLOSED' },
			trackStaffReply: true,
			createdAt: { lte: at },
			OR: [{ firstReplyAt: null }, { firstReplyAt: { gt: at } }]
		},
		data: { firstReplyAt: at }
	});
}

type Score = { total: number; count: number };
function addScore(score: Score, total: number, count: number) {
	score.total += total;
	score.count += count;
}

export async function statistics(guildId: string, types: TicketType[], days: number, now = new Date()) {
	const scope = { guildId, type: { in: types } };
	const period = { gte: new Date(now.getTime() - days * 86400000), lte: now };
	const [active, unassigned, opened, events, ratings] = await prisma.$transaction(
		[
			prisma.ticket.groupBy({
				by: ['status'],
				where: { ...scope, status: { notIn: ['RESOLVED', 'CLOSED'] } },
				_count: true
			}),
			prisma.ticket.count({ where: { ...scope, status: { notIn: ['RESOLVED', 'CLOSED'] }, assignedToId: null } }),
			prisma.ticket.findMany({
				where: { ...scope, createdAt: period },
				select: {
					type: true,
					priority: true,
					status: true,
					createdAt: true,
					firstReplyAt: true,
					history: {
						where: { action: 'STATUS_CHANGED', toStatus: 'RESOLVED' },
						orderBy: { createdAt: 'asc' },
						take: 1,
						select: { createdAt: true }
					}
				}
			}),
			prisma.ticketHistory.groupBy({
				by: ['actorId', 'action'],
				where: {
					ticket: scope,
					createdAt: period,
					actorId: { not: null },
					OR: [{ action: { in: ['CLAIMED', 'CLOSED'] } }, { action: 'STATUS_CHANGED', toStatus: 'RESOLVED' }]
				},
				_count: true
			}),
			prisma.ticketFeedback.groupBy({
				by: ['type', 'moderatorId'],
				where: { type: { in: types }, ticket: { guildId }, createdAt: period },
				_sum: { rating: true },
				_count: true
			})
		],
		{ isolationLevel: 'RepeatableRead' }
	);
	const staff = new Map<string, { claimed: number; resolved: number; closed: number }>();
	for (const event of events) {
		if (!event.actorId) continue;
		const counts = staff.get(event.actorId) ?? { claimed: 0, resolved: 0, closed: 0 };
		if (event.action === 'CLAIMED') counts.claimed = event._count;
		else if (event.action === 'CLOSED') counts.closed = event._count;
		else counts.resolved = event._count;
		staff.set(event.actorId, counts);
	}
	const overall = { total: 0, count: 0 };
	const byType = new Map<TicketType, Score>();
	const byModerator = new Map<string, Score>();
	for (const row of ratings) {
		const total = row._sum.rating ?? 0;
		addScore(overall, total, row._count);
		const category = byType.get(row.type) ?? { total: 0, count: 0 };
		addScore(category, total, row._count);
		byType.set(row.type, category);
		if (!row.moderatorId) continue;
		const moderator = byModerator.get(row.moderatorId) ?? { total: 0, count: 0 };
		addScore(moderator, total, row._count);
		byModerator.set(row.moderatorId, moderator);
		if (!staff.has(row.moderatorId)) staff.set(row.moderatorId, { claimed: 0, resolved: 0, closed: 0 });
	}
	const average = (end: (row: (typeof opened)[number]) => Date | null | undefined) => {
		let total = 0,
			count = 0;
		for (const row of opened) {
			const time = end(row);
			if (!time || time < row.createdAt || time > now) continue;
			total += time.getTime() - row.createdAt.getTime();
			count++;
		}
		return { count, minutes: count ? Math.round(total / count / 60000) : null };
	};
	return {
		now,
		days,
		types,
		active,
		unassigned,
		opened,
		reply: average(t => t.firstReplyAt),
		resolution: average(t => t.history[0]?.createdAt),
		feedback: { overall, byType, byModerator },
		staff: [...staff].sort(([a], [b]) => a.localeCompare(b))
	};
}
