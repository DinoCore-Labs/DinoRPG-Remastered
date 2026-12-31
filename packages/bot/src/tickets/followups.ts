import { ChannelType, type Client, Events, type Message, PermissionFlagsBits as P, type TextChannel } from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { Ticket } from '../generated/prisma/client.js';
import { messages } from '../i18n/index.js';
import { log } from '../log.js';
import { transition } from './archive.js';
import { due, type Policy, policy, timers } from './deadlines.js';
import { controls } from './staff.js';

async function refresh(channel: TextChannel, ticket: Ticket) {
	if (!ticket.controlsId) return;
	await channel.messages
		.edit(ticket.controlsId, controls(ticket))
		.catch(error => log('ticket.controls_failed', { ticketId: ticket.id }, error));
}

async function answered(channel: TextChannel, ticket: Ticket) {
	const status = ticket.status === 'WAITING_USER' ? (ticket.assignedToId ? 'IN_PROGRESS' : 'OPEN') : 'RESOLVED';
	// A reply on a resolved ticket suspends archiving without reopening a GitHub issue.
	const changed = await prisma.ticket
		.update({
			where: {
				id: ticket.id,
				guildId: channel.guildId,
				channelId: channel.id,
				authorId: ticket.authorId,
				status: ticket.status,
				followUpSince: ticket.followUpSince
			},
			data: {
				...timers(ticket.status, status),
				followUpSince: null,
				status,
				...(status !== ticket.status
					? {
							history: {
								create: {
									actorId: ticket.authorId,
									action: 'STATUS_CHANGED',
									fromStatus: ticket.status,
									toStatus: status
								}
							}
						}
					: {})
			}
		})
		.catch((e: unknown) => {
			if ((e as { code?: string }).code === 'P2025') return null;
			throw e;
		});
	if (changed && status !== ticket.status) await refresh(channel, changed);
}

export async function onReply(message: Message, guildId: string, config: Policy) {
	if (
		message.guildId !== guildId ||
		message.author.bot ||
		message.webhookId ||
		message.system ||
		message.channel.type !== ChannelType.GuildText
	)
		return;
	const ticket = await prisma.ticket.findFirst({
		where: {
			guildId,
			channelId: message.channelId,
			authorId: message.author.id,
			type: { in: config.types },
			status: { in: ['WAITING_USER', 'RESOLVED'] },
			followUpSince: { not: null, lte: new Date(message.createdTimestamp) }
		}
	});
	if (ticket) await answered(message.channel, ticket);
}

// Inspect messages missed during downtime. Stop at the start of the current status.
async function hasReply(channel: TextChannel, ticket: Ticket) {
	if (!ticket.followUpSince) throw new Error('Missing follow-up time');
	let before: string | undefined;
	for (;;) {
		const page = await channel.messages.fetch({ limit: 100, before, cache: false });
		if (
			page.some(
				m =>
					!m.author.bot &&
					!m.webhookId &&
					!m.system &&
					m.author.id === ticket.authorId &&
					m.createdTimestamp >= ticket.followUpSince!.getTime()
			)
		)
			return true;
		const oldest = page.last();
		if (!oldest || page.size < 100 || oldest.createdTimestamp < ticket.followUpSince.getTime()) return false;
		if (oldest.id === before) throw new Error('Discord history stalled');
		before = oldest.id;
	}
}

async function remind(channel: TextChannel, ticket: Ticket, warning: boolean, config: Policy) {
	const ui = messages(ticket.locale);
	const now = new Date();
	const end = Math.floor((now.getTime() + config.close - config.warning) / 1000);
	const text = warning ? ui.ticketWarning.replace('{deadline}', '<t:' + end + ':R>') : ui.ticketReminder;
	const nonce = 't' + ticket.id.toString(36) + (warning ? 'w' : 'r') + ticket.followUpSince!.getTime().toString(36);
	await prisma.$transaction(
		async tx => {
			const result = await tx.ticket.updateMany({
				where: {
					id: ticket.id,
					channelId: channel.id,
					guildId: channel.guildId,
					status: 'WAITING_USER',
					githubPendingAt: null,
					controlsId: ticket.controlsId,
					updatedAt: ticket.updatedAt,
					followUpSince: ticket.followUpSince,
					remindedAt: ticket.remindedAt,
					warnedAt: null
				},
				data: warning ? { warnedAt: now } : { remindedAt: now }
			});
			if (!result.count) return;
			await channel.send({
				content: '<@' + ticket.authorId + '> · Ticket #' + ticket.id + '\n' + text,
				allowedMentions: { parse: [], users: [ticket.authorId] },
				nonce,
				enforceNonce: true
			});
			log('ticket.followup_sent', { ticketId: ticket.id });
		},
		{ timeout: 15000 }
	);
}

