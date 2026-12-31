import {
	type ButtonInteraction,
	type ChatInputCommandInteraction,
	LabelBuilder,
	MessageFlags,
	ModalBuilder,
	type ModalSubmitInteraction,
	PermissionFlagsBits,
	StringSelectMenuBuilder,
	TextInputBuilder,
	TextInputStyle
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import { messages } from '../i18n/index.js';

export const feedbackPrefix = 'dinorpg:feedback:';

export async function handleFeedback(i: ButtonInteraction | ModalSubmitInteraction) {
	const ui = messages(i.locale);
	const fail = (content: string) =>
		i.deferred ? i.editReply(content) : i.reply({ content, flags: MessageFlags.Ephemeral });
	const [raw, version, ...extra] = i.customId.slice(feedbackPrefix.length).split(':');
	const id = Number(raw);
	if (
		!i.guildId ||
		i.guildId !== process.env.GUILD_ID ||
		!i.channelId ||
		!i.message?.id ||
		extra.length ||
		!Number.isInteger(id) ||
		id < 1 ||
		id > 2147483647
	)
		return fail(ui.invalid);
	if (i.isModalSubmit()) await i.deferReply({ flags: MessageFlags.Ephemeral });
	const where = { id, guildId: i.guildId, channelId: i.channelId, controlsId: i.message.id };
	const ticket = await prisma.ticket.findFirst({
		where,
		select: {
			authorId: true,
			status: true,
			closedAfterResolution: true,
			type: true,
			assignedToId: true,
			updatedAt: true,
			feedback: { select: { ticketId: true } }
		}
	});
	if (!ticket || ticket.authorId !== i.user.id) return fail(ui.feedbackOnly);
	if (ticket.feedback) return fail(ui.feedbackAlready);
	if (ticket.status !== 'RESOLVED' && !(ticket.status === 'CLOSED' && ticket.closedAfterResolution))
		return fail(ui.stale);
	const stamp = String(ticket.updatedAt.getTime());
	if (i.isButton()) {
		const score = new StringSelectMenuBuilder().setCustomId('rating').setMinValues(1).setMaxValues(1).setRequired(true);
		for (let n = 1; n <= 5; n++) score.addOptions({ label: '⭐'.repeat(n) + ' · ' + n + '/5', value: String(n) });
		const comment = new TextInputBuilder()
			.setCustomId('comment')
			.setStyle(TextInputStyle.Paragraph)
			.setRequired(false)
			.setMaxLength(1000);
		return i.showModal(
			new ModalBuilder()
				.setCustomId(feedbackPrefix + id + ':' + stamp)
				.setTitle(ui.feedbackRate + ' #' + id)
				.addLabelComponents(
					new LabelBuilder().setLabel(ui.feedbackScore).setStringSelectMenuComponent(score),
					new LabelBuilder()
						.setLabel(ui.feedbackComment)
						.setDescription(ui.feedbackPrivacy)
						.setTextInputComponent(comment)
				)
		);
	}
	if (version !== stamp) return fail(ui.stale);
	const values = i.fields.getStringSelectValues('rating');
	const comment = i.fields.getTextInputValue('comment').trim();
	if (values.length !== 1 || !/^[1-5]$/.test(values[0]) || comment.length > 1000) return fail(ui.invalid);
	// Recheck the version and absence of feedback in the same write as the unique insert.
	try {
		await prisma.ticket.update({
			where: {
				...where,
				authorId: i.user.id,
				updatedAt: ticket.updatedAt,
				status: ticket.status,
				closedAfterResolution: ticket.closedAfterResolution,
				feedback: null
			},
			data: {
				feedback: {
					create: {
						type: ticket.type,
						moderatorId: ticket.assignedToId,
						rating: Number(values[0]),
						comment: comment || null
					}
				}
			},
			select: { id: true }
		});
	} catch (error) {
		const code = (error as { code?: string }).code;
		if (code === 'P2002') return fail(ui.feedbackAlready);
		if (code === 'P2025') return fail(ui.stale);
		throw error;
	}
	return fail(ui.feedbackThanks);
}

export async function readFeedback(i: ChatInputCommandInteraction) {
	const ui = messages(i.locale);
	if (!i.guildId || i.guildId !== process.env.GUILD_ID || !i.memberPermissions?.has(PermissionFlagsBits.Administrator))
		return i.editReply(ui.admins);
	const ticketId = i.options.getInteger('numero', true);
	const entry = await prisma.ticketFeedback.findFirst({
		where: { ticketId, ticket: { guildId: i.guildId } },
		select: { rating: true, comment: true, createdAt: true }
	});
	if (!entry) return i.editReply(ui.feedbackMissing);
	return i.editReply({
		content: 'Ticket #' + ticketId + ' · ' + entry.rating + '/5 · <t:' + Math.floor(+entry.createdAt / 1000) + ':d>',
		files: entry.comment ? [{ attachment: Buffer.from(entry.comment), name: 'feedback-' + ticketId + '.txt' }] : [],
		allowedMentions: { parse: [] }
	});
}
