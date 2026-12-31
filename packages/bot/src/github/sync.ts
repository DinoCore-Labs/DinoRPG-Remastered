import type { Client } from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { GithubSyncJob, Prisma, TicketPriority, TicketStatus } from '../generated/prisma/client.js';
import { log } from '../log.js';
import { timers } from '../tickets/deadlines.js';
import { controls } from '../tickets/staff.js';
import { issueToken, repository, request } from './app.js';
import { prepareLabels } from './labels.js';
import { deliverNotice, noticeKind } from './notices.js';
import { webhookServer } from './webhook.js';

export function priorityOf(label: string) {
	const key = /^priority(?::\s*|-)(low|normal|high|urgent)$/i.exec(label)?.[1];
	return key?.toUpperCase() as TicketPriority | undefined;
}
export function nextStatus(status: TicketStatus, assigned: boolean, old: string | null, state: string): TicketStatus {
	if (status === 'CLOSED') return status;
	if (state === 'closed') return 'RESOLVED';
	if (old === 'closed' && status === 'RESOLVED') return assigned ? 'IN_PROGRESS' : 'OPEN';
	return status;
}
export async function enqueue(delivery: string, issueNumber: number) {
	await prisma.githubSyncJob.createMany({ data: [{ delivery, issueNumber }], skipDuplicates: true });
}

export async function reconcile(job: GithubSyncJob, client: Client, guildId: string) {
	const { issueNumber } = job;
	const where = {
		repository,
		issueNumber,
		ticket: { guildId, publicAtCreation: true, type: { in: ['BUG', 'SUGGESTION', 'TRANSLATION'] } }
	} satisfies Prisma.TicketGithubIssueWhereInput;
	const links = await prisma.ticketGithubIssue.findMany({ where, include: { ticket: true } });
	if (!links.length) return;
	// An old retry must never supersede a newer priority, even after it completed.
	const latest = await prisma.githubSyncJob.findFirst({
		where: { issueNumber, priority: { not: null } },
		orderBy: { id: 'desc' },
		select: { id: true, completedAt: true }
	});
	if (job.priority && latest && latest.id > job.id) return;
	if (!job.priority && latest && !latest.completedAt) throw new Error('Priority update pending');
	const path = '/repos/' + repository + '/issues/' + issueNumber;
	const token = await issueToken();
	const issue = await request(path, token);
	if (issue.pull_request || issue.number !== issueNumber || !['open', 'closed'].includes(issue.state))
		throw new Error('Invalid issue');
	let labels: string[] = issue.labels.map((l: { name: string }) => l.name);
	const origin = links.find(l => l.ticketId === job.ticketId)?.ticket;
	if (job.priority && origin && origin.status !== 'CLOSED' && origin.priority === job.priority) {
		const name = 'priority: ' + job.priority.toLowerCase();
		if (!labels.some(l => priorityOf(l) === job.priority)) {
			const [label] = await prepareLabels(token, [name]);
			await request(path + '/labels', token, { labels: [label] });
			labels.push(label);
		}
		for (const label of labels.filter(l => priorityOf(l) && priorityOf(l) !== job.priority)) {
			await request(path + '/labels/' + encodeURIComponent(label), token, undefined, 'DELETE');
			labels = labels.filter(l => l !== label);
		}
	}
	let failed = false;
	const priorities = labels.map(priorityOf).filter(Boolean);
	const priority = priorities.length === 1 ? priorities[0] : undefined;
	for (const link of links) {
		const t = link.ticket;
		const status = nextStatus(t.status, !!t.assignedToId, link.issueState, issue.state);
		const removed = !priorities.length && link.labels.some(l => priorityOf(l));
		const next = t.status === 'CLOSED' ? t.priority : (priority ?? (removed ? 'NORMAL' : t.priority));
		const events: Prisma.TicketHistoryCreateWithoutTicketInput[] = [];
		if (status !== t.status) events.push({ action: 'STATUS_CHANGED' as const, fromStatus: t.status, toStatus: status });
		if (next !== t.priority)
			events.push({ action: 'PRIORITY_CHANGED' as const, fromPriority: t.priority, toPriority: next });
		const current = await prisma.$transaction(async tx => {
			const kind = noticeKind(link.issueState, issue.state);
			const revision = link.revision + (kind ? 1 : 0);
			await tx.ticketGithubIssue.update({
				where: { ticketId: t.id, repository, issueNumber, revision: link.revision },
				data: {
					labels,
					issueState: issue.state,
					...(t.type === 'BUG' || t.type === 'SUGGESTION'
						? {
								issueTitle: issue.title,
								issueCreatedAt: new Date(issue.created_at),
								issueUpdatedAt: new Date(issue.updated_at)
							}
						: {}),
					revision,
					closeReason: issue.state === 'closed' ? (issue.state_reason ?? null) : null,
					...(kind && t.status !== 'CLOSED' && t.channelId ? { notices: { create: { revision, kind } } } : {})
				}
			});
			if (!events.length) return t;
			return tx.ticket.update({
				where: { id: t.id, updatedAt: t.updatedAt, status: t.status, priority: t.priority },
				data: { ...timers(t.status, status), status, priority: next, history: { create: events } }
			});
		});
		if (current.channelId && current.controlsId && current.status !== 'CLOSED') {
			try {
				const channel = await client.channels.fetch(current.channelId);
				if (channel?.isTextBased() && 'guildId' in channel && channel.guildId === guildId)
					await channel.messages.edit(current.controlsId, controls(current));
			} catch (error) {
				const code = (error as { code?: number })?.code;
				if (code !== 10003 && code !== 10008) failed = true;
				log('github.refresh_failed', { ticketId: t.id, issueNumber }, error);
			}
		}
	}
	if (failed) throw new Error('Discord refresh pending');
}