export async function sweep(client: Client, guildId: string, config: Policy) {
	const now = Date.now();
	const rows = await prisma.ticket.findMany({
		where: {
			guildId,
			channelId: { not: null },
			controlsId: { not: null },
			type: { in: config.types },
			githubPendingAt: null,
			OR: [
				{ status: 'WAITING_USER', followUpSince: { lte: new Date(now - config.first) } },
				{ status: 'RESOLVED', followUpSince: { lte: new Date(now - config.archive) } }
			]
		},
		include: {
			category: { select: { staffRoleId: true } },
			githubIssue: {
				select: {
					revision: true,
					issueState: true,
					closeReason: true,
					notices: { select: { revision: true, kind: true, sentAt: true } }
				}
			}
		}
	});
	for (const ticket of rows) {
		const action = due(ticket, config, now);
		if (!action || !ticket.channelId) continue;
		try {
			const channel = await client.channels.fetch(ticket.channelId, { force: true });
			if (channel?.type !== ChannelType.GuildText || channel.guildId !== guildId) continue;
			if (!channel.permissionsFor(client.user!)?.has([P.ViewChannel, P.ReadMessageHistory, P.SendMessages]))
				throw new Error('Missing follow-up permissions');
			if (await hasReply(channel, ticket)) {
				await answered(channel, ticket);
				continue;
			}
			if (action === 'remind' || action === 'warn') {
				await remind(channel, ticket, action === 'warn', config);
				continue;
			}
			// Recheck after writes are locked. A concurrent reply rolls back the archive and restores permissions.
			const concurrentReply = new Error('Concurrent reply');
			const changed = await transition(channel, ticket, null, ticket.category.staffRoleId, async () => {
				if (await hasReply(channel, ticket)) throw concurrentReply;
			}).catch(async error => {
				if (error !== concurrentReply) throw error;
				// Permissions and transaction have rolled back. The live listener may already have won.
				await answered(channel, ticket);
				return null;
			});
			if (!changed) continue;
			log('ticket.auto_closed', { ticketId: ticket.id });
			await refresh(channel, changed);
			const ui = messages(ticket.locale);
			await channel.send({
				content: action === 'archive' ? ui.ticketArchived : ui.ticketTimedOut,
				allowedMentions: { parse: [] }
			});
		} catch (e) {
			log('ticket.followup_failed', { ticketId: ticket.id }, e);
		}
	}
}

export function startFollowUps(client: Client) {
	const guildId = process.env.GUILD_ID;
	let config: Policy;
	try {
		config = policy();
	} catch (e) {
		log('ticket.followup_disabled', {}, e);
		return;
	}
	if (!guildId || !config.types.length) return;
	const pending = new Set<Promise<void>>();
	const listener = (message: Message) => {
		const task = onReply(message, guildId, config)
			.catch(e => log('ticket.followup_failed', {}, e))
			.finally(() => pending.delete(task));
		pending.add(task);
	};
	client.on(Events.MessageCreate, listener);
	let running: Promise<void> | undefined;
	const timer = setInterval(() => {
		if (!running && client.isReady())
			running = sweep(client, guildId, config)
				.catch(e => log('ticket.followup_failed', {}, e))
				.finally(() => {
					running = undefined;
				});
	}, 60000);
	return async () => {
		clearInterval(timer);
		client.off(Events.MessageCreate, listener);
		await Promise.all([...pending, running]);
	};
}
