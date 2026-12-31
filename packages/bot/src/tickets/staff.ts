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
import { messages, shared } from '../i18n/index.js';
import { log } from '../log.js';
import { archiveChannel, confirmClose, history } from './archive.js';
import { timers } from './deadlines.js';
import { feedbackPrefix } from './feedback.js';
import { linkPrefix } from './link.js';
import { canPublish, publish } from './publish.js';

export const toolPrefix = 'dinorpg:tools:';
export const staffPrefix = 'dinorpg:staff:';
const statuses: Record<TicketStatus, string> = {
	OPEN: shared.open,
	CLAIMED: shared.claimed,
	WAITING_USER: shared.waiting,
	IN_PROGRESS: shared.workingOn,
	RESOLVED: shared.resolved,
	CLOSED: shared.closedStatus
};
const priorities: Record<TicketPriority, string> = {
	LOW: shared.low,
	NORMAL: shared.normal,
	HIGH: shared.high,
	URGENT: shared.urgent
};
const actions = [
	['claim', shared.claim, ButtonStyle.Primary],
	['release', shared.release, ButtonStyle.Secondary],
	['wait', shared.wait, ButtonStyle.Secondary],
	['work', shared.workingOn, ButtonStyle.Primary],
	['resolve', shared.resolve, ButtonStyle.Success]
] as const;

export function controls(
	ticket: Pick<Ticket, 'id' | 'status' | 'assignedToId' | 'priority'> &
		Partial<Pick<Ticket, 'type' | 'publicAtCreation' | 'closedAfterResolution' | 'locale'>>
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
		.setPlaceholder(shared.modify)
		.setDisabled(finished);
	for (const [value, label] of Object.entries(priorities))
		menu.addOptions({ label, value, default: value === priority });
	const lifecycle = new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder()
			.setCustomId(prefix + (status === 'CLOSED' ? 'reopen' : 'close'))
			.setStyle(status === 'CLOSED' ? ButtonStyle.Primary : ButtonStyle.Danger)
			.setLabel(status === 'CLOSED' ? shared.reopen : shared.close),
		new ButtonBuilder()
			.setCustomId(prefix + 'history')
			.setStyle(ButtonStyle.Secondary)
			.setLabel(shared.history)
	);
	if (canPublish(ticket))
		lifecycle.addComponents(
			new ButtonBuilder()
				.setCustomId(prefix + 'github')
				.setLabel(shared.createIssue)
				.setStyle(ButtonStyle.Primary),
			new ButtonBuilder()
				.setCustomId(linkPrefix + id)
				.setLabel(shared.linkIssue)
				.setStyle(ButtonStyle.Secondary)
		);
	if (ticket.type === 'SUGGESTION' && canPublish(ticket))
		lifecycle.addComponents(
			new ButtonBuilder()
				.setCustomId(prefix + 'accept')
				.setLabel(shared.ideasAccept)
				.setStyle(ButtonStyle.Success)
		);
	if (status === 'RESOLVED' || (status === 'CLOSED' && ticket.closedAfterResolution)) {
		lifecycle.addComponents(
			new ButtonBuilder()
				.setCustomId(feedbackPrefix + id)
				.setStyle(ButtonStyle.Success)
				.setLabel(messages(ticket.locale).feedbackRate)
		);
	}
	const tools = new ActionRowBuilder<ButtonBuilder>();
	for (const key of ['transferTicket', 'newNote', 'staffNotes', 'quickReply', 'moveTicket'] as const) {
		tools.addComponents(
			new ButtonBuilder()
				.setCustomId(toolPrefix + id + ':' + key)
				.setStyle(ButtonStyle.Secondary)
				.setLabel(shared[key])
				.setDisabled(finished && key !== 'staffNotes')
		);
	}
	return {
		content:
			'**' +
			statuses[status] +
			shared.priority +
			priorities[priority] +
			' · ' +
			(assignedToId ? '<@' + assignedToId + '>' : shared.unassigned),
		components: [buttons, new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu), lifecycle, tools],
		allowedMentions: { parse: [] as never[] }
	};
}

type StaffInteraction = ButtonInteraction | StringSelectMenuInteraction;

