import {
	ActionRowBuilder,
	EmbedBuilder,
	type GuildTextBasedChannel,
	RESTJSONErrorCodes,
	StringSelectMenuBuilder,
	type StringSelectMenuInteraction
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { TicketType } from '../generated/prisma/client.js';

export const panelId = 'dinorpg:ticket:category';
const categories = {
	BUG: ['🐛', 'Signaler un bug'],
	SUGGESTION: ['💡', 'Proposer une amélioration'],
	TRANSLATION: ['🌍', 'Signaler une erreur de traduction'],
	ACCOUNT: ['🔐', 'Problème de compte'],
	REPORT: ['🚩', 'Signaler un joueur'],
	SECURITY: ['🛡️', 'Signaler un problème de sécurité'],
	OTHER: ['❓', 'Autre demande']
} satisfies Record<TicketType, string[]>;

async function enabledTypes() {
	const rows = await prisma.ticketCategory.findMany({ where: { enabled: true }, select: { type: true } });
	const enabled = new Set(rows.map(row => row.type));
	return (Object.keys(categories) as TicketType[]).filter(type => enabled.has(type));
}

function render(types: TicketType[]) {
	const embed = new EmbedBuilder()
		.setColor(0x99501f)
		.setTitle('🎫 Assistance DinoRPG Remastered')
		.setDescription(
			types.length
				? 'Choisis une catégorie pour découvrir les options d’assistance.\n\n**Aperçu** · La création de tickets sera disponible prochainement.\nNe publie aucune information personnelle dans ce salon.'
				: 'Les demandes d’assistance sont temporairement suspendues.'
		);
	const components = [];
	if (types.length) {
		const menu = new StringSelectMenuBuilder().setCustomId(panelId).setPlaceholder('Choisir une catégorie…');
		for (const type of types) {
			const [emoji, label] = categories[type];
			menu.addOptions({ label, value: type, emoji: { name: emoji } });
		}
		components.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu));
	}
	return { embeds: [embed], components };
}

const installing = new Set<string>();

export async function installPanel(channel: GuildTextBasedChannel) {
	const channelId = channel.id;
	if (installing.has(channelId)) return 'Installation déjà en cours dans ce salon.';
	installing.add(channelId);
	try {
		const payload = render(await enabledTypes());
		const current = await prisma.ticketPanel.findUnique({ where: { channelId } });
		if (current) {
			try {
				await channel.messages.edit(current.messageId, payload);
				return 'Panneau mis à jour.';
			} catch (error) {
				if ((error as { code?: number })?.code !== RESTJSONErrorCodes.UnknownMessage) throw error;
			}
		}
		const message = await channel.send(payload);
		try {
			await prisma.ticketPanel.upsert({
				where: { channelId },
				create: { channelId, guildId: channel.guildId, messageId: message.id },
				update: { messageId: message.id }
			});
		} catch (error) {
			await message.delete().catch(() => console.error('[bot] Orphan ticket panel', message.id));
			throw error;
		}
		return 'Panneau installé.';
	} finally {
		installing.delete(channelId);
	}
}

export async function previewCategory(interaction: StringSelectMenuInteraction) {
	const panel = await prisma.ticketPanel.findUnique({ where: { channelId: interaction.channelId } });
	if (!panel || panel.guildId !== interaction.guildId || panel.messageId !== interaction.message.id)
		return 'Ce panneau n’est plus actif.';
	const type = (await enabledTypes()).find(key => key === interaction.values[0]);
	if (!type) return 'Cette catégorie est indisponible.';
	return `**${categories[type][1]}** · Aperçu uniquement. Aucun ticket n’a été créé.`;
}
