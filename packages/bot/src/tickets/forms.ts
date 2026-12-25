import {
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
import { ensureChannel } from './channel.js';
import { categories, enabledTypes, isPublicType } from './panel.js';

export const formPrefix = 'dinorpg:ticket:form:v2:';
type Field = [key: string, label: string, max: number, optional?: boolean];
const fields: Record<TicketType, Field[]> = {
	BUG: [
		['steps', 'Étapes pour reproduire le bug', 900],
		['expected', 'Résultat attendu', 500],
		['actual', 'Résultat obtenu', 700],
		['device', 'Navigateur et appareil', 100, true]
	],
	SUGGESTION: [
		['idea', 'Que proposes-tu ?', 1200],
		['benefit', 'Quel problème cela résoudrait-il ?', 700]
	],
	TRANSLATION: [
		['language', 'Langue concernée', 40],
		['location', 'Où apparaît le texte ?', 150],
		['original', 'Texte actuel', 700],
		['replacement', 'Correction proposée', 700]
	],
	ACCOUNT: [
		['player', 'Pseudo en jeu', 80],
		['problem', 'Problème rencontré (sans données privées)', 1000]
	],
	REPORT: [
		['player', 'Pseudo du joueur concerné', 80],
		['when', 'Date et heure approximatives', 80],
		['facts', 'Que s’est-il passé ?', 1200]
	],
	SECURITY: [
		['area', 'Fonctionnalité concernée', 120],
		['impact', 'Impact observé (sans secret ni code)', 1000]
	],
	OTHER: [['request', 'Comment pouvons-nous t’aider ?', 1500]]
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

const unavailable = 'Ce panneau ou cette catégorie n’est plus disponible.';
export async function openForm(i: StringSelectMenuInteraction) {
	const type = await activeType(i.guildId, i.channelId, i.message.id, i.values[0]);
	if (!type) return i.reply({ content: unavailable, flags: MessageFlags.Ephemeral });
	const modal = new ModalBuilder().setTitle(categories[type][1]).setCustomId(formPrefix + type + ':' + i.id);
	const inputs: Field[] = [['title', 'Sujet du ticket', 150], ...fields[type]];
	for (const [key, label, max, optional] of inputs) {
		const input = new TextInputBuilder()
			.setCustomId(key)
			.setStyle(max <= 150 ? TextInputStyle.Short : TextInputStyle.Paragraph)
			.setMaxLength(max)
			.setRequired(!optional);
		if (key === 'title') input.setPlaceholder('Résumé sans mot de passe ni donnée personnelle');
		const component = new LabelBuilder().setLabel(label).setTextInputComponent(input);
		if (key === 'title' && isPublicType(type))
			component.setDescription('Tout le serveur pourra lire ce formulaire, les échanges et les pièces jointes.');
		modal.addLabelComponents(component);
	}
	return i.showModal(modal);
}

export async function submitForm(i: ModalSubmitInteraction) {
	const [value, submissionId, ...extra] = i.customId.slice(formPrefix.length).split(':');
	if (!i.guildId || !i.customId.startsWith(formPrefix) || extra.length || !/^\d{17,20}$/.test(submissionId))
		return unavailable;
	const type = await activeType(i.guildId, i.channelId, i.message?.id, value);
	if (!type) return unavailable;
	const title = i.fields.getTextInputValue('title').trim();
	if (!title || title.length > 150 || /[\r\n]/.test(title)) return 'Sujet invalide. Rouvre le formulaire.';
	const parts: string[] = [];
	for (const [key, label, max, optional] of fields[type]) {
		const answer = i.fields.getTextInputValue(key).trim();
		if ((!optional && !answer) || answer.length > max) return 'Champ invalide : ' + label + '. Rouvre le formulaire.';
		if (answer) parts.push(label + '\n' + answer);
	}
	const authorId = i.user.id;
	const guildId = i.guildId;
	const data = {
		submissionId,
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
	if (!i.guild) return 'Ticket #' + ticket.id + ' enregistré. Contacte un administrateur avec ce numéro.';
	return ensureChannel(i.guild, ticket.id);
}
