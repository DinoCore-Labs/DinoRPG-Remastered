import {
	type ButtonInteraction,
	ChannelType,
	type ChatInputCommandInteraction,
	MessageFlags,
	PermissionFlagsBits as P,
	SlashCommandBuilder
} from 'discord.js';

import { eligible, rebuild, refresh } from '../bugs/board.js';
import { prisma } from '../database/prisma.js';
import { language, messages, translations } from '../i18n/index.js';

const data = new SlashCommandBuilder()
	.setName('bugs')
	.setDescription(messages().bugsBoard)
	.setDescriptionLocalizations(translations('bugsBoard'))
	.setDefaultMemberPermissions(P.Administrator);
for (const [name, key] of Object.entries({
	setup: 'boardSetup',
	sync: 'boardSync',
	rebuild: 'boardRebuild',
	stats: 'boardStats',
	config: 'boardConfig',
	publish: 'boardPublish',
	hide: 'boardHide'
} as const)) {
	data.addSubcommand(s => {
		s.setName(name).setDescription(messages()[key]).setDescriptionLocalizations(translations(key));
		if (name === 'config')
			s.addIntegerOption(o =>
				o
					.setName('jours')
					.setDescription(messages().boardConfig)
					.setDescriptionLocalizations(translations('boardConfig'))
					.setRequired(true)
					.setMinValue(1)
					.setMaxValue(365)
			);
		if (name === 'publish' || name === 'hide')
			s.addIntegerOption(o =>
				o
					.setName('issue')
					.setDescription(messages().issue)
					.setDescriptionLocalizations(translations('issue'))
					.setRequired(true)
					.setMinValue(1)
					.setMaxValue(2147483647)
			);
		return s;
	});
}
export const bugsCommand = {
	data,
	async execute(i: ChatInputCommandInteraction) {
		await i.deferReply({ flags: MessageFlags.Ephemeral });
		const ui = messages(i.locale),
			guildId = i.guildId,
			sub = i.options.getSubcommand();
		if (!guildId || guildId !== process.env.GUILD_ID || !i.memberPermissions?.has(P.Administrator))
			return i.editReply(ui.admins);
		if (process.env.GITHUB_SYNC_ENABLED !== 'true') return i.editReply(ui.disabled);
		const board = await prisma.bugBoard.findUnique({ where: { guildId } });
		if (sub === 'setup') {
			const channel = i.channel;
			if (
				channel?.type !== ChannelType.GuildText ||
				!i.appPermissions.has([P.ViewChannel, P.ReadMessageHistory, P.SendMessages, P.EmbedLinks]) ||
				(await prisma.ticket.findFirst({ where: { channelId: channel.id } }))
			)
				return i.editReply(ui.boardPermissions);
			if (board && board.channelId !== channel.id)
				return i.editReply(ui.boardPermissions + ' <#' + board.channelId + '>');
			await prisma.bugBoard.upsert({
				where: { guildId },
				create: { guildId, channelId: channel.id },
				update: {}
			});
			rebuild();
			return i.editReply(ui.boardOk + ' <#' + channel.id + '> · ' + (await refresh(guildId)));
		}
		if (!board) return i.editReply(ui.boardMissing);
		if (sub === 'stats') {
			const card = { guildId, hidden: false, messageId: { not: null } };
			const counts = await Promise.all([
				prisma.bugCard.count({ where: card }),
				prisma.bugMember.count({ where: { card, following: true } }),
				prisma.bugMember.count({ where: { card, affected: true } })
			]);
			return i.editReply(ui.boardStats + '\n' + counts.join(' · '));
		}
		if (sub === 'sync') return i.editReply(ui.boardOk + ' · ' + (await refresh(guildId)));
		if (sub === 'rebuild') rebuild();
		else if (sub === 'config')
			await prisma.bugBoard.update({
				where: { guildId },
				data: { archiveDays: i.options.getInteger('jours', true) }
			});
		else {
			const issueNumber = i.options.getInteger('issue', true);
			if (
				!(await prisma.ticketGithubIssue.findFirst({
					where: { ...eligible(guildId), issueNumber },
					select: { ticketId: true }
				}))
			)
				return i.editReply(ui.noIssue);
			const hidden = sub === 'hide';
			await prisma.bugCard.upsert({
				where: { guildId_issueNumber: { guildId, issueNumber } },
				create: { guildId, issueNumber, hidden },
				update: { hidden }
			});
			if (!hidden) await prisma.githubSyncJob.create({ data: { issueNumber } });
		}
		return i.editReply(ui.boardOk);
	}
};

export async function bugButton(i: ButtonInteraction) {
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const ui = messages(i.locale);
	const match = /^bugs:(follow|affected):([1-9]\d{0,9})$/.exec(i.customId);
	const guildId = i.guildId;
	if (
		!match ||
		!guildId ||
		guildId !== process.env.GUILD_ID ||
		Number(match[2]) > 2147483647 ||
		process.env.GITHUB_SYNC_ENABLED !== 'true'
	)
		return i.editReply(ui.stale);
	const cardId = Number(match[2]),
		userId = i.user.id;
	const follow = match[1] === 'follow';
	const result = await prisma.$transaction(async tx => {
		const card = await tx.bugCard.findFirst({
			where: { id: cardId, guildId, hidden: false, messageId: i.message.id, board: { channelId: i.channelId } }
		});
		if (!card) return ui.stale;
		const locale = language(i.locale);
		const where = { cardId_userId: { cardId, userId } };
		const member = await tx.bugMember.upsert({ where, create: { cardId, userId, locale }, update: { locale } });
		const following = follow ? !member.following : member.following;
		const affected = follow ? member.affected : !member.affected;
		if (!following && !affected) await tx.bugMember.delete({ where });
		else
			await tx.bugMember.update({
				where,
				data: { following, affected, ...(!following ? { pending: null } : {}) }
			});
		return follow ? (following ? ui.bugOn : ui.bugOff) : affected ? ui.bugAdded : ui.bugRemoved;
	});
	return i.editReply(result);
}