export async function handleStaff(i: StaffInteraction) {
	const ui = messages(i.locale);
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const [raw, key, ...extra] = i.customId.slice(staffPrefix.length).split(':');
	const id = Number(raw);
	if (!i.guildId || !i.channelId || !Number.isSafeInteger(id) || id < 1 || id > 2147483647 || extra.length)
		return i.editReply(ui.invalid);
	const where = { id, guildId: i.guildId, channelId: i.channelId };
	const ticket = await prisma.ticket.findFirst({ where, include: { category: true, githubIssue: true } });
	if (!ticket) return i.editReply(ui.wrong);
	if (!ticket.controlsId || ticket.controlsId !== i.message.id) return i.editReply(ui.stale);
	const admin = i.memberPermissions?.has(PermissionFlagsBits.Administrator);
	const role = ticket.category.staffRoleId;
	const roles = i.member?.roles;
	const staff =
		role && role !== i.guildId && roles && (Array.isArray(roles) ? roles.includes(role) : roles.cache.has(role));
	if (!admin && !staff) return i.editReply(ui.restricted);
	if (key === 'history') return history(i, id);
	const actorId = i.user.id;
	let { assignedToId, priority } = ticket;
	let status: TicketStatus = ticket.status;
	let action: TicketAction = 'STATUS_CHANGED';
	if (assignedToId && assignedToId !== actorId && !admin) return i.editReply(ui.taken);
	if (!i.isStringSelectMenu() && key === 'accept') {
		if (ticket.type !== 'SUGGESTION' || !canPublish(ticket) || ticket.githubIssue || ticket.githubPendingAt)
			return i.editReply(ui.stale);
		if (!(await prisma.suggestionBoard.findUnique({ where: { guildId: i.guildId } })))
			return i.editReply(ui.ideasMissing);
		// Guard acceptance against a concurrent close, transfer, hide or category change.
		const accepted = await prisma.ticket
			.update({
				where: {
					...where,
					type: 'SUGGESTION',
					controlsId: i.message.id,
					status: ticket.status,
					publicAtCreation: true,
					updatedAt: ticket.updatedAt,
					assignedToId,
					category: { staffRoleId: role },
					githubIssue: null,
					githubPendingAt: null,
					OR: [
						{ suggestionCard: null },
						{ suggestionCard: { is: { guildId: i.guildId, hidden: false, issueNumber: null } } }
					]
				},
				data: {
					suggestionCard: {
						upsert: { create: { guildId: i.guildId, phase: 'ACCEPTED' }, update: { phase: 'ACCEPTED' } }
					}
				},
				select: { id: true }
			})
			.catch((error: unknown) => {
				if (['P2002', 'P2025'].includes((error as { code: string }).code)) return null;
				throw error;
			});
		if (!accepted) return i.editReply(ui.changed);
		return i.editReply(ui.ideasAcceptedHelp);
	}
	if (!i.isStringSelectMenu() && key === 'github') return publish(i, ticket, role);
	if (ticket.githubPendingAt && (key === 'close' || key === 'resolve')) return i.editReply(ui.uncertain);
	if (!i.isStringSelectMenu() && (key === 'close' || key === 'reopen')) {
		if ((key === 'reopen') !== (ticket.status === 'CLOSED')) return i.editReply(ui.stale);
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
				return i.editReply(ui.expired);
		}
		const changed = await archiveChannel(i, ticket, role).catch(error => {
			log('ticket.transition_failed', { ticketId: id }, error);
			return null;
		});
		if (!changed) return i.editReply(ui.transition);
		return refresh(i, changed);
	}
	if (ticket.status === 'CLOSED' || ticket.status === 'RESOLVED') return i.editReply(ui.finished);
	if (i.isStringSelectMenu()) {
		const value = i.values[0];
		if (key !== 'priority' || !Object.hasOwn(priorities, value)) return i.editReply(ui.invalidPriority);
		priority = value as TicketPriority;
		action = 'PRIORITY_CHANGED';
	} else if (key === 'claim') {
		if (assignedToId) return i.editReply(ui.assigned);
		assignedToId = actorId;
		status = 'CLAIMED';
		action = 'CLAIMED';
	} else {
		if (!assignedToId) return i.editReply(ui.claimFirst);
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
				return i.editReply(ui.unknownAction);
		}
	}
	if (status === ticket.status && priority === ticket.priority) return i.editReply(ui.same);
	// A competing update must not overwrite the assignee or append a second history event.
	const updated = await prisma.ticket
		.update({
			where: {
				...where,
				controlsId: i.message.id,
				...(key === 'resolve' ? { githubPendingAt: null } : {}),
				status: ticket.status,
				priority: ticket.priority,
				assignedToId: ticket.assignedToId,
				updatedAt: ticket.updatedAt,
				category: { staffRoleId: role }
			},
			data: {
				...timers(ticket.status, status),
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
	if (!updated) return i.editReply(ui.changed);
	return refresh(i, updated);
}

async function refresh(i: StaffInteraction, updated: Ticket) {
	const ui = messages(i.locale);
	const id = updated.id;
	log('ticket.updated', { ticketId: id });
	try {
		await i.message.edit(controls(updated));
	} catch (error) {
		log('ticket.controls_failed', { ticketId: id }, error);
		return i.editReply(ui.display);
	}
	return i.editReply('Ticket #' + id + ui.updated);
}
