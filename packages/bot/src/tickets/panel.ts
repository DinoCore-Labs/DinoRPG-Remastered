import {
	ActionRowBuilder,
	EmbedBuilder,
	type GuildTextBasedChannel,
	RESTJSONErrorCodes,
	StringSelectMenuBuilder
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { TicketType } from '../generated/prisma/client.js';

export const panelId = 'dinorpg:ticket:category';
export function isPublicType(type: TicketType) {
	return type === 'BUG' || type === 'SUGGESTION' || type === 'TRANSLATION';
}

export const categories = {
	BUG: ['🐛', 'Signaler un bug'],
	SUGGESTION: ['💡', 'Proposer une amélioration'],
	TRANSLATION: ['🌍', 'Signaler une erreur de traduction'],
	ACCOUNT: ['🔐', 'Problème de compte'],
	REPORT: ['🚩', 'Signaler un joueur'],
	SECURITY: ['🛡️', 'Signaler un problème de sécurité'],
	OTHER: ['❓', 'Autre demande']
} satisfies Record<TicketType, string[]>;

export async function enabledTypes() {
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
				? 'Choisis une catégorie et remplis le formulaire. Ta demande sera enregistrée et tu recevras un numéro en privé.\n\nLes bugs, suggestions et traductions sont visibles par tout le serveur. Les autres demandes restent privées. Ne communique jamais de mot de passe ni de code de connexion.'
				: 'Les demandes d’assistance sont temporairement suspendues.'
		);
	const components = [];
	if (types.length) {
		const menu = new StringSelectMenuBuilder().setCustomId(panelId).setPlaceholder('Choisir une catégorie…');
		for (const type of types) {
			const [emoji, label] = categories[type];
			menu.addOptions({
				label,
				value: type,
				description: isPublicType(type) ? 'Visible par tout le serveur' : 'Salon privé',
				emoji: { name: emoji }
			});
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
