import { createHash } from 'node:crypto';

import { ChannelType, type Client, type TextChannel } from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { SuggestionCard } from '../generated/prisma/client.js';
import { issueToken, repository, request } from '../github/app.js';
import { eligible, refresh } from '../github/boards.js';
import { messages } from '../i18n/index.js';
import { log } from '../log.js';
import { colors, details, type Link, render, type Stage, status, tally, url } from './card.js';

export const linked = (guildId: string) => eligible(guildId, 'SUGGESTION');
export const order = [
	{ issueUpdatedAt: { sort: 'desc' as const, nulls: 'last' as const } },
	{ ticketId: 'asc' as const }
];
export async function totals(guildId: string) {
	const groups = await prisma.suggestionMember.groupBy({
		by: ['cardId', 'inFavor'],
		where: { card: { guildId, hidden: false }, inFavor: { not: null } },
		_count: { _all: true }
	});
	const counts = new Map<number, { yes: number; no: number }>();
	for (const g of groups) {
		const count = counts.get(g.cardId) ?? { yes: 0, no: 0 };
		count[g.inFavor ? 'yes' : 'no'] = g._count._all;
		counts.set(g.cardId, count);
	}
	return counts;
}
const code = (e: unknown) => (e as { code?: number })?.code;
async function publish(
	channel: TextChannel,
	card: SuggestionCard,
	links: Link[],
	verify: boolean,
	counts?: { yes: number; no: number }
) {
	let messageId = card.messageId;
	const where = { id: card.id };
	if (card.hidden || !links.length) {
		if (messageId) {
			try {
				await channel.messages.delete(messageId);
			} catch (e) {
				if (code(e) !== 10008) throw e;
			}
			await prisma.suggestionCard.update({ where, data: { messageId: null, fingerprint: null } });
		}
		return;
	}
	if (!links[0].issueTitle) return;
	const info = status(links, card.phase);
	const state = info.stage + (info.version ? ' ' + info.version : '');
	const payload = render(card, links[0].issueTitle, info, tally(counts?.yes ?? 0, counts?.no ?? 0));
	const fingerprint = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
	if (messageId) {
		try {
			if (fingerprint !== card.fingerprint) await channel.messages.edit(messageId, payload);
			else if (verify) await channel.messages.fetch({ message: messageId, force: true });
		} catch (e) {
			if (code(e) !== 10008) throw e;
			messageId = null;
		}
	}
	if (!messageId) {
		const nonce = 'idea-' + card.id + '-' + (card.messageId ?? 'new').slice(-9);
		messageId = (await channel.send({ ...payload, nonce, enforceNonce: true })).id;
	}
	if (card.messageId === messageId && card.fingerprint === fingerprint && card.state === state) return;
	await prisma.$transaction(async tx => {
		await tx.suggestionCard.update({ where, data: { messageId, fingerprint, state } });
		if (card.state && card.state !== state)
			await tx.suggestionMember.updateMany({
				where: { cardId: card.id, following: true },
				data: { pending: state, attempts: 0, due: new Date() }
			});
	});
}
async function notify(client: Client, guildId: string) {
	const pending = await prisma.suggestionMember.findMany({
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
	for (const m of pending) {
		const [key, version] = m.pending!.split(' ');
		if (!Object.hasOwn(colors, key)) continue;
		const n = m.card.issueNumber;
		let retry = false;
		try {
			await client.users.send(m.userId, {
				content:
					'💡 #' +
					n +
					' · ' +
					messages(m.locale)[key as Stage] +
					(version ? ' · ' + version : '') +
					'\n<' +
					url(n) +
					'>',
				allowedMentions: { parse: [] }
			});
		} catch (e) {
			retry = code(e) !== 50007 && m.attempts < 4;
			log('suggestions.dm_failed', { issueNumber: n, attempt: m.attempts + 1 }, e);
		}
		await prisma.suggestionMember.updateMany({
			where: { cardId: m.cardId, userId: m.userId, pending: m.pending },
			data: retry
				? { attempts: { increment: 1 }, due: new Date(Date.now() + 30000 * 2 ** m.attempts) }
				: { pending: null }
		});
	}
}
let verifyAt = 0,
	syncAt = 0,
	publicUntil = 0;
export function rebuild() {
	verifyAt = 0;
	publicUntil = 0;
}
export async function tick(client: Client, guildId: string) {
	const board = await prisma.suggestionBoard.findUnique({ where: { guildId } });
	if (!board) return;
	const channel = await client.channels.fetch(board.channelId);
	if (channel?.type !== ChannelType.GuildText || channel.guildId !== guildId)
		throw new Error('Invalid suggestion channel');
	if (Date.now() >= publicUntil) {
		const repo = await request('/repos/' + repository, await issueToken());
		if (repo.private !== false || repo.full_name !== repository) throw new Error('Public repository required');
		publicUntil = Date.now() + 300000;
	}
	if (Date.now() >= syncAt) {
		await refresh(guildId, 'SUGGESTION');
		syncAt = Date.now() + 86400000;
	}
	const rows = await prisma.ticketGithubIssue.findMany({ where: linked(guildId), orderBy: order, select: details });
	const groups = new Map<number, Link[]>();
	for (const row of rows) {
		const group = groups.get(row.issueNumber) ?? [];
		group.push(row);
		groups.set(row.issueNumber, group);
	}
	const cards = await prisma.suggestionCard.findMany({ where: { guildId } });
	const known = new Set(cards.map(c => c.issueNumber));
	for (const [issueNumber, group] of groups) {
		if (!known.has(issueNumber) && group[0].issueTitle)
			cards.push(
				await prisma.suggestionCard.upsert({
					where: { guildId_issueNumber: { guildId, issueNumber } },
					create: { guildId, issueNumber },
					update: {}
				})
			);
	}
	const counts = await totals(guildId);
	const verify = Date.now() >= verifyAt;
	if (verify) verifyAt = Date.now() + 1800000;
	for (const card of cards) {
		try {
			await publish(channel, card, groups.get(card.issueNumber) ?? [], verify, counts.get(card.id));
		} catch (e) {
			log('suggestions.refresh_failed', { issueNumber: card.issueNumber }, e);
		}
	}
	await notify(client, guildId);
}
export function startSuggestions(client: Client) {
	let running: Promise<void> | undefined;
	const timer = setInterval(() => {
		if (!running && client.isReady() && process.env.GUILD_ID)
			running = tick(client, process.env.GUILD_ID)
				.catch(e => log('suggestions.refresh_failed', {}, e))
				.finally(() => {
					running = undefined;
				});
	}, 15000);
	return async () => {
		clearInterval(timer);
		await running;
	};
}
