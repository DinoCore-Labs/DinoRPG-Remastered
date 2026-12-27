import {
	ActionRowBuilder,
	ButtonBuilder,
	type ButtonInteraction,
	ButtonStyle,
	MessageFlags,
	PermissionFlagsBits,
	StringSelectMenuBuilder,
	type StringSelectMenuInteraction
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { Ticket, TicketAction, TicketPriority, TicketStatus } from '../generated/prisma/client.js';
import { archiveChannel, confirmClose, history } from './archive.js';
import { linkPrefix } from './link.js';
import { canPublish, publish } from './publish.js';

export const staffPrefix = 'dinorpg:staff:';
const statuses: Record<TicketStatus, string> = {
	OPEN: 'Ouvert',
	CLAIMED: 'Pris en charge',
	WAITING_USER: 'En attente du joueur',
	IN_PROGRESS: 'En traitement',
	RESOLVED: 'Résolu',
	CLOSED: 'Fermé'
};
const priorities: Record<TicketPriority, string> = {
	LOW: 'Basse',
	NORMAL: 'Normale',
	HIGH: 'Haute',
	URGENT: 'Urgente'
};
const actions = [
	['claim', 'Prendre en charge', ButtonStyle.Primary],
	['release', 'Libérer', ButtonStyle.Secondary],
	['wait', 'En attente', ButtonStyle.Secondary],
	['work', 'En traitement', ButtonStyle.Primary],
	['resolve', 'Résoudre', ButtonStyle.Success]
] as const;

export function controls(
	ticket: Pick<Ticket, 'id' | 'status' | 'assignedToId' | 'priority'> &
		Partial<Pick<Ticket, 'type' | 'publicAtCreation'>>
) {
	const { id, status, assignedToId, priority } = ticket;
	const prefix = staffPrefix + id + ':';
	const finished = status === 'RESOLVED' || status === 'CLOSED';
	const buttons = new ActionRowBuilder<ButtonBuilder>();
	for (const [key, label, style] of actions) {
		const disabled =
			finished ||
			(key === 'claim' ? !!assignedToId : !assignedToId) ||
			(key === 'work' && status === 'IN_PROGRESS') ||
			(key === 'wait' && status === 'WAITING_USER');
		buttons.addComponents(
			new ButtonBuilder()
				.setCustomId(prefix + key)
				.setLabel(label)
				.setStyle(style)
				.setDisabled(disabled)
		);
	}
	const menu = new StringSelectMenuBuilder()
		.setCustomId(prefix + 'priority')
		.setPlaceholder('Modifier la priorité')
		.setDisabled(finished);
	for (const [value, label] of Object.entries(priorities))
		menu.addOptions({ label, value, default: value === priority });
	const lifecycle = new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder()
			.setCustomId(prefix + (status === 'CLOSED' ? 'reopen' : 'close'))
			.setStyle(status === 'CLOSED' ? ButtonStyle.Primary : ButtonStyle.Danger)
			.setLabel(status === 'CLOSED' ? 'Réouvrir' : 'Fermer'),
		new ButtonBuilder()
			.setCustomId(prefix + 'history')
			.setStyle(ButtonStyle.Secondary)
			.setLabel('Historique')
	);
	if (canPublish(ticket))
		lifecycle.addComponents(
			new ButtonBuilder()
				.setCustomId(prefix + 'github')
				.setLabel('Créer une issue GitHub')
				.setStyle(ButtonStyle.Primary),
			new ButtonBuilder()
				.setCustomId(linkPrefix + id)
				.setLabel('Associer une issue')
				.setStyle(ButtonStyle.Secondary)
		);
	return {
		content:
			'**' +
			statuses[status] +
			'** · Priorité ' +
			priorities[priority] +
			' · ' +
			(assignedToId ? '<@' + assignedToId + '>' : 'Non attribué'),
		components: [buttons, new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu), lifecycle],
		allowedMentions: { parse: [] as never[] }
	};
}

type StaffInteraction = ButtonInteraction | StringSelectMenuInteraction;

