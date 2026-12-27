import {
	ChannelType,
	type ChatInputCommandInteraction,
	type Client,
	PermissionFlagsBits,
	SlashCommandSubcommandBuilder
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { NoticeKind } from '../generated/prisma/client.js';
import { issueToken, repository, request } from './app.js';

export const deploymentCommand = new SlashCommandSubcommandBuilder()
	.setName('deploye')
	.setDescription('Confirmer la mise en production sur dinorpg.fr')
	.addIntegerOption(o =>
		o
			.setName('issue')
			.setDescription('Numéro de l’issue GitHub')
			.setRequired(true)
			.setMinValue(1)
			.setMaxValue(2147483647)
	)
	.addStringOption(o =>
		o.setName('version').setDescription('Version déployée, par exemple 0.21.0').setRequired(true).setMaxLength(32)
	)
	.addBooleanOption(o =>
		o
			.setName('confirmer')
			.setDescription('Je confirme avoir vérifié cette modification sur dinorpg.fr')
			.setRequired(true)
	);

export function noticeKind(old: string | null, state: string): NoticeKind | null {
	if (state === old) return null;
	if (state === 'closed') return 'CLOSED';
	return old === 'closed' && state === 'open' ? 'REOPENED' : null;
}

export function noticeText(kind: NoticeKind, reason: string | null, version: string | null) {
	if (kind === 'DEPLOYED')
		return '🚀 La modification est disponible sur https://dinorpg.fr en version ' + version + '.';
	if (kind === 'REOPENED') return '🔄 L’issue GitHub a été rouverte. Le suivi reprend dans ce salon.';
	if (reason === 'completed')
		return '✅ L’équipe a marqué cette issue comme terminée sur GitHub. La mise en production reste à confirmer.';
	if (reason === 'not_planned') return 'L’issue a été fermée sur GitHub sans intervention prévue.';
	if (reason === 'duplicate') return 'L’issue a été fermée sur GitHub comme doublon.';
	return 'L’issue a été fermée sur GitHub. Consulte le lien pour connaître les détails.';
}

export async function confirmDeployment(i: ChatInputCommandInteraction) {
	if (!i.guildId || i.guildId !== process.env.GUILD_ID || !i.memberPermissions?.has(PermissionFlagsBits.Administrator))
		return 'Accès refusé.';
	if (process.env.GITHUB_SYNC_ENABLED !== 'true') return 'Synchronisation GitHub désactivée.';
	if (!i.options.getBoolean('confirmer', true)) return 'Annonce annulée.';
	const version = i.options.getString('version', true).trim();
	if (!/^v?\d+\.\d+\.\d+([+-][A-Za-z0-9.-]+)?$/.test(version)) return 'Version invalide. Exemple : 0.21.0';
	const issueNumber = i.options.getInteger('issue', true);
	const issue = await request('/repos/' + repository + '/issues/' + issueNumber, await issueToken());
	if (
		issue.number !== issueNumber ||
		issue.pull_request ||
		issue.state !== 'closed' ||
		issue.state_reason !== 'completed'
	)
		return 'Cette issue doit être terminée sur GitHub.';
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
	if (!result) return 'Aucun ticket public résolu et synchronisé pour cette issue.';
	return result.count
		? 'Annonces de déploiement en attente : ' + result.count
		: 'Déploiement déjà enregistré pour cette résolution.';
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
		const text = noticeText(item.kind, link.closeReason, item.version);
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
	} catch (error) {
		if ((error as { code?: number })?.code === 10003) return await skip();
		console.error('[github] Notice failed', item.id);
		await prisma.ticketNotice.update({
			where,
			data: { availableAt: new Date(Date.now() + Math.min(3600000, 5000 * 2 ** item.attempts)) }
		});
	}
}
