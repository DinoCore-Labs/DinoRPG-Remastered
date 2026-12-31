import {
	ActionRowBuilder,
	ButtonBuilder,
	type ButtonInteraction,
	ButtonStyle,
	ChannelType,
	ComponentType,
	type MessageComponentInteraction,
	PermissionFlagsBits as P,
	type TextChannel
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { Ticket, TicketAction } from '../generated/prisma/client.js';
import { messages } from '../i18n/index.js';
import { timers } from './deadlines.js';

const write = P.SendMessages | P.AttachFiles | P.CreatePublicThreads | P.CreatePrivateThreads | P.SendMessagesInThreads;
type Saved = { id: string; allow: string; deny: string };
export function archivePermissions(channel: TextChannel, snapshot: string | null) {
	const rows = [...channel.permissionOverwrites.cache.values()];
	const saved: Saved[] = snapshot === null ? [] : JSON.parse(snapshot);
	const previous = rows.map(r => ({ id: r.id, type: r.type, allow: r.allow.bitfield, deny: r.deny.bitfield }));
	if (!previous.some(r => r.id === channel.guild.id)) throw new Error('Missing everyone rule');
	const backup = JSON.stringify(
		previous.map(r => ({ id: r.id, allow: String(r.allow & write), deny: String(r.deny & write) }))
	);
	const next = previous.map(r => {
		if (r.id === channel.client.user.id) return r;
		const old = saved.find(item => item.id === r.id);
		if (snapshot !== null && !old) return r;
		return {
			...r,
			allow: (r.allow & ~write) | (old ? BigInt(old.allow) & write : 0n),
			deny: (r.deny & ~write) | (old ? BigInt(old.deny) & write : write)
		};
	});
	return { previous, next, backup };
}

export async function transition(
	channel: TextChannel,
	ticket: Ticket & { githubIssue?: { revision: number; issueState: string | null; closeReason: string | null } | null },
	actorId: string | null,
	role: string | null,
	afterLock?: () => Promise<void>
) {
	const closing = ticket.status !== 'CLOSED';
	if (!closing && !ticket.archivedWrites) throw new Error('Missing archive permissions');
	const { previous, next, backup } = archivePermissions(channel, closing ? null : ticket.archivedWrites);
	const status = closing ? 'CLOSED' : 'OPEN';
	let applied = false;
	try {
		return await prisma.$transaction(
			async tx => {
				const result = await tx.ticket.update({
					where: {
						id: ticket.id,
						guildId: channel.guild.id,
						channelId: channel.id,
						controlsId: ticket.controlsId,
						...(closing ? { githubPendingAt: null } : {}),
						status: ticket.status,
						updatedAt: ticket.updatedAt,
						...(actorId === null
							? {
									followUpSince: ticket.followUpSince,
									warnedAt: ticket.warnedAt,
									githubIssue: ticket.githubIssue
										? {
												is: {
													revision: ticket.githubIssue.revision,
													issueState: ticket.githubIssue.issueState,
													closeReason: ticket.githubIssue.closeReason
												}
											}
										: null
								}
							: {}),
						category: { staffRoleId: role }
					},
					data: {
						status,
						...timers(ticket.status, status),
						closedAfterResolution: closing && ticket.status === 'RESOLVED',
						closedAt: closing ? new Date() : null,
						archivedWrites: closing ? backup : null,
						assignedToId: closing ? ticket.assignedToId : null,
						history: {
							create: { actorId, action: closing ? 'CLOSED' : 'REOPENED', fromStatus: ticket.status, toStatus: status }
						}
					}
				});
				await channel.permissionOverwrites.set(next, 'Ticket #' + ticket.id + ' · ' + status);
				applied = true;
				try {
					await afterLock?.();
				} catch (error) {
					await channel.permissionOverwrites.set(previous, 'Annulation de la transition');
					applied = false;
					throw error;
				}
				return result;
			},
			{ timeout: 15000 }
		);
	} catch (error) {
		if (applied) {
			const current = await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
			if (current.status === status) return current;
			if (current.updatedAt.getTime() === ticket.updatedAt.getTime())
				await channel.permissionOverwrites.set(previous, 'Annulation de la transition');
		}
		throw error;
	}
}

const actions = (ui: ReturnType<typeof messages>): Record<TicketAction, string> => ({
	TRANSFERRED: ui.transferTicket,
	RECLASSIFIED: ui.moveTicket,
	CREATED: ui.creation,
	CLAIMED: ui.assignment,
	UNASSIGNED: ui.released,
	STATUS_CHANGED: ui.statusChange,
	PRIORITY_CHANGED: ui.priorityChange,
	GITHUB_LINKED: ui.linked,
	GITHUB_UNLINKED: ui.unlinked,
	CLOSED: ui.closure,
	REOPENED: ui.reopening
});
export async function history(i: MessageComponentInteraction, id: number) {
	const ui = messages(i.locale);
	const rows = await prisma.ticketHistory.findMany({
		where: { ticketId: id },
		orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
	});
	const lines = rows.map(row => {
		const change =
			row.action === 'TRANSFERRED'
				? [row.targetId]
				: row.action === 'RECLASSIFIED'
					? [row.fromType, row.toType]
					: row.action === 'PRIORITY_CHANGED'
						? [row.fromPriority, row.toPriority]
						: [row.fromStatus, row.toStatus];
		return [
			row.createdAt.toISOString(),
			row.actorId ?? 'Bot',
			actions(ui)[row.action],
			change.filter(Boolean).join(' → ')
		].join(' | ');
	});
	return i.editReply({
		content: ui.historyOf + id,
		files: [{ attachment: Buffer.from(lines.join('\n') || ui.empty), name: 'ticket-' + id + '.txt' }]
	});
}

export async function confirmClose(i: ButtonInteraction, id: number) {
	const ui = messages(i.locale);
	const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder().setCustomId('archive:yes').setLabel(ui.confirmClose).setStyle(ButtonStyle.Danger),
		new ButtonBuilder().setCustomId('archive:no').setLabel(ui.cancel).setStyle(ButtonStyle.Secondary)
	);
	const message = await i.editReply({
		content: ui.closeTicket + id + ui.readonly,
		components: [buttons]
	});
	const answer = await message
		.awaitMessageComponent({ componentType: ComponentType.Button, time: 60000, filter: b => b.user.id === i.user.id })
		.catch(() => null);
	if (answer) await answer.deferUpdate();
	const confirmed = answer?.customId === 'archive:yes';
	await i.editReply({ content: confirmed ? ui.closing : ui.cancelClose, components: [] });
	return confirmed ? answer : null;
}

export async function archiveChannel(i: ButtonInteraction, ticket: Ticket, role: string | null) {
	const channel = await i.guild?.channels.fetch(i.channelId, { force: true });
	if (!channel || channel.type !== ChannelType.GuildText) throw new Error('Invalid ticket channel');
	return transition(channel, ticket, i.user.id, role);
}
