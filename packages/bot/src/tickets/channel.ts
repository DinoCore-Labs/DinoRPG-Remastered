import {
	ChannelType,
	EmbedBuilder,
	type Guild,
	OverwriteType,
	PermissionFlagsBits as P,
	PermissionsBitField,
	type TextChannel
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { Ticket, TicketType } from '../generated/prisma/client.js';
import { messages, shared } from '../i18n/index.js';
import { log } from '../log.js';
import { categories, isPublicType } from './panel.js';
import { type Screenshot, screenshots } from './screenshots.js';
import { controls } from './staff.js';

const prefixes: Record<TicketType, string> = {
	BUG: 'bug',
	SUGGESTION: 'suggestion',
	TRANSLATION: 'traduction',
	ACCOUNT: 'compte',
	REPORT: 'signalement',
	SECURITY: 'securite',
	OTHER: 'autre'
};

function permissions(guild: Guild, authorId: string, staff: string | null, visible: boolean) {
	const access = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles];
	const everyone = visible
		? {
				allow: [P.ViewChannel, P.ReadMessageHistory],
				deny: [P.SendMessages, P.AttachFiles, P.CreatePublicThreads, P.CreatePrivateThreads, P.SendMessagesInThreads]
			}
		: { deny: [P.ViewChannel] };
	return [
		{ id: guild.id, type: OverwriteType.Role, ...everyone },
		{ id: guild.client.user.id, type: OverwriteType.Member, allow: [...access, P.EmbedLinks, P.ManageChannels] },
		{ id: authorId, type: OverwriteType.Member, allow: access },
		...(staff ? [{ id: staff, type: OverwriteType.Role, allow: access }] : [])
	];
}

function matches(channel: TextChannel, rules: ReturnType<typeof permissions>) {
	const actual = channel.permissionOverwrites.cache;
	return (
		actual.size === rules.length &&
		rules.every(rule => {
			const entry = actual.get(rule.id);
			return (
				entry?.type === rule.type &&
				entry.allow.bitfield === new PermissionsBitField(rule.allow ?? []).bitfield &&
				entry.deny.bitfield === new PermissionsBitField('deny' in rule ? rule.deny : []).bitfield
			);
		})
	);
}

async function discard(channel: TextChannel) {
	await channel.delete('Salon de ticket non lié').catch(error => log('ticket.cleanup_failed', {}, error));
}

const pending = new Map<number, Promise<string>>();

export function ensureChannel(
	guild: Guild,
	id: number,
	locale?: string,
	recover = false,
	uploads: readonly Screenshot[] = []
) {
	const ui = messages(locale);
	const current = pending.get(id);
	if (current) return current;
	const job = provision(guild, id, locale, recover, uploads)
		.catch((error: unknown) => {
			log('ticket.channel_failed', { ticketId: id }, error);
			return 'Ticket #' + id + ui.noChannel + (uploads.length ? '\n' + ui.screenshotsMissing : '');
		})
		.finally(() => pending.delete(id));
	pending.set(id, job);
	return job;
}

async function provision(
	guild: Guild,
	id: number,
	locale?: string,
	recover = false,
	uploads: readonly Screenshot[] = []
) {
	const ui = messages(locale);
	const ticket = await prisma.ticket.findFirst({ where: { id, guildId: guild.id }, include: { category: true } });
	if (!ticket || ticket.status === 'CLOSED') return ui.notFound;
	const link = (channelId: string) => '🎫 Ticket #' + id + ' · <#' + channelId + '>';
	if (ticket.channelId && (!recover || ticket.controlsId)) return link(ticket.channelId);
	const { staffRoleId: staff, discordCategoryId: parent } = ticket.category;
	if (staff !== null && (!staff || staff === guild.id || !(await guild.roles.fetch(staff))))
		throw new Error('Invalid staff role');
	if (parent !== null && (!parent || (await guild.channels.fetch(parent))?.type !== ChannelType.GuildCategory))
		throw new Error('Invalid category');
	const visible = ticket.publicAtCreation && isPublicType(ticket.type);
	const rules = permissions(guild, ticket.authorId, staff, visible);
	if (ticket.channelId) {
		const result = link(ticket.channelId);
		try {
			const existing = await guild.channels.fetch(ticket.channelId, { force: true });
			if (existing?.type !== ChannelType.GuildText || existing.guildId !== guild.id || !matches(existing, rules))
				return result + ui.noSummary;
			// A crash can happen after Discord accepts the post and before controlsId is saved.
			const recent = await existing.messages.fetch({ limit: 100 });
			const sent = recent.find(
				m => m.author.id === guild.client.user.id && m.embeds[0]?.author?.name.startsWith('Ticket #' + id + ' · ')
			);
			if (sent) {
				await recordSummary(ticket, existing.id, sent.id);
				return result;
			}
			// Never assume an older post is absent when the history is incomplete.
			if (recent.size === 100 || !existing.permissionsFor(guild.client.user)?.has(P.ReadMessageHistory))
				return result + ui.noSummary;
			const current = await prisma.ticket.findFirst({
				where: {
					id,
					guildId: guild.id,
					channelId: existing.id,
					controlsId: null,
					updatedAt: ticket.updatedAt,
					status: { not: 'CLOSED' },
					category: { staffRoleId: staff }
				}
			});
			if (!current) return result + ui.noSummary;
			await postSummary(existing, current, visible);
			return result;
		} catch (error) {
			log('ticket.summary_failed', { ticketId: id }, error);
			return result + ui.noSummary;
		}
	}
	const channel = await guild.channels.create({
		type: ChannelType.GuildText,
		name: prefixes[ticket.type] + '-' + String(id).padStart(4, '0'),
		parent,
		permissionOverwrites: rules,
		reason: 'Ticket #' + id
	});
	if (!matches(channel, rules)) {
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
		return saved?.channelId ? link(saved.channelId) : 'Ticket #' + id + ui.missing;
	}
	log('ticket.channel_ready', { ticketId: id });
	try {
		const files = visible && ticket.type === 'BUG' && uploads.length ? await screenshots(uploads).catch(() => []) : [];
		await postSummary(channel, ticket, visible, files);
		if (uploads.length && !files.length) return link(channel.id) + '\n' + ui.screenshotsMissing;
	} catch (error) {
		log('ticket.summary_failed', { ticketId: id }, error);
		return link(channel.id) + ui.noSummary + (uploads.length ? '\n' + ui.screenshotsMissing : '');
	}
	return link(channel.id);
}

async function recordSummary(ticket: Ticket, channelId: string, controlsId: string) {
	await prisma.ticket.updateMany({
		where: { id: ticket.id, guildId: ticket.guildId, channelId, controlsId: null },
		data: { controlsId }
	});
}
async function postSummary(
	channel: TextChannel,
	ticket: Ticket,
	visible: boolean,
	files: Awaited<ReturnType<typeof screenshots>> = []
) {
	const id = ticket.id;
	const embed = new EmbedBuilder()
		.setColor(0x99501f)
		.setTitle(ticket.title)
		.setAuthor({ name: 'Ticket #' + id + ' · ' + shared[categories[ticket.type][1]] })
		.setDescription(ticket.description)
		.setTimestamp(ticket.createdAt)
		.setFooter({
			text: visible ? shared.visible : shared.private
		});

	const sent = await channel.send({
		embeds: [embed],
		...(files.length ? { files } : {}),
		...controls(ticket),
		nonce: 'ticket-summary-' + id,
		enforceNonce: true
	});
	if (sent?.id) await recordSummary(ticket, channel.id, sent.id);
}