export async function handleStaff(i: StaffInteraction) {
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const [raw, key, ...extra] = i.customId.slice(staffPrefix.length).split(':');
	const id = Number(raw);
	if (!i.guildId || !i.channelId || !Number.isSafeInteger(id) || id < 1 || id > 2147483647 || extra.length)
		return i.editReply('Action invalide.');
	const where = { id, guildId: i.guildId, channelId: i.channelId };
	const ticket = await prisma.ticket.findFirst({ where, include: { category: true, githubIssue: true } });
	if (!ticket) return i.editReply('Ce ticket ne correspond pas au salon.');
	const admin = i.memberPermissions?.has(PermissionFlagsBits.Administrator);
	const role = ticket.category.staffRoleId;
	const roles = i.member?.roles;
	const staff =
		role && role !== i.guildId && roles && (Array.isArray(roles) ? roles.includes(role) : roles.cache.has(role));
	if (!admin && !staff) return i.editReply('Action réservée à l’équipe de cette catégorie.');
	if (key === 'history') return history(i, id);
	const actorId = i.user.id;
	let { assignedToId, priority } = ticket;
	let status: TicketStatus = ticket.status;
	let action: TicketAction = 'STATUS_CHANGED';
	if (assignedToId && assignedToId !== actorId && !admin)
		return i.editReply('Ce ticket est attribué à un autre membre de l’équipe.');
	if (!i.isStringSelectMenu() && key === 'github') return publish(i, ticket, role);
	if (!i.isStringSelectMenu() && (key === 'close' || key === 'reopen')) {
		if ((key === 'reopen') !== (ticket.status === 'CLOSED'))
			return i.editReply('Cette action ne correspond plus au statut.');
		if (key === 'close') {
			const answer = await confirmClose(i, id);
			if (!answer) return;
			const current = answer.member?.roles;
			if (
				!answer.memberPermissions?.has(PermissionFlagsBits.Administrator) &&
				!(
					role &&
					role !== i.guildId &&
					current &&
					(Array.isArray(current) ? current.includes(role) : current.cache.has(role)) &&
					(!assignedToId || assignedToId === actorId)
				)
			)
				return i.editReply('Autorisation expirée.');
		}
		const changed = await archiveChannel(i, ticket, role).catch(() => null);
		if (!changed) return i.editReply('Transition non confirmée. Vérifie le statut et les permissions du salon.');
		return refresh(i, changed);
	}
	if (ticket.status === 'CLOSED' || ticket.status === 'RESOLVED')
		return i.editReply('Ce ticket est déjà résolu ou fermé.');
	if (i.isStringSelectMenu()) {
		const value = i.values[0];
		if (key !== 'priority' || !Object.hasOwn(priorities, value)) return i.editReply('Priorité invalide.');
		priority = value as TicketPriority;
		action = 'PRIORITY_CHANGED';
	} else if (key === 'claim') {
		if (assignedToId) return i.editReply('Ce ticket est déjà attribué.');
		assignedToId = actorId;
		status = 'CLAIMED';
		action = 'CLAIMED';
	} else {
		if (!assignedToId) return i.editReply('Prends d’abord le ticket en charge.');
		switch (key) {
			case 'release':
				assignedToId = null;
				status = 'OPEN';
				action = 'UNASSIGNED';
				break;
			case 'work':
				status = 'IN_PROGRESS';
				break;
			case 'wait':
				status = 'WAITING_USER';
				break;
			case 'resolve':
				status = 'RESOLVED';
				break;
			default:
				return i.editReply('Action inconnue.');
		}
	}
	if (status === ticket.status && priority === ticket.priority) return i.editReply('Aucun changement.');
	// A competing update must not overwrite the assignee or append a second history event.
	const updated = await prisma.ticket
		.update({
			where: {
				...where,
				status: ticket.status,
				priority: ticket.priority,
				assignedToId: ticket.assignedToId,
				updatedAt: ticket.updatedAt,
				category: { staffRoleId: role }
			},
			data: {
				...(process.env.GITHUB_SYNC_ENABLED === 'true' &&
				ticket.githubIssue &&
				ticket.publicAtCreation &&
				priority !== ticket.priority
					? { syncJobs: { create: { priority, issueNumber: ticket.githubIssue.issueNumber } } }
					: {}),
				assignedToId,
				status,
				priority,
				history: {
					create: {
						actorId,
						action,
						fromStatus: ticket.status,
						toStatus: status,
						fromPriority: ticket.priority,
						toPriority: priority
					}
				}
			}
		})
		.catch((error: unknown) => {
			if ((error as { code?: string })?.code === 'P2025') return null;
			throw error;
		});
	if (!updated) return i.editReply('Le ticket vient de changer. Vérifie son état avant de réessayer.');
	return refresh(i, updated);
}

async function refresh(i: StaffInteraction, updated: Ticket) {
	const id = updated.id;
	try {
		await i.message.edit(controls(updated));
	} catch {
		return i.editReply(
			'Modification enregistrée. Affichage indisponible, demande à un administrateur de lancer /ticket controles.'
		);
	}
	return i.editReply('Ticket #' + id + ' mis à jour.');
}
