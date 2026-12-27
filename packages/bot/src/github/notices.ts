import {
	ChannelType,
	type ChatInputCommandInteraction,
	type Client,
	PermissionFlagsBits,
	SlashCommandSubcommandBuilder
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { NoticeKind } from '../generated/prisma/client.js';
import { messages, translations } from '../i18n/index.js';
import { log } from '../log.js';
import { issueToken, repository, request } from './app.js';

export const deploymentCommand = new SlashCommandSubcommandBuilder()
	.setName('deploye')
	.setDescription(messages().deploy)
	.setDescriptionLocalizations(translations('deploy'))
	.addIntegerOption(o =>
		o
			.setName('issue')
			.setDescription(messages().issue)
			.setDescriptionLocalizations(translations('issue'))
			.setRequired(true)
			.setMinValue(1)
			.setMaxValue(2147483647)
	)
	.addStringOption(o =>
		o
			.setName('version')
			.setDescription(messages().version)
			.setDescriptionLocalizations(translations('version'))
			.setRequired(true)
			.setMaxLength(32)
	)
	.addBooleanOption(o =>
		o
			.setName('confirmer')
			.setDescription(messages().confirm)
			.setDescriptionLocalizations(translations('confirm'))
			.setRequired(true)
	);

export function noticeKind(old: string | null, state: string): NoticeKind | null {
	if (state === old) return null;
	if (state === 'closed') return 'CLOSED';
	return old === 'closed' && state === 'open' ? 'REOPENED' : null;
}

export function noticeText(kind: NoticeKind, reason: string | null, version: string | null, locale?: string) {
	const ui = messages(locale);
	if (kind === 'DEPLOYED') return ui.deployed + version + '.';
	if (kind === 'REOPENED') return ui.reopened;
	if (reason === 'completed') return ui.completed;
	if (reason === 'not_planned') return ui.notPlanned;
	if (reason === 'duplicate') return ui.duplicate;
	return ui.closed;
}

export async function confirmDeployment(i: ChatInputCommandInteraction) {
	const ui = messages(i.locale);
	if (!i.guildId || i.guildId !== process.env.GUILD_ID || !i.memberPermissions?.has(PermissionFlagsBits.Administrator))
		return ui.denied;
	if (process.env.GITHUB_SYNC_ENABLED !== 'true') return ui.disabled;
	if (!i.options.getBoolean('confirmer', true)) return ui.cancelNotice;
	const version = i.options.getString('version', true).trim();
	if (!/^v?\d+\.\d+\.\d+([+-][A-Za-z0-9.-]+)?$/.test(version)) return ui.invalidVersion;
	const issueNumber = i.options.getInteger('issue', true);
	const issue = await request('/repos/' + repository + '/issues/' + issueNumber, await issueToken());
	if (
		issue.number !== issueNumber ||
		issue.pull_request ||
		issue.state !== 'closed' ||
		issue.state_reason !== 'completed'
	)
		return ui.mustComplete;
	const guildId = i.guildId;
	const result = await prisma.$transaction(async tx => {
		const links = await tx.ticketGithubIssue.findMany({
			where: {
				repository,
				issueNumber,
				issueState: 'closed',
				ticket: { guildId, publicAtCreation: true, status: 'RESOLVED', channelId: { not: null } }
			}
		});
		if (!links.length) return null;
		return tx.ticketNotice.createMany({
			data: links.map(l => ({
				ticketId: l.ticketId,
				revision: l.revision,
				kind: 'DEPLOYED' as const,
				version,
				confirmedBy: i.user.id
			})),
			skipDuplicates: true
		});
	});
	if (!result) return ui.noMatch;
	return result.count ? ui.pending + result.count : ui.recorded;
}

export async function deliverNotice(client: Client, guildId: string) {
	const due = { sentAt: null, skippedAt: null, availableAt: { lte: new Date() } };
	const item = await prisma.ticketNotice.findFirst({ where: due, orderBy: { id: 'asc' } });
	if (!item) return;
	const where = { id: item.id };
	const claim = await prisma.ticketNotice.updateMany({
		where: { ...where, ...due },
		data: { availableAt: new Date(Date.now() + 90000), attempts: { increment: 1 } }
	});
	if (!claim.count) return;
	const skip = () => prisma.ticketNotice.update({ where, data: { skippedAt: new Date() } });
	try {
		const link = await prisma.ticketGithubIssue.findUnique({
			where: { ticketId: item.ticketId },
			include: { ticket: true }
		});
		const t = link?.ticket;
		if (
			!link ||
			!t ||
			link.repository !== repository ||
			link.revision !== item.revision ||
			t.guildId !== guildId ||
			!t.channelId ||
			!t.publicAtCreation ||
			t.status === 'CLOSED' ||
			!['BUG', 'SUGGESTION', 'TRANSLATION'].includes(t.type)
		)
			return await skip();
		if (item.kind === 'DEPLOYED' && (link.issueState !== 'closed' || t.status !== 'RESOLVED')) return await skip();
		if (
			item.kind === 'CLOSED' &&
			(await prisma.ticketNotice.findFirst({ where: { ticketId: t.id, revision: item.revision, kind: 'DEPLOYED' } }))
		)
			return await skip();
		const channel = await client.channels.fetch(t.channelId);
		if (!channel || channel.type !== ChannelType.GuildText || channel.guildId !== guildId) return await skip();
		const text = noticeText(item.kind, link.closeReason, item.version, t.locale);
		await channel.send({
			content:
				'<@' +
				t.authorId +
				'> · Ticket #' +
				t.id +
				'\n' +
				text +
				'\n<https://github.com/' +
				repository +
				'/issues/' +
				link.issueNumber +
				'>',
			allowedMentions: { parse: [], users: [t.authorId] },
			nonce: 'ticket-notice-' + item.id,
			enforceNonce: true
		});
		await prisma.ticketNotice.update({ where, data: { sentAt: new Date() } });
		log('github.notice_sent', { noticeId: item.id, ticketId: t.id, issueNumber: link.issueNumber });
	} catch (error) {
		if ((error as { code?: number })?.code === 10003) return await skip();
		log('github.notice_retry', { noticeId: item.id, ticketId: item.ticketId, attempt: item.attempts + 1 }, error);
		await prisma.ticketNotice.update({
			where,
			data: { availableAt: new Date(Date.now() + Math.min(3600000, 5000 * 2 ** item.attempts)) }
		});
	}
}
