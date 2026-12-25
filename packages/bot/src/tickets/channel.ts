import {
	ChannelType,
	EmbedBuilder,
	type Guild,
	OverwriteType,
	PermissionFlagsBits as P,
	type TextChannel
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { TicketType } from '../generated/prisma/client.js';
import { categories } from './panel.js';

const prefixes: Record<TicketType, string> = {
	BUG: 'bug',
	SUGGESTION: 'suggestion',
	TRANSLATION: 'traduction',
	ACCOUNT: 'compte',
	REPORT: 'signalement',
	SECURITY: 'securite',
	OTHER: 'autre'
};

function permissions(guild: Guild, authorId: string, staff: string | null) {
	const access = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles];
	return [
		{ id: guild.id, type: OverwriteType.Role, deny: [P.ViewChannel] },
		{ id: guild.client.user.id, type: OverwriteType.Member, allow: [...access, P.EmbedLinks, P.ManageChannels] },
		{ id: authorId, type: OverwriteType.Member, allow: access },
		...(staff ? [{ id: staff, type: OverwriteType.Role, allow: access }] : [])
	];
}

async function discard(channel: TextChannel) {
	await channel.delete('Salon de ticket non lié').catch(() => console.error('[tickets] Cleanup failed', channel.id));
}

const pending = new Map<number, Promise<string>>();

export function ensureChannel(guild: Guild, id: number) {
	const current = pending.get(id);
	if (current) return current;
	const job = provision(guild, id)
		.catch((error: unknown) => {
			console.error('[tickets] Channel creation failed', id, (error as { code?: number })?.code ?? 'configuration');
			return 'Ticket #' + id + ' enregistré. Salon indisponible. Communique uniquement ce numéro à un administrateur.';
		})
		.finally(() => pending.delete(id));
	pending.set(id, job);
	return job;
}

async function provision(guild: Guild, id: number) {
	const ticket = await prisma.ticket.findFirst({ where: { id, guildId: guild.id }, include: { category: true } });
	if (!ticket || ticket.status === 'CLOSED') return 'Ticket introuvable ou fermé.';
	const link = (channelId: string) => '🎫 Ticket #' + id + ' · <#' + channelId + '>';
	if (ticket.channelId) return link(ticket.channelId);
	const { staffRoleId: staff, discordCategoryId: parent } = ticket.category;
	if (staff !== null && (!staff || staff === guild.id || !(await guild.roles.fetch(staff))))
		throw new Error('Invalid staff role');
	if (parent !== null && (!parent || (await guild.channels.fetch(parent))?.type !== ChannelType.GuildCategory))
		throw new Error('Invalid category');
	const rules = permissions(guild, ticket.authorId, staff);
	const channel = await guild.channels.create({
		type: ChannelType.GuildText,
		name: prefixes[ticket.type] + '-' + String(id).padStart(4, '0'),
		parent,
		permissionOverwrites: rules,
		reason: 'Ticket #' + id
	});
	const actual = channel.permissionOverwrites.cache;
	if (
		actual.size !== rules.length ||
		!rules.every(rule => {
			const entry = actual.get(rule.id);
			return (
				entry?.type === rule.type &&
				(rule.id === guild.id
					? entry.deny.has(P.ViewChannel) && !entry.allow.has(P.ViewChannel)
					: entry.allow.has(P.ViewChannel))
			);
		})
	) {
		await discard(channel);
		throw new Error('Unexpected permissions');
	}
	const where = { id, guildId: guild.id, channelId: null, status: { not: 'CLOSED' as const } };
	const data = { channelId: channel.id };
	let linked;
	try {
		linked = await prisma.ticket.updateMany({ where, data });
	} catch (error) {
		// A lost database response may hide a successful commit.
		const saved = await prisma.ticket.findUnique({ where: { id }, select: { channelId: true } });
		if (saved?.channelId !== channel.id) {
			await discard(channel);
			throw error;
		}
	}
	if (linked?.count === 0) {
		await discard(channel);
		const saved = await prisma.ticket.findUnique({ where: { id }, select: { channelId: true } });
		return saved?.channelId ? link(saved.channelId) : 'Ticket #' + id + ' indisponible.';
	}
	const embed = new EmbedBuilder()
		.setColor(0x99501f)
		.setTitle(ticket.title)
		.setAuthor({ name: 'Ticket #' + id + ' · ' + categories[ticket.type][1] })
		.setDescription(ticket.description)
		.setTimestamp(ticket.createdAt)
		.setFooter({ text: 'Ne communique jamais ton mot de passe ni tes codes de connexion.' });
	try {
		await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
	} catch {
		console.error('[tickets] Summary failed', id, channel.id);
		return link(channel.id) + ' · Résumé indisponible. Ta demande est enregistrée.';
	}
	return link(channel.id);
}
