import {
	type ButtonInteraction,
	ChannelType,
	EmbedBuilder,
	LabelBuilder,
	MessageFlags,
	ModalBuilder,
	type ModalSubmitInteraction,
	PermissionFlagsBits as P,
	StringSelectMenuBuilder,
	TextInputBuilder,
	TextInputStyle,
	UserSelectMenuBuilder
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { Ticket, TicketCategory } from '../generated/prisma/client.js';
import { messages, shared } from '../i18n/index.js';
import { log } from '../log.js';
import { guard, moveTicket } from './move.js';
import { categories, isPublicType } from './panel.js';
import { controls, toolPrefix } from './staff.js';

type Interaction = ButtonInteraction | ModalSubmitInteraction;
const replies = ['replyDetails', 'replyImage', 'replyReview', 'replyCheck'] as const;
const tools = ['newNote', 'transferTicket', 'quickReply', 'moveTicket', 'staffNotes'] as const;
function permitted(i: Interaction, role: string | null) {
	const roles = i.member?.roles;
	return !!(
		i.memberPermissions?.has(P.Administrator) ||
		(role && role !== i.guildId && roles && (Array.isArray(roles) ? roles.includes(role) : roles.cache.has(role)))
	);
}

export async function handleTool(i: Interaction) {
	try {
		return await executeTool(i);
	} catch (error) {
		if (i.deferred && (error as { code?: string }).code === 'P2025') return i.editReply(messages(i.locale).changed);
		throw error;
	}
}

async function executeTool(i: Interaction) {
	const ui = messages(i.locale);
	const fail = (content: string) =>
		i.deferred ? i.editReply(content) : i.reply({ content, flags: MessageFlags.Ephemeral });
	const [raw, name, stamp, ...extra] = i.customId.slice(toolPrefix.length).split(':');
	const key = tools.find(k => k === name);
	const id = Number(raw);
	if (
		!key ||
		!i.guild ||
		!i.guildId ||
		i.guildId !== process.env.GUILD_ID ||
		!i.channelId ||
		!Number.isInteger(id) ||
		id < 1 ||
		id > 2147483647 ||
		extra.length
	)
		return fail(ui.invalid);
	if (i.isModalSubmit() || key === 'staffNotes') await i.deferReply({ flags: MessageFlags.Ephemeral });
	const t = await prisma.ticket.findFirst({
		where: { id, guildId: i.guildId, channelId: i.channelId },
		include: { category: true, githubIssue: { select: { ticketId: true } }, suggestionCard: { select: { id: true } } }
	});
	if (
		!t ||
		t.channelId !== i.channelId ||
		!t.controlsId ||
		t.controlsId !== i.message?.id ||
		(i.isModalSubmit() && stamp !== String(+t.updatedAt))
	)
		return fail(ui.stale);
	const role = t.category.staffRoleId;
	if (!permitted(i, role) || i.user.id === t.authorId) return fail(ui.restricted);
	if (key === 'staffNotes') {
		const notes = await prisma.ticketNote.findMany({
			where: {
				ticketId: id,
				type: t.type,
				ticket: { guildId: i.guildId, type: t.type, category: { staffRoleId: role } }
			},
			orderBy: { id: 'asc' }
		});
		if (!notes.length) return fail(ui.noNotes);
		const body = notes.map(n => n.createdAt.toISOString() + ' · ' + n.actorId + '\n' + n.body).join('\n\n');
		return i.editReply({
			files: [{ attachment: Buffer.from(body), name: 'notes-' + id + '.txt' }],
			allowedMentions: { parse: [] }
		});
	}
	if (t.status === 'CLOSED' || t.status === 'RESOLVED') return fail(ui.finished);
	if (key !== 'newNote' && t.assignedToId && t.assignedToId !== i.user.id && !i.memberPermissions?.has(P.Administrator))
		return fail(ui.taken);
	const localized = messages(t.locale);
	let targets: TicketCategory[] = [];
	if (key === 'moveTicket') {
		if (t.githubPendingAt || t.githubIssue || t.suggestionCard) return fail(ui.moveBlocked);
		targets = (await prisma.ticketCategory.findMany({ where: { enabled: true } })).filter(
			c =>
				c.type !== t.type &&
				isPublicType(c.type) === (t.publicAtCreation && isPublicType(t.type)) &&
				permitted(i, c.staffRoleId)
		);
		if (!targets.length) return fail(ui.moveBlocked);
	}
	if (i.isButton()) {
		const label = new LabelBuilder();
		if (key === 'newNote')
			label
				.setLabel(ui.noteLabel)
				.setTextInputComponent(
					new TextInputBuilder()
						.setCustomId('note')
						.setStyle(TextInputStyle.Paragraph)
						.setMaxLength(1000)
						.setRequired(true)
				);
		else if (key === 'transferTicket')
			label
				.setLabel(ui.transferTarget)
				.setUserSelectMenuComponent(new UserSelectMenuBuilder().setCustomId('target').setMinValues(1).setMaxValues(1));
		else {
			const select = new StringSelectMenuBuilder().setCustomId('choice').setMinValues(1).setMaxValues(1);
			if (key === 'quickReply') for (const value of replies) select.addOptions({ label: localized[value], value });
			else for (const { type } of targets) select.addOptions({ label: ui[categories[type][1]], value: type });
			label.setLabel(key === 'quickReply' ? ui.replyLabel : ui.moveLabel).setStringSelectMenuComponent(select);
		}
		return i.showModal(
			new ModalBuilder()
				.setTitle(ui[key] + ' #' + id)
				.setCustomId(i.customId + ':' + t.updatedAt.getTime())
				.addLabelComponents(label)
		);
	}
	const actorId = i.user.id;
	if (key === 'newNote') {
		const body = i.fields.getTextInputValue('note').trim();
		if (!body || body.length > 1000) return fail(ui.invalid);
		await prisma.ticket.update({ where: guard(t), data: { notes: { create: { actorId, type: t.type, body } } } });
		return fail(ui.noteSaved);
	}
	const channel = await i.guild.channels.fetch(i.channelId, { force: true });
	if (channel?.type !== ChannelType.GuildText || channel.guildId !== t.guildId) return fail(ui.wrong);
	let changed: Ticket | null;
	if (key === 'transferTicket') {
		const target = i.fields.getSelectedUsers('target', true).first();
		if (!target || target.bot || target.id === t.authorId || target.id === t.assignedToId || target.id === actorId)
			return fail(ui.transferInvalid);
		const member = await i.guild.members.fetch({ user: target.id, force: true }).catch(() => null);
		if (
			!member ||
			!(member.permissions.has(P.Administrator) || (role && role !== t.guildId && member.roles.cache.has(role))) ||
			!channel.permissionsFor(member)?.has([P.ViewChannel, P.SendMessages, P.ReadMessageHistory])
		)
			return fail(ui.transferInvalid);
		const status = t.status === 'OPEN' ? 'CLAIMED' : t.status;
		changed = await prisma.ticket.update({
			where: guard(t),
			data: {
				assignedToId: target.id,
				status,
				history: {
					create: { actorId, action: 'TRANSFERRED', targetId: target.id, fromStatus: t.status, toStatus: status }
				}
			}
		});
	} else {
		const value = i.fields.getStringSelectValues('choice')[0];
		if (key === 'quickReply') {
			const reply = replies.find(k => k === value);
			if (!reply) return fail(ui.invalid);
			// Fetching the channel can take long enough for a transfer or a closure to finish.
			if (!(await prisma.ticket.findFirst({ where: guard(t), select: { id: true } }))) return fail(ui.changed);
			const sent = await channel.send({
				content: '<@' + t.authorId + '> ' + localized[reply],
				allowedMentions: { parse: [], users: [t.authorId] },
				nonce: i.id,
				enforceNonce: true
			});
			await prisma.ticket
				.updateMany({
					where: {
						id,
						guildId: t.guildId,
						channelId: t.channelId,
						trackStaffReply: true,
						OR: [{ firstReplyAt: null }, { firstReplyAt: { gt: sent.createdAt } }]
					},
					data: { firstReplyAt: sent.createdAt }
				})
				.catch(error => log('ticket.reply_tracking_failed', { ticketId: t.id }, error));
			return fail(ui.replySent);
		}
		const dest = targets.find(c => c.type === value);
		if (!dest) return fail(ui.moveBlocked);
		changed = await moveTicket(i.guild, channel, t, dest, actorId);
		if (!changed) return fail(ui.transition);
	}
	try {
		const original = i.message.embeds[0];
		const summary =
			key === 'moveTicket' && original?.author?.name.startsWith('Ticket #' + id + ' · ')
				? {
						embeds: [
							EmbedBuilder.from(original).setAuthor({
								name: 'Ticket #' + id + ' · ' + shared[categories[changed.type][1]]
							})
						]
					}
				: {};
		await i.message.edit({ ...controls(changed), ...summary });
	} catch (error) {
		log('ticket.controls_failed', { ticketId: id }, error);
		return fail(ui.display);
	}
	return fail('Ticket #' + id + ui.updated);
}
