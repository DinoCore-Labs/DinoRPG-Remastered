import {
	ActionRowBuilder,
	ButtonBuilder,
	type ButtonInteraction,
	ButtonStyle,
	type ChatInputCommandInteraction,
	EmbedBuilder,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import { messages, translations } from '../i18n/index.js';
import { readFeedback } from '../tickets/feedback.js';
import { categories } from '../tickets/panel.js';
import { statistics, visibleTypes } from '../tickets/stats.js';

const periods = [7, 30, 90];
const pageSize = 10;
export const statsPrefix = 'ticketstats:';
type Stats = Awaited<ReturnType<typeof statistics>>;

export function dashboard(data: Stats, locale: string, requested: number) {
	const ui = messages(locale);
	const { days, now, active, unassigned, opened, staff, types } = data;
	const score = (s?: Stats['feedback']['overall']) =>
		s?.count
			? (s.total / s.count).toLocaleString(locale, { maximumFractionDigits: 2 }) + '/5 (' + s.count + ')'
			: '— (0)';
	const pages = Math.max(1, Math.ceil(staff.length / pageSize));
	const page = Math.min(requested, pages);
	const embed = new EmbedBuilder()
		.setColor(0x99501f)
		.setTitle(ui.statsTitle + ' · ' + days + ' ' + ui.statsDays)
		.setTimestamp(now)
		.setFooter({ text: ui.statsScope + ' · ' + types.map(t => categories[t][0]).join(' ') });
	const status = {
		OPEN: ui.open,
		CLAIMED: ui.claimed,
		IN_PROGRESS: ui.workingOn,
		WAITING_USER: ui.waiting,
		RESOLVED: ui.resolved,
		CLOSED: ui.closedStatus
	};
	const priorities = { URGENT: ui.urgent, HIGH: ui.high, NORMAL: ui.normal, LOW: ui.low };
	const button = (label: string, period: number, index: number, key: string, disabled = false) =>
		new ButtonBuilder()
			.setLabel(label)
			.setStyle(disabled ? ButtonStyle.Primary : ButtonStyle.Secondary)
			.setDisabled(disabled)
			.setCustomId(statsPrefix + [period, index, key].join(':'));
	const periodsRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
		...periods.map(p => button(p + ' ' + ui.statsDays, p, page ? 1 : 0, 'period', days === p))
	);
	const navigation = new ActionRowBuilder<ButtonBuilder>().addComponents(
		button(page ? ui.statsSummary : ui.statsTeam, days, page ? 0 : 1, 'view')
	);
	if (page) {
		embed.setDescription(
			'**' + ui.statsTeam + ' · ' + page + '/' + pages + '**\n' + ui.statsActions + ' · ' + ui.feedbackStats
		);
		const rows = staff.slice((page - 1) * pageSize, page * pageSize);
		embed.addFields({
			name: ui.statsTeam,
			value:
				rows
					.map(
						([id, n]) =>
							'<@' +
							id +
							'>  ·  ' +
							[n.claimed, n.resolved, n.closed, score(data.feedback.byModerator.get(id))].join('  ·  ')
					)
					.join('\n') || ui.empty
		});
		if (pages > 1)
			navigation.addComponents(
				button('◀', days, page - 1, 'prev', page === 1),
				button('▶', days, page + 1, 'next', page === pages)
			);
	} else {
		const duration = ({ minutes, count }: Stats['reply']) =>
			minutes === null
				? '— (0)'
				: (minutes >= 60 ? Math.floor(minutes / 60) + ' h ' : '') + (minutes % 60) + ' min (' + count + ')';
		const breakdown = (key: 'status' | 'priority', labels: Record<string, string>) =>
			Object.entries(labels)
				.map(([k, label]) => label + ' · ' + opened.filter(t => t[key] === k).length)
				.join('\n');
		embed.setDescription(
			'**' +
				ui.statsNow +
				' · ' +
				active.reduce((sum, row) => sum + row._count, 0) +
				'**\n' +
				[ui.unassigned + ' · ' + unassigned, ...active.map(row => status[row.status] + ' · ' + row._count)].join(
					'  /  '
				) +
				'\n\n**' +
				ui.statsCreated +
				' · ' +
				opened.length +
				'**'
		);
		embed.addFields(
			{ name: ui.statsStatus, value: breakdown('status', status), inline: true },
			{ name: ui.priorityChange, value: breakdown('priority', priorities), inline: true },
			{
				name: ui.statsCategory,
				value: types
					.map(type => {
						const [icon, label] = categories[type];
						return icon + ' ' + ui[label] + ' · ' + opened.filter(t => t.type === type).length;
					})
					.join('\n')
			},
			{
				name: ui.statsTimes,
				value:
					ui.statsReply + ' · ' + duration(data.reply) + '\n' + ui.statsResolved + ' · ' + duration(data.resolution)
			},
			{
				name: '⭐ ' + ui.feedbackStats + ' · ' + score(data.feedback.overall),
				value: types
					.map(
						type => categories[type][0] + ' ' + ui[categories[type][1]] + ' · ' + score(data.feedback.byType.get(type))
					)
					.join('\n')
			}
		);
	}
	navigation.addComponents(button(ui.statsRefresh, days, page, 'refresh'));
	return { content: null, embeds: [embed], components: [periodsRow, navigation], allowedMentions: { parse: [] } };
}

