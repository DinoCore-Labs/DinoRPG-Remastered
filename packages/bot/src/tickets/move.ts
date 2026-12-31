import { ChannelType, type Guild, type TextChannel } from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { Ticket, TicketCategory } from '../generated/prisma/client.js';
import { log } from '../log.js';
import { matches, permissions, prefixes } from './channel.js';
import { timers } from './deadlines.js';
import { isPublicType } from './panel.js';

export function guard(t: Ticket & { category: TicketCategory }) {
	if (!t.channelId) throw new Error('Missing ticket channel');
	return {
		id: t.id,
		type: t.type,
		channelId: t.channelId,
		guildId: t.guildId,
		controlsId: t.controlsId,
		assignedToId: t.assignedToId,
		status: t.status,
		updatedAt: t.updatedAt,
		category: { staffRoleId: t.category.staffRoleId }
	};
}

export async function moveTicket(
	guild: Guild,
	channel: TextChannel,
	t: Ticket & { category: TicketCategory },
	dest: TicketCategory,
	actorId: string
) {
	const visible = t.publicAtCreation && isPublicType(t.type);
	const before = permissions(guild, t.authorId, t.category.staffRoleId, visible);
	if (!matches(channel, before) || visible !== isPublicType(dest.type) || !dest.enabled || dest.type === t.type)
		return null;
	const role = dest.staffRoleId;
	if (role) {
		const target = await guild.roles.fetch(role);
		if (!target || target.managed || role === guild.id) return null;
	}
	const parent = dest.discordCategoryId;
	if (parent && (await guild.channels.fetch(parent))?.type !== ChannelType.GuildCategory) return null;
	const next = permissions(guild, t.authorId, role, visible);
	const name = prefixes[dest.type] + '-' + String(t.id).padStart(4, '0');
	const previous = { name: channel.name, parent: channel.parentId, permissionOverwrites: before };
	let attempted = false;
	try {
		return await prisma.$transaction(
			async tx => {
				const current = await tx.ticketCategory.findFirst({
					where: { type: dest.type, enabled: true, staffRoleId: role, discordCategoryId: parent }
				});
				if (!current) return null;
				const updated = await tx.ticket.update({
					where: { ...guard(t), githubPendingAt: null, githubIssue: null, suggestionCard: null },
					data: {
						type: dest.type,
						...timers(t.status, 'OPEN'),
						status: 'OPEN',
						assignedToId: null,
						history: {
							create: {
								actorId,
								action: 'RECLASSIFIED',
								fromType: t.type,
								toType: dest.type,
								fromStatus: t.status,
								toStatus: 'OPEN'
							}
						}
					}
				});
				attempted = true;
				const edited = await channel.edit({
					name,
					parent,
					permissionOverwrites: next,
					lockPermissions: false,
					reason: 'Ticket #' + t.id
				});
				if (!matches(edited, next) || edited.parentId !== parent) throw new Error('Unexpected ticket permissions');
				return updated;
			},
			{ timeout: 15000, isolationLevel: 'Serializable' }
		);
	} catch (error) {
		log('ticket.transition_failed', { ticketId: t.id }, error);
		if (attempted) {
			const saved = await prisma.ticket.findUniqueOrThrow({ where: { id: t.id } });
			if (saved.type === dest.type) return saved;
			const actual = await guild.channels.fetch(channel.id, { force: true });
			if (
				saved.type === t.type &&
				actual?.type === ChannelType.GuildText &&
				saved.status === t.status &&
				saved.channelId === channel.id &&
				// An unrelated update (such as a first reply) must not prevent restoration.
				actual.parentId === parent &&
				actual.name === name &&
				matches(actual, next)
			) {
				await actual.edit({ ...previous, lockPermissions: false, reason: 'Rollback #' + t.id });
			}
		}
		return null;
	}
}
