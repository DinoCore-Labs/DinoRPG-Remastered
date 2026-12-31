import {
	FileUploadBuilder,
	LabelBuilder,
	MessageFlags,
	ModalBuilder,
	type ModalSubmitInteraction,
	type StringSelectMenuInteraction,
	TextInputBuilder,
	TextInputStyle
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { TicketType } from '../generated/prisma/client.js';
import { language, messages } from '../i18n/index.js';
import { ensureChannel } from './channel.js';
import { reviewDuplicates } from './duplicates.js';
import { categories, enabledTypes, isPublicType } from './panel.js';
import { imageLimit } from './screenshots.js';

export const formPrefix = 'dinorpg:ticket:form:v2:';
type Field = [key: string, label: keyof ReturnType<typeof messages>, max: number, optional?: boolean];
const fields: Record<TicketType, Field[]> = {
	BUG: [
		['steps', 'steps', 1000],
		['expected', 'expected', 500],
		['actual', 'actual', 700]
	],
	SUGGESTION: [
		['idea', 'idea', 1200],
		['benefit', 'benefit', 700]
	],
	TRANSLATION: [
		['context', 'translationContext', 200],
		['original', 'original', 700],
		['replacement', 'replacement', 700]
	],
	ACCOUNT: [
		['player', 'player', 80],
		['problem', 'problem', 1000]
	],
	REPORT: [
		['player', 'reported', 80],
		['when', 'when', 80],
		['facts', 'facts', 1200]
	],
	SECURITY: [
		['area', 'area', 120],
		['impact', 'impact', 1000]
	],
	OTHER: [['request', 'request', 1500]]
};

async function activeType(
	guildId: string | null,
	channelId: string | null,
	messageId: string | undefined,
	value: string
) {
	if (!guildId || !channelId || !messageId) return;
	const panel = await prisma.ticketPanel.findUnique({ where: { channelId } });
	if (panel?.guildId !== guildId || panel.messageId !== messageId) return;
	return (await enabledTypes()).find(key => key === value);
}

export async function openForm(i: StringSelectMenuInteraction) {
	const ui = messages(i.locale);
	const type = await activeType(i.guildId, i.channelId, i.message.id, i.values[0]);
	if (!type) return i.reply({ content: ui.unavailable, flags: MessageFlags.Ephemeral });
	const modal = new ModalBuilder().setTitle(ui[categories[type][1]]).setCustomId(formPrefix + type + ':' + i.id);
	const inputs: Field[] = [['title', 'subject', 150], ...fields[type]];
	for (const [key, label, max, optional] of inputs) {
		const input = new TextInputBuilder()
			.setCustomId(key)
			.setStyle(max <= 150 ? TextInputStyle.Short : TextInputStyle.Paragraph)
			.setMaxLength(max)
			.setRequired(!optional);
		if (key === 'title') input.setPlaceholder(ui.summary);
		if (key === 'context') input.setPlaceholder(ui.translationExample);
		const component = new LabelBuilder().setLabel(ui[label]).setTextInputComponent(input);
		if (key === 'title' && isPublicType(type)) component.setDescription(ui.publicWarning);
		if (type === 'BUG' && key === 'steps') component.setDescription(ui.deviceHint);
		modal.addLabelComponents(component);
	}
	const upload = new FileUploadBuilder()
		.setCustomId('screenshots')
		.setMinValues(0)
		.setMaxValues(imageLimit)
		.setRequired(false);
	modal.addLabelComponents(
		new LabelBuilder().setLabel(ui.screenshots).setDescription(ui.screenshotHint).setFileUploadComponent(upload)
	);
	return i.showModal(modal);
}

export async function submitForm(i: ModalSubmitInteraction) {
	const ui = messages(i.locale);
	const [value, submissionId, ...extra] = i.customId.slice(formPrefix.length).split(':');
	if (!i.guildId || !i.customId.startsWith(formPrefix) || extra.length || !/^\d{17,20}$/.test(submissionId))
		return ui.unavailable;
	const type = await activeType(i.guildId, i.channelId, i.message?.id, value);
	if (!type) return ui.unavailable;
	const title = i.fields.getTextInputValue('title').trim();
	if (!title || title.length > 150 || /[\r\n]/.test(title)) return ui.invalidTitle;
	const parts: string[] = [];
	// Older translation modals have separate language and location inputs.
	const questions: Field[] =
		type === 'TRANSLATION' && i.fields.fields?.has('language')
			? [['language', 'language', 40], ['location', 'location', 150], ...fields.TRANSLATION.slice(1)]
			: fields[type];
	for (const [key, label, max, optional] of questions) {
		const answer = i.fields.getTextInputValue(key).trim();
		if ((!optional && !answer) || answer.length > max) return ui.invalidField + ui[label] + ui.reopenForm;
		if (answer) parts.push(ui[label] + '\n' + answer);
	}
	// A modal opened before deployment may still contain the old device field.
	if (type === 'BUG' && i.fields.fields?.has('device')) {
		const device = i.fields.getTextInputValue('device').trim();
		if (device.length > 100) return ui.invalidField + ui.device + ui.reopenForm;
		if (device) parts.push(ui.device + '\n' + device);
	}
	const authorId = i.user.id;
	const guildId = i.guildId;
	if (type === 'BUG' || type === 'SUGGESTION') {
		const decision = await reviewDuplicates(i, type, title, submissionId);
		if (decision === 'cancel') return ui.cancelled;
		if (decision === 'expired') return ui.duplicateExpired;
		if (decision === 'create' && (await activeType(guildId, i.channelId, i.message?.id, value)) !== type)
			return ui.unavailable;
	}
	const data = {
		submissionId,
		locale: language(i.locale),
		publicAtCreation: isPublicType(type),
		guildId,
		authorId,
		type,
		title,
		description: parts.join('\n\n'),
		history: { create: { action: 'CREATED' as const, actorId: authorId, toStatus: 'OPEN' as const } }
	};
	const select = { id: true, channelId: true };
	const ticket = await prisma.ticket.create({ data, select }).catch(async (error: unknown) => {
		if ((error as { code?: string })?.code === 'P2002') {
			const existing = await prisma.ticket.findFirst({ where: { submissionId, guildId, authorId, type }, select });
			if (existing) return existing;
		}
		throw error;
	});
	if (ticket.channelId) return '🎫 Ticket #' + ticket.id + ' · <#' + ticket.channelId + '>';
	if (!i.guild) return 'Ticket #' + ticket.id + ui.saved;
	const uploads = i.fields.fields?.has('screenshots') ? i.fields.getUploadedFiles('screenshots') : null;
	return ensureChannel(i.guild, ticket.id, i.locale, false, uploads ? [...uploads.values()] : []);
}