async function show(i: ChatInputCommandInteraction | ButtonInteraction, days: number, page: number) {
	const denied = { content: messages(i.locale).restricted, embeds: [], components: [] };
	if (!i.guildId || i.guildId !== process.env.GUILD_ID) return i.editReply(denied);
	const roles = i.member?.roles;
	const types = await visibleTypes(
		i.guildId,
		!!i.memberPermissions?.has(PermissionFlagsBits.Administrator),
		!roles ? [] : Array.isArray(roles) ? roles : [...roles.cache.keys()]
	);
	if (!types.length) return i.editReply(denied);
	if (i.isChatInputCommand() && i.options.getSubcommand() === 'search') {
		const ui = messages(i.locale);
		const id = i.options.getInteger('numero');
		const authorId = i.options.getUser('joueur')?.id;
		const page = i.options.getInteger('page') ?? 1;
		if (!id && !authorId) return i.editReply(ui.searchTickets);
		const rows = await prisma.ticket.findMany({
			where: { guildId: i.guildId, type: { in: types }, ...(id ? { id } : {}), ...(authorId ? { authorId } : {}) },
			orderBy: { id: 'desc' },
			skip: (page - 1) * 10,
			take: 11,
			select: { id: true, type: true, channelId: true, status: true, createdAt: true }
		});
		if (!rows.length) return i.editReply(ui.searchEmpty);
		const labels = {
			OPEN: ui.open,
			CLAIMED: ui.claimed,
			IN_PROGRESS: ui.workingOn,
			WAITING_USER: ui.waiting,
			RESOLVED: ui.resolved,
			CLOSED: ui.closedStatus
		};
		const lines = rows
			.slice(0, 10)
			.map(
				row =>
					categories[row.type][0] +
					' **#' +
					row.id +
					'** · ' +
					labels[row.status] +
					' · <t:' +
					Math.floor(+row.createdAt / 1000) +
					':d> · ' +
					(row.channelId ? '<#' + row.channelId + '>' : '—')
			);
		return i.editReply({
			content: lines.join('\n') + '\n' + ui.searchPage + ' · ' + page + (rows.length > 10 ? ' → ' + (page + 1) : ''),
			allowedMentions: { parse: [] }
		});
	}
	return i.editReply(dashboard(await statistics(i.guildId, types, days), i.locale, page));
}

export async function statsButton(i: ButtonInteraction) {
	const match = /^ticketstats:(7|30|90):(\d{1,8}):(period|view|prev|next|refresh)$/.exec(i.customId);
	if (!match) return i.reply({ content: messages(i.locale).invalid, flags: MessageFlags.Ephemeral });
	await i.deferUpdate();
	return show(i, Number(match[1]), Number(match[2]));
}

export const ticketsCommand = {
	data: new SlashCommandBuilder()
		.setName('tickets')
		.setDescription(messages().statsCommand)
		.setDescriptionLocalizations(translations('statsCommand'))
		.addSubcommand(sub =>
			sub
				.setName('stats')
				.setDescription(messages().statsCommand)
				.setDescriptionLocalizations(translations('statsCommand'))
		)
		.addSubcommand(sub =>
			sub
				.setName('search')
				.setDescription(messages().searchTickets)
				.setDescriptionLocalizations(translations('searchTickets'))
				.addIntegerOption(o =>
					o
						.setName('numero')
						.setDescription(messages().number)
						.setDescriptionLocalizations(translations('number'))
						.setMinValue(1)
						.setMaxValue(2147483647)
				)
				.addUserOption(o =>
					o
						.setName('joueur')
						.setDescription(messages().searchPlayer)
						.setDescriptionLocalizations(translations('searchPlayer'))
				)
				.addIntegerOption(o =>
					o
						.setName('page')
						.setDescription(messages().searchPage)
						.setDescriptionLocalizations(translations('searchPage'))
						.setMinValue(1)
						.setMaxValue(214748364)
				)
		)
		.addSubcommand(sub =>
			sub
				.setName('avis')
				.setDescription(messages().feedbackRead)
				.setDescriptionLocalizations(translations('feedbackRead'))
				.addIntegerOption(o =>
					o
						.setName('numero')
						.setDescription(messages().number)
						.setDescriptionLocalizations(translations('number'))
						.setMinValue(1)
						.setMaxValue(2147483647)
						.setRequired(true)
				)
		),
	async execute(i: ChatInputCommandInteraction) {
		await i.deferReply({ flags: MessageFlags.Ephemeral });
		if (i.options.getSubcommand() === 'avis') return readFeedback(i);
		return show(i, 30, 0);
	}
};
