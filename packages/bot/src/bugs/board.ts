import { createHash } from 'node:crypto';
import { ChannelType, type Client, type TextChannel } from 'discord.js';
import { prisma } from '../database/prisma.js';
import type { BugCard, Prisma } from '../generated/prisma/client.js';
import { issueToken, repository, request } from '../github/app.js';
import { messages } from '../i18n/index.js';
import { log } from '../log.js';
import { archiveDue, colors, render, summarize, url, type Link, type Stage } from './card.js';

export function eligible(guildId: string): Prisma.TicketGithubIssueWhereInput {
	return {
		repository,
		type: 'BUG',
		linkedById: { not: null },
		ticket: { guildId, publicAtCreation: true, type: 'BUG' }
	};
}
export async function refresh(guildId: string) {
	const links = await prisma.ticketGithubIssue.findMany({
		where: eligible(guildId),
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
const code = (e: unknown) => (e as { code?: number })?.code;
async function remove(channel: TextChannel, card: BugCard) {
	if (!card.messageId) return;
	try {
		await channel.messages.delete(card.messageId);
	} catch (e) {
		if (code(e) !== 10008) throw e;
	}
	await prisma.bugCard.update({ where: { id: card.id }, data: { messageId: null, fingerprint: null } });
}
async function update(
	channel: TextChannel,
	card: BugCard,
	links: Link[],
	days: number,
	verify: boolean,
	count: number
) {
	if (card.hidden || !links.length) return remove(channel, card);
	const info = summarize(links);
	const deployedAt = info.deployedAt ? (card.deployedAt ?? info.deployedAt) : null;
	const state = info.stage + (info.version ? ' ' + info.version : '');
	const id = card.id;
	const expired = archiveDue(deployedAt, days);
	let messageId = card.messageId;
	let fingerprint = card.fingerprint;
	if (expired) {
		await remove(channel, card);
		messageId = null;
		fingerprint = null;
	} else {
		const payload = render(links[0], info, count, id);
		fingerprint = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
		if (messageId && (verify || card.fingerprint !== fingerprint)) {
			try {
				if (card.fingerprint !== fingerprint) await channel.messages.edit(messageId, payload);
				else await channel.messages.fetch({ message: messageId, force: true });
			} catch (e) {
				if (code(e) !== 10008) throw e;
				messageId = null;
			}
		}
		if (!messageId) {
			const nonce = 'bug-' + id + '-' + (card.messageId ?? 'new').slice(-10);
			messageId = (await channel.send({ ...payload, nonce, enforceNonce: true })).id;
		}
	}
	if (card.state === state && card.fingerprint === fingerprint && card.messageId === messageId) return;
	await prisma.$transaction(async tx => {
		await tx.bugCard.update({ where: { id }, data: { messageId, fingerprint, state, deployedAt } });
		if (card.state && state !== card.state) {
			const reopened =
				['bugFixed', 'bugClosed', 'bugDuplicate', 'bugDeclined', 'bugLive'].includes(
					card.state.split(' ')[0]
				) && ['bugOpen', 'bugWorking', 'bugWaiting', 'bugReopened'].includes(info.stage);
			const pending = reopened
				? 'bugReopened'
				: ['bugLive', 'bugFixed', 'bugClosed', 'bugDuplicate', 'bugDeclined'].includes(info.stage)
					? state
					: null;
			if (pending)
				await tx.bugMember.updateMany({
					where: { cardId: id, following: true },
					data: { pending, attempts: 0, due: new Date() }
				});
		}
	});
}

async function notify(client: Client, guildId: string) {
	const members = await prisma.bugMember.findMany({
		where: {
			following: true,
			pending: { not: null },
			due: { lte: new Date() },
			card: { guildId, hidden: false, messageId: { not: null } }
		},
		include: { card: true },
		take: 10,
		orderBy: { due: 'asc' }
	});
	for (const m of members) {
		const [stage, version] = m.pending!.split(' ');
		if (!Object.hasOwn(colors, stage)) continue;
		const n = m.card.issueNumber;
		let retry = false;
		try {
			await client.users.send(m.userId, {
				content:
					'🐛 #' +
					n +
					' · ' +
					messages(m.locale)[stage as Stage] +
					(version ? ' · ' + version : '') +
					'\n<' +
					url(n) +
					'>',
				allowedMentions: { parse: [] }
			});
		} catch (e) {
			retry = code(e) !== 50007 && m.attempts < 4;
			log('bugs.dm_failed', { issueNumber: n, attempt: m.attempts + 1 }, e);
		}
		await prisma.bugMember.updateMany({
			where: { cardId: m.cardId, userId: m.userId, pending: m.pending },
			data: retry
				? { attempts: { increment: 1 }, due: new Date(Date.now() + 30000 * 2 ** m.attempts) }
				: { pending: null }
		});
	}
}

let checkAt = 0,
	syncAt = 0,
	visibilityAt = 0;
export function rebuild() {
	checkAt = 0;
	visibilityAt = 0;
}
export async function tick(client: Client, guildId: string) {
	const board = await prisma.bugBoard.findUnique({ where: { guildId } });
	if (!board) return;
	const channel = await client.channels.fetch(board.channelId);
	if (channel?.type !== ChannelType.GuildText || channel.guildId !== guildId) throw new Error('Invalid board');
	if (Date.now() >= visibilityAt) {
		const repo = await request('/repos/' + repository, await issueToken());
		if (repo.private !== false || repo.full_name !== repository) throw new Error('Public repository required');
		visibilityAt = Date.now() + 300000;
	}
	if (Date.now() >= syncAt) {
		await refresh(guildId);
		syncAt = Date.now() + 86400000;
	}
	const rows = await prisma.ticketGithubIssue.findMany({
		where: eligible(guildId),
		orderBy: [{ issueUpdatedAt: { sort: 'desc', nulls: 'last' } }, { ticketId: 'asc' }],
		select: {
			issueNumber: true,
			issueTitle: true,
			issueCreatedAt: true,
			issueUpdatedAt: true,
			issueState: true,
			closeReason: true,
			revision: true,
			ticket: { select: { status: true, priority: true } },
			notices: {
				where: { kind: 'DEPLOYED' },
				select: { version: true, revision: true, availableAt: true, sentAt: true }
			}
		}
	});
	const groups = new Map<number, Link[]>();
	for (const row of rows) {
		const group = groups.get(row.issueNumber) ?? [];
		group.push(row);
		groups.set(row.issueNumber, group);
	}
	const include = { _count: { select: { members: { where: { affected: true } } } } };
	const cards = await prisma.bugCard.findMany({ where: { guildId }, include });
	const known = new Set(cards.map(c => c.issueNumber));
	for (const [issueNumber, group] of groups) {
		if (!known.has(issueNumber) && group[0].issueTitle)
			cards.push(
				await prisma.bugCard.upsert({
					where: { guildId_issueNumber: { guildId, issueNumber } },
					create: { guildId, issueNumber },
					include,
					update: {}
				})
			);
	}
	const verify = Date.now() >= checkAt;
	if (verify) checkAt = Date.now() + 1800000;
	for (const card of cards) {
		const group = groups.get(card.issueNumber) ?? [];
		if (group.length && !group[0].issueTitle && !card.hidden) continue;
		try {
			await update(channel, card, group, board.archiveDays, verify, card._count.members);
		} catch (e) {
			log('bugs.refresh_failed', { issueNumber: card.issueNumber }, e);
		}
	}
	await notify(client, guildId);
}
export function startBoard(client: Client) {
	let running: Promise<void> | undefined;
	const timer = setInterval(() => {
		if (!running && client.isReady() && process.env.GUILD_ID)
			running = tick(client, process.env.GUILD_ID)
				.catch(e => log('bugs.refresh_failed', {}, e))
				.finally(() => {
					running = undefined;
				});
	}, 15000);
	return async () => {
		clearInterval(timer);
		await running;
	};
}
