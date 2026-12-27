import {
	ActionRowBuilder,
	EmbedBuilder,
	type GuildTextBasedChannel,
	RESTJSONErrorCodes,
	StringSelectMenuBuilder
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { TicketType } from '../generated/prisma/client.js';
import { messages, shared } from '../i18n/index.js';
import { log } from '../log.js';

export const panelId = 'dinorpg:ticket:category';
export function isPublicType(type: TicketType) {
	return type === 'BUG' || type === 'SUGGESTION' || type === 'TRANSLATION';
}

export const categories = {
	BUG: ['🐛', 'reportBug'],
	SUGGESTION: ['💡', 'suggest'],
	TRANSLATION: ['🌍', 'translation'],
	ACCOUNT: ['🔐', 'account'],
	REPORT: ['🚩', 'report'],
	SECURITY: ['🛡️', 'security'],
	OTHER: ['❓', 'other']
} as const satisfies Record<TicketType, readonly [string, keyof typeof shared]>;

export async function enabledTypes() {
	const rows = await prisma.ticketCategory.findMany({ where: { enabled: true }, select: { type: true } });
	const enabled = new Set(rows.map(row => row.type));
	return (Object.keys(categories) as TicketType[]).filter(type => enabled.has(type));
}

function render(types: TicketType[]) {
	const embed = new EmbedBuilder()
		.setColor(0x99501f)
		.setTitle(shared.assistance)
		.setDescription(types.length ? shared.instructions : shared.paused);
	const components = [];
	if (types.length) {
		const menu = new StringSelectMenuBuilder().setCustomId(panelId).setPlaceholder(shared.choose);
		for (const type of types) {
			const [emoji, label] = categories[type];
			menu.addOptions({
				label: shared[label],
				value: type,
				description: isPublicType(type) ? shared.publicChannel : shared.privateChannel,
				emoji: { name: emoji }
			});
		}
		components.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu));
	}
	return { embeds: [embed], components };
}

const installing = new Set<string>();

export async function installPanel(channel: GuildTextBasedChannel, locale?: string) {
	const ui = messages(locale);
	const channelId = channel.id;
	if (installing.has(channelId)) return ui.installing;
	installing.add(channelId);
	try {
		const payload = render(await enabledTypes());
		const current = await prisma.ticketPanel.findUnique({ where: { channelId } });
		if (current) {
			try {
				await channel.messages.edit(current.messageId, payload);
				return ui.refreshed;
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
			await message.delete().catch(err => log('ticket.panel_cleanup_failed', {}, err));
			throw error;
		}
		return ui.installed;
	} finally {
		installing.delete(channelId);
	}
}
