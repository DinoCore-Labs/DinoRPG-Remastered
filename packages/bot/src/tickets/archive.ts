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

export async function transition(channel: TextChannel, ticket: Ticket, actorId: string, role: string | null) {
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
						status: ticket.status,
						updatedAt: ticket.updatedAt,
						category: { staffRoleId: role }
					},
					data: {
						status,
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

const actions: Record<TicketAction, string> = {
	CREATED: 'Création',
	CLAIMED: 'Prise en charge',
	UNASSIGNED: 'Libération',
	STATUS_CHANGED: 'Changement de statut',
	PRIORITY_CHANGED: 'Priorité',
	GITHUB_LINKED: 'Issue associée',
	GITHUB_UNLINKED: 'Issue dissociée',
	CLOSED: 'Fermeture',
	REOPENED: 'Réouverture'
};
export async function history(i: MessageComponentInteraction, id: number) {
	const rows = await prisma.ticketHistory.findMany({
		where: { ticketId: id },
		orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
	});
	const lines = rows.map(row => {
		const change =
			row.action === 'PRIORITY_CHANGED' ? [row.fromPriority, row.toPriority] : [row.fromStatus, row.toStatus];
		return [
			row.createdAt.toISOString(),
			row.actorId ?? 'Bot',
			actions[row.action],
			change.filter(Boolean).join(' → ')
		].join(' | ');
	});
	return i.editReply({
		content: 'Historique du ticket #' + id,
		files: [{ attachment: Buffer.from(lines.join('\n') || 'Aucune action.'), name: 'ticket-' + id + '.txt' }]
	});
}

export async function confirmClose(i: ButtonInteraction, id: number) {
	const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder().setCustomId('archive:yes').setLabel('Confirmer la fermeture').setStyle(ButtonStyle.Danger),
		new ButtonBuilder().setCustomId('archive:no').setLabel('Annuler').setStyle(ButtonStyle.Secondary)
	);
	const message = await i.editReply({
		content: 'Fermer le ticket #' + id + ' ? Le salon restera consultable en lecture seule.',
		components: [buttons]
	});
	const answer = await message
		.awaitMessageComponent({ componentType: ComponentType.Button, time: 60000, filter: b => b.user.id === i.user.id })
		.catch(() => null);
	if (answer) await answer.deferUpdate();
	const confirmed = answer?.customId === 'archive:yes';
	await i.editReply({ content: confirmed ? 'Fermeture en cours…' : 'Fermeture annulée.', components: [] });
	return confirmed ? answer : null;
}

export async function archiveChannel(i: ButtonInteraction, ticket: Ticket, role: string | null) {
	const channel = await i.guild?.channels.fetch(i.channelId, { force: true });
	if (!channel || channel.type !== ChannelType.GuildText) throw new Error('Invalid ticket channel');
	return transition(channel, ticket, i.user.id, role);
}
