import { prisma } from '../database/prisma.js';
import type { Prisma } from '../generated/prisma/client.js';
import { repository } from './app.js';

export function eligible(guildId: string, type: 'BUG' | 'SUGGESTION'): Prisma.TicketGithubIssueWhereInput {
	return {
		repository,
		type,
		linkedById: { not: null },
		ticket: { guildId, publicAtCreation: true, type }
	};
}
export async function refresh(guildId: string, type: 'BUG' | 'SUGGESTION') {
	const links = await prisma.ticketGithubIssue.findMany({
		where: eligible(guildId, type),
		distinct: ['issueNumber'],
		select: { issueNumber: true }
	});
	const pending = await prisma.githubSyncJob.findMany({
		where: { completedAt: null },
		select: { issueNumber: true }
	});
	const busy = new Set(pending.map(j => j.issueNumber));
	const data = links.filter(l => !busy.has(l.issueNumber));
	if (data.length) await prisma.githubSyncJob.createMany({ data });
	return links.length;
}
