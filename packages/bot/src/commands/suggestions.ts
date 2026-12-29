import {
	type ButtonInteraction,
	ChannelType,
	type ChatInputCommandInteraction,
	MessageFlags,
	PermissionFlagsBits as P,
	SlashCommandBuilder
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { SuggestionPhase } from '../generated/prisma/client.js';
import { refresh } from '../github/boards.js';
import { language, messages, translations } from '../i18n/index.js';
import { canProgress } from '../rules/access.js';
import { linked, order, rebuild, totals } from '../suggestions/board.js';
import { phases, vote } from '../suggestions/card.js';
import { openSuggestions } from '../suggestions/tickets.js';

const data = new SlashCommandBuilder()
	.setName('suggestions')
	.setDescription(messages().ideasBoard)
	.setDescriptionLocalizations(translations('ideasBoard'))
	.setDefaultMemberPermissions(P.Administrator);
for (const [name, key] of Object.entries({
	setup: 'ideasSetup',
	sync: 'boardSync',
	rebuild: 'boardRebuild',
	top: 'ideasTop',
	publish: 'ideasPublish',
	hide: 'boardHide',
	status: 'ideasPhase',
	reply: 'ideasReply',
	clear: 'ideasReset'
} as const)) {
	data.addSubcommand(s => {
		s.setName(name).setDescription(messages()[key]).setDescriptionLocalizations(translations(key));
		if (name === 'status')
			s.addStringOption(o =>
				o
					.setName('statut')
					.setDescription(messages().statusChange)
					.setDescriptionLocalizations(translations('statusChange'))
					.setRequired(true)
					.addChoices(
						...Object.entries(phases).map(([value, label]) => ({
							name: messages()[label],
							name_localizations: translations(label),
							value
						}))
					)
			);
		if (name === 'reply' || name === 'status')
			s.addStringOption(o =>
				o
					.setName('texte')
					.setDescription(messages().ideasReply)
					.setDescriptionLocalizations(translations('ideasReply'))
					.setMaxLength(900)
					.setRequired(name === 'reply')
			);
		if (['publish', 'hide', 'status', 'reply', 'clear'].includes(name)) {
			for (const option of ['ticket', 'issue']) {
				const label = option === 'ticket' ? 'number' : 'issue';
				s.addIntegerOption(o =>
					o
						.setName(option)
						.setDescription(messages()[label])
						.setDescriptionLocalizations(translations(label))
						.setMinValue(1)
						.setMaxValue(2147483647)
				);
			}
		}
		return s;
	});
}
async function ranking(guildId: string, channelId: string, locale: string) {
	const ui = messages(locale);
	const counts = await totals(guildId);
	const cards = await prisma.suggestionCard.findMany({
		where: { guildId, hidden: false, messageId: { not: null } },
		select: { id: true, ticketId: true, issueNumber: true, messageId: true }
	});
	const rows = cards
		.map(c => ({ ...c, yes: counts.get(c.id)?.yes ?? 0, no: counts.get(c.id)?.no ?? 0 }))
		.sort((a, b) => b.yes - a.yes || a.no - b.no || a.id - b.id)
		.slice(0, 10);
	return rows.length
		? '🏆 **' +
				ui.ideasTop +
				'**\n' +
				rows
					.map(
						(c, index) =>
							index +
							1 +
							'. [' +
							(c.issueNumber ? '#' + c.issueNumber : 'Ticket #' + c.ticketId) +
							'](https://discord.com/channels/' +
							guildId +
							'/' +
							channelId +
							'/' +
							c.messageId +
							') · 👍 ' +
							c.yes +
							' · 👎 ' +
							c.no
					)
					.join('\n')
		: ui.ideasEmpty;
}
async function sync(guildId: string) {
	const count = await prisma.ticket.count({ where: openSuggestions(guildId) });
	if (process.env.GITHUB_SYNC_ENABLED !== 'true') return count;
	return count + (await refresh(guildId, 'SUGGESTION'));
}
async function manage(i: ChatInputCommandInteraction) {
	const ui = messages(i.locale),
		guildId = i.guildId,
		sub = i.options.getSubcommand();
	if (!guildId || guildId !== process.env.GUILD_ID || !i.memberPermissions?.has(P.Administrator)) return ui.admins;

	const board = await prisma.suggestionBoard.findUnique({ where: { guildId } });
	if (sub === 'setup') {
		const channel = i.channel;
		if (
			channel?.type !== ChannelType.GuildText ||
			!i.appPermissions.has([P.ViewChannel, P.ReadMessageHistory, P.SendMessages, P.EmbedLinks]) ||
			(await prisma.ticket.findFirst({ where: { channelId: channel.id } }))
		)
			return ui.boardPermissions;
		if (board && board.channelId !== channel.id) return ui.ideasConflict + ' <#' + board.channelId + '>';
		await prisma.suggestionBoard.upsert({ where: { guildId }, create: { guildId, channelId: channel.id }, update: {} });
		rebuild();
		const threads = i.appPermissions.has([P.CreatePublicThreads, P.SendMessagesInThreads]);
		return ui.boardOk + ' <#' + channel.id + '> · ' + (await sync(guildId)) + (threads ? '' : '\n' + ui.ideasThread);
	}
	if (!board) return ui.ideasMissing;
	if (sub === 'top') return ranking(guildId, board.channelId, i.locale);
	if (sub === 'sync') return ui.boardOk + ' · ' + (await sync(guildId));
	if (sub === 'rebuild') {
		rebuild();
		return ui.boardOk;
	}
	const ticketId = i.options.getInteger('ticket');
	let issueNumber = i.options.getInteger('issue');
	if (!!ticketId === !!issueNumber) return ui.ideasTarget;
	if (ticketId) {
		const ticket = await prisma.ticket.findFirst({
			where: { id: ticketId, guildId, type: 'SUGGESTION', publicAtCreation: true, channelId: { not: null } },
			select: { githubIssue: { select: { issueNumber: true } }, status: true }
		});
		if (!ticket) return ui.invalidTicket;
		issueNumber = ticket.githubIssue?.issueNumber ?? null;
		if (!issueNumber && ['CLOSED', 'RESOLVED'].includes(ticket.status)) return ui.ideasLocked;
	}
	const link = issueNumber
		? await prisma.ticketGithubIssue.findFirst({
				where: { ...linked(guildId), issueNumber },
				orderBy: order,
				select: { issueState: true }
			})
		: null;
	if (issueNumber && !link) return ui.noIssue;
	const phase = sub === 'status' ? (i.options.getString('statut', true) as SuggestionPhase) : undefined;
	if (
		phase &&
		(!Object.hasOwn(phases, phase) || (link && link.issueState !== 'open') || (!issueNumber && phase === 'DEVELOPMENT'))
	)
		return ui.ideasLocked;
	const text = i.options.getString('texte')?.trim();
	if (text === '' || (sub === 'reply' && !text)) return ui.invalidTitle;
	const changes = {
		phase,
		reply: sub === 'clear' ? null : text,
		hidden: sub === 'hide' ? true : sub === 'publish' ? false : undefined
	};
	if (issueNumber) {
		// Do not create a second card while the worker is adopting a local ticket.
		const result = await prisma.suggestionCard.updateMany({ where: { guildId, issueNumber }, data: changes });
		if (!result.count) return ui.stale;
		if (sub === 'publish' && process.env.GITHUB_SYNC_ENABLED === 'true')
			await prisma.githubSyncJob.create({ data: { issueNumber } });
	} else if (ticketId) {
		await prisma.suggestionCard.upsert({
			where: { ticketId },
			create: { guildId, ticketId, ...changes },
			update: changes
		});
	}
	return ui.boardOk;
}
export const suggestionsCommand = {
	data,
	async execute(i: ChatInputCommandInteraction) {
		await i.deferReply({ flags: MessageFlags.Ephemeral });
		await i.editReply(await manage(i));
	}
};

async function interact(i: ButtonInteraction) {
	const ui = messages(i.locale);
	const match = /^idea:(yes|no|follow|thread|top):([1-9]\d{0,9})$/.exec(i.customId);
	const guildId = i.guildId;
	if (!match || !i.guild || !guildId || guildId !== process.env.GUILD_ID || Number(match[2]) > 2147483647 || i.user.bot)
		return ui.stale;
	const cardId = Number(match[2]),
		userId = i.user.id,
		action = match[1];
	const member = await i.guild.members.fetch(userId);
	if (!(await canProgress(member))) return ui.ideasRules;
	const where = { id: cardId, guildId, hidden: false, messageId: i.message.id, board: { channelId: i.channelId } };
	const card = await prisma.suggestionCard.findFirst({ where });
	if (!card) return ui.stale;
	const filter = card.issueNumber ? { ...linked(guildId), issueNumber: card.issueNumber } : null;
	const local = { ...openSuggestions(guildId), id: card.ticketId ?? -1 };
	if (filter) {
		if (!(await prisma.ticketGithubIssue.findFirst({ where: filter, select: { ticketId: true } }))) return ui.stale;
	} else if (!(await prisma.ticket.findFirst({ where: local, select: { id: true } }))) return ui.stale;
	if (action === 'top') return ranking(guildId, i.channelId, i.locale);
	if (action === 'thread') {
		try {
			const threadId = card.threadId ?? i.message.id;
			const existing = await i.guild.channels.fetch(threadId).catch((e: unknown) => {
				if ((e as { code?: number }).code === 10003) return null;
				throw e;
			});
			const thread =
				existing ??
				(await i.message.startThread({
					name: '💡 ' + ui.ideasBoard + (card.issueNumber ? ' #' + card.issueNumber : ' Ticket #' + card.ticketId)
				}));
			if (thread.type !== ChannelType.PublicThread || thread.parentId !== i.channelId) return ui.ideasThread;
			if (card.threadId !== thread.id)
				await prisma.suggestionCard.update({ where: { id: cardId }, data: { threadId: thread.id } });
			return '<#' + thread.id + '>';
		} catch {
			return ui.ideasThread;
		}
	}
	if (action !== 'follow' && action !== 'yes' && action !== 'no') return ui.stale;
	return prisma.$transaction(async tx => {
		// Serialize clicks on this card with status changes and hide operations.
		await tx.$queryRaw`SELECT id FROM "SuggestionCard" WHERE id = ${cardId} FOR UPDATE`;
		const current = await tx.suggestionCard.findFirst({ where });
		if (!current) return ui.stale;
		if (action !== 'follow') {
			const link = filter
				? await tx.ticketGithubIssue.findFirst({
						where: filter,
						orderBy: order,
						select: { issueState: true }
					})
				: (await tx.ticket.findFirst({ where: local, select: { id: true } }))
					? { issueState: 'open' }
					: null;
			if (current.phase !== 'VOTING' || current.state !== 'ideasVoting' || link?.issueState !== 'open')
				return ui.ideasLocked;
		}
		const key = { cardId_userId: { cardId, userId } };
		const previous = await tx.suggestionMember.findUnique({ where: key });
		const old = previous?.inFavor ?? null;
		const inFavor = action === 'follow' ? old : vote(old, action);
		const following = action === 'follow' ? !previous?.following : !!previous?.following;
		const changes = { locale: language(i.locale), inFavor, following };
		if (!following && inFavor === null) await tx.suggestionMember.delete({ where: key });
		else
			await tx.suggestionMember.upsert({
				where: key,
				create: { cardId, userId, ...changes },
				update: { ...changes, ...(!following ? { pending: null } : {}) }
			});
		if (action === 'follow') return following ? ui.bugOn : ui.bugOff;
		return inFavor === null ? ui.ideasRemove : inFavor ? '👍 ' + ui.ideasYes : '👎 ' + ui.ideasNo;
	});
}
export async function suggestionButton(i: ButtonInteraction) {
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	await i.editReply(await interact(i));
}