export async function startSync(client: Client) {
	if (process.env.GITHUB_SYNC_ENABLED !== 'true') return;
	const guild = process.env.GUILD_ID;
	if (!guild) throw new Error('GUILD_ID missing');
	const app = webhookServer(process.env.GITHUB_WEBHOOK_SECRET ?? '', process.env.GITHUB_INSTALLATION_ID ?? '', enqueue);
	await app.listen({ host: '127.0.0.1', port: 8091 });
	log('github.webhook_ready');
	async function poll() {
		if (!client.isReady()) return;
		await deliverNotice(client, guild!);
		const now = new Date();
		const job = await prisma.githubSyncJob.findFirst({
			where: { completedAt: null, availableAt: { lte: now } },
			orderBy: { id: 'asc' }
		});
		if (!job) return;
		const claim = await prisma.githubSyncJob.updateMany({
			where: { id: job.id, completedAt: null, availableAt: { lte: now } },
			data: { availableAt: new Date(Date.now() + 300000), attempts: { increment: 1 } }
		});
		if (!claim.count) return;
		try {
			await reconcile(job, client, guild!);
			await prisma.githubSyncJob.update({ where: { id: job.id }, data: { completedAt: new Date() } });
			log('github.sync_done', { jobId: job.id, issueNumber: job.issueNumber });
		} catch (error) {
			log('github.sync_retry', { jobId: job.id, issueNumber: job.issueNumber, attempt: job.attempts + 1 }, error);
			await prisma.githubSyncJob.update({
				where: { id: job.id },
				data: { availableAt: new Date(Date.now() + Math.min(3600000, 5000 * 2 ** job.attempts)) }
			});
		}
	}
	let running: Promise<void> | undefined;
	const timer = setInterval(() => {
		if (!running)
			running = poll()
				.catch(error => log('github.queue_failed', {}, error))
				.finally(() => {
					running = undefined;
				});
	}, 1500);
	return async () => {
		clearInterval(timer);
		await app.close();
		await running;
	};
}
