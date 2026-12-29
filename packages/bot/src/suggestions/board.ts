import { createHash } from 'node:crypto';

import { ChannelType, type Client, type TextChannel } from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { SuggestionCard } from '../generated/prisma/client.js';
import { issueToken, repository, request } from '../github/app.js';
import { eligible, refresh } from '../github/boards.js';
import { messages } from '../i18n/index.js';
import { log } from '../log.js';
import { colors, details, type Link, render, type Stage, status, tally, url } from './card.js';
import { mergeCards, openSuggestions } from './tickets.js';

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
type Local = { id: number; guildId: string; channelId: string | null; title: string };
async function publish(
	channel: TextChannel,
	card: SuggestionCard,
	links: Link[],
	verify: boolean,
	counts?: { yes: number; no: number },
	local?: Local
) {
	let messageId = card.messageId;
	const where = { id: card.id };
	if (card.hidden || (!links.length && !local)) {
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
	const title = links[0]?.issueTitle ?? local?.title;
	if (!title) return;
	const info = status(links, card.phase);
	const state = info.stage + (info.version ? ' ' + info.version : '');
	const payload = render(card, title, info, tally(counts?.yes ?? 0, counts?.no ?? 0), local);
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
		include: { card: { include: { board: true } } },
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
					'💡 ' +
					(n ? '#' + n : 'Ticket #' + m.card.ticketId) +
					' · ' +
					messages(m.locale)[key as Stage] +
					(version ? ' · ' + version : '') +
					'\n<' +
					(n
						? url(n)
						: 'https://discord.com/channels/' + guildId + '/' + m.card.board.channelId + '/' + m.card.messageId) +
					'>',
				allowedMentions: { parse: [] }
			});
		} catch (e) {
			retry = code(e) !== 50007 && m.attempts < 4;
			log('suggestions.dm_failed', { issueNumber: n ?? undefined, attempt: m.attempts + 1 }, e);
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
	const tickets = await prisma.ticket.findMany({
		where: openSuggestions(guildId),
		select: { id: true, guildId: true, channelId: true, title: true }
	});
	const local = new Map(tickets.map(t => [t.id, t]));
	const cards = await prisma.suggestionCard.findMany({ where: { guildId } });
	const known = new Map(cards.map(c => [c.ticketId, c]));
	for (const ticket of tickets) {
		if (!known.has(ticket.id))
			cards.push(
				await prisma.suggestionCard.upsert({
					where: { ticketId: ticket.id },
					create: { guildId, ticketId: ticket.id },
					update: {}
				})
			);
	}
	// Never wait for GitHub before showing local tickets.
	const verify = Date.now() >= verifyAt;
	if (verify) verifyAt = Date.now() + 1800000;
	const counts = await totals(guildId);
	for (const card of cards) {
		if (card.issueNumber !== null) continue;
		const ticket = card.ticketId ? local.get(card.ticketId) : undefined;
		if (!ticket && card.ticketId && !card.hidden) continue;
		try {
			await publish(channel, card, [], verify, counts.get(card.id), ticket);
		} catch (e) {
			log('suggestions.refresh_failed', {}, e);
		}
	}
	const rows = await prisma.ticketGithubIssue.findMany({ where: linked(guildId), orderBy: order, select: details });
	const groups = new Map<number, Link[]>();
	const attached = new Set(rows.map(r => r.ticketId));
	for (const row of rows) {
		const group = groups.get(row.issueNumber) ?? [];
		group.push(row);
		groups.set(row.issueNumber, group);
	}
	for (const card of cards) {
		if (
			card.issueNumber === null &&
			card.ticketId &&
			!local.has(card.ticketId) &&
			!attached.has(card.ticketId) &&
			card.messageId
		)
			await publish(channel, card, [], verify);
	}
	if (groups.size && process.env.GITHUB_SYNC_ENABLED === 'true') {
		try {
			await syncLinked(channel, guildId, cards, groups, verify);
		} catch (e) {
			log('suggestions.refresh_failed', {}, e);
		}
	}
	for (const card of cards)
		if (card.issueNumber !== null && !groups.has(card.issueNumber) && card.messageId)
			await publish(channel, card, [], verify);
	await notify(client, guildId);
}

async function syncLinked(
	channel: TextChannel,
	guildId: string,
	cards: SuggestionCard[],
	groups: Map<number, Link[]>,
	verify: boolean
) {
	if (Date.now() >= publicUntil) {
		const repo = await request('/repos/' + repository, await issueToken());
		if (repo.private !== false || repo.full_name !== repository) throw new Error('Public repository required');
		publicUntil = Date.now() + 300000;
	}
	if (Date.now() >= syncAt) {
		await refresh(guildId, 'SUGGESTION');
		syncAt = Date.now() + 86400000;
	}
	const byTicket = new Map(cards.filter(c => c.ticketId && c.issueNumber === null).map(c => [c.ticketId, c]));
	const byIssue = new Map(cards.filter(c => c.issueNumber !== null).map(c => [c.issueNumber, c]));
	for (const [issueNumber, group] of groups) {
		try {
			let target = byIssue.get(issueNumber);
			for (const row of group) {
				const source = byTicket.get(row.ticketId);
				if (!source) continue;
				if (!target) {
					target = await prisma.suggestionCard.update({ where: { id: source.id }, data: { issueNumber } });
					byIssue.set(issueNumber, target);
				} else if (target.id !== source.id) {
					await mergeCards(source.id, target.id);
					await publish(channel, { ...source, hidden: true }, [], false);
				}
			}
			if (!target && group[0].issueTitle)
				byIssue.set(
					issueNumber,
					await prisma.suggestionCard.upsert({
						where: { guildId_issueNumber: { guildId, issueNumber } },
						create: { guildId, issueNumber },
						update: {}
					})
				);
		} catch (e) {
			log('suggestions.refresh_failed', { issueNumber }, e);
		}
	}
	const counts = await totals(guildId);
	for (const [issueNumber, links] of groups) {
		const card = byIssue.get(issueNumber);
		if (!card) continue;
		try {
			await publish(channel, card, links, verify, counts.get(card.id));
		} catch (e) {
			log('suggestions.refresh_failed', { issueNumber }, e);
		}
	}
}
let wake: (() => void) | undefined;
export function suggestionOpened() {
	wake?.();
}
export function startSuggestions(client: Client) {
	let running: Promise<void> | undefined;
	let rerun = false;
	const run = () => {
		if (running) {
			rerun = true;
			return;
		}
		if (!running && client.isReady() && process.env.GUILD_ID)
			running = tick(client, process.env.GUILD_ID)
				.catch(e => log('suggestions.refresh_failed', {}, e))
				.finally(() => {
					running = undefined;
					if (rerun && wake) {
						rerun = false;
						run();
					}
				});
	};
	wake = run;
	const timer = setInterval(run, 15000);
	return async () => {
		wake = undefined;
		clearInterval(timer);
		await running;
	};
}
