import {
	type ChatInputCommandInteraction as Interaction,
	EmbedBuilder,
	type GuildMember,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import { language, messages, translations } from '../i18n/index.js';
import { levelFor, queueMember, syncLevelRole } from '../leveling/leveling.js';
import { XP_LEVELS } from '../leveling/xp-config.js';
import { setLevel } from '../leveling/xp-data.js';
import { log } from '../log.js';

const admin = PermissionFlagsBits.Administrator;
const format = (locale?: string) => (n: number) => n.toLocaleString(language(locale));
const ranks = ['rank0', 'rank1', 'rank2', 'rank3', 'rank4', 'rank5', 'rank6', 'rank7', 'rank8', 'rank9'] as const;
const players = prisma.discordMember;
const maxAdjustment = 1000000;

export function progress(xp: number, locale?: string) {
	const ui = messages(locale),
		fmt = format(locale);
	const level = levelFor(xp);
	const current = XP_LEVELS[level],
		next = XP_LEVELS[level + 1];
	const percent = next ? Math.floor((100 * (xp - current.xp)) / (next.xp - current.xp)) : 100;
	const filled = Math.floor(percent / 10);
	return {
		level,
		name: ui[ranks[level]],
		bar: '🟧'.repeat(filled) + '⬛'.repeat(10 - filled) + ' ' + percent + ' %',
		target: next ? fmt(next.xp - xp) + ui.next + ui[ranks[level + 1]] + '**' : ui.max
	};
}

const rank = {
	data: new SlashCommandBuilder()
		.setName('rank')
		.setDescription(messages().rank)
		.setDescriptionLocalizations(translations('rank'))
		.addUserOption(o =>
			o.setName('joueur').setDescription(messages().who).setDescriptionLocalizations(translations('who'))
		),
	async execute(i: Interaction) {
		const ui = messages(i.locale),
			fmt = format(i.locale);
		await i.deferReply({ flags: MessageFlags.Ephemeral });
		const user = i.options.getUser('joueur') ?? i.user;
		if (user.bot || !i.guild || !(await i.guild.members.fetch(user.id).catch(() => null)))
			return i.editReply(ui.select);
		const row = await players.findUnique({ where: { id: user.id } });
		const xp = row?.xp ?? 0;
		const position = row
			? 1 + (await players.count({ where: { OR: [{ xp: { gt: xp } }, { xp, id: { lt: user.id } }] } }))
			: null;
		const info = progress(xp, i.locale);
		const embed = new EmbedBuilder()
			.setColor(0x99501f)
			.setTitle(ui.progress)
			.setThumbnail(user.displayAvatarURL())
			.setDescription(
				'<@' +
					user.id +
					'> · **' +
					(position ? '#' + fmt(position) : ui.unranked) +
					ui.level +
					info.level +
					' · ' +
					info.name +
					'\n\n' +
					info.bar +
					'\n' +
					info.target
			)
			.addFields(
				{ name: ui.experience, value: fmt(xp) + ' XP', inline: true },
				{ name: ui.messages, value: fmt(row?.messageCount ?? 0), inline: true }
			);
		return i.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
	}
};

const leaderboard = {
	data: new SlashCommandBuilder()
		.setName('leaderboard')
		.setDescription(messages().leaderboard)
		.setDescriptionLocalizations(translations('leaderboard'))
		.addIntegerOption(o =>
			o
				.setName('page')
				.setDescription(messages().pageOption)
				.setDescriptionLocalizations(translations('pageOption'))
				.setMinValue(1)
				.setMaxValue(1000000)
		),
	async execute(i: Interaction) {
		const ui = messages(i.locale),
			fmt = format(i.locale);
		await i.deferReply();
		const page = i.options.getInteger('page') ?? 1;
		const skip = (page - 1) * 10;
		const rows = await players.findMany({
			orderBy: [{ xp: 'desc' }, { id: 'asc' }],
			skip,
			take: 10,
			select: { id: true, xp: true }
		});
		if (!rows.length) return i.editReply(ui.noRows);
		const lines = rows.map(({ id, xp }, index) => {
			const place = skip + index + 1;
			return (
				(['🥇', '🥈', '🥉'][place - 1] ?? '**' + place + '.**') +
				' <@' +
				id +
				'> · ' +
				fmt(xp) +
				ui.short +
				levelFor(xp)
			);
		});
		return i.editReply({
			embeds: [
				new EmbedBuilder()
					.setColor(0x99501f)
					.setTitle(ui.board)
					.setDescription(lines.join('\n'))
					.setFooter({ text: ui.page + page })
			],
			allowedMentions: { parse: [] }
		});
	}
};

export function adjustedXp(previous: number, operation: string, amount: number) {
	if (!Number.isInteger(amount) || amount < 0 || amount > maxAdjustment) throw new Error('Montant invalide');
	switch (operation) {
		case 'add':
			return previous + amount;
		case 'remove':
			return Math.max(0, previous - amount);
		case 'set':
			return amount;
		default:
			throw new Error('Opération invalide');
	}
}

async function applyRole(member: GuildMember, xp: number, previous: number) {
	const level = levelFor(xp);
	if (!(await syncLevelRole(member.guild, member, level))) return false;
	return previous === level || setLevel(member.id, previous, level);
}

const xpData = new SlashCommandBuilder()
	.setName('xp')
	.setDescription(messages().manageXp)
	.setDescriptionLocalizations(translations('manageXp'))
	.setDefaultMemberPermissions(admin);
for (const [key, label] of Object.entries({ add: 'add', remove: 'remove', set: 'set' } as const)) {
	xpData.addSubcommand(s =>
		s
			.setName(key)
			.setDescription(messages()[label])
			.setDescriptionLocalizations(translations(label))
			.addUserOption(o =>
				o
					.setName('joueur')
					.setDescription(messages().member)
					.setDescriptionLocalizations(translations('member'))
					.setRequired(true)
			)
			.addIntegerOption(o =>
				o
					.setName('montant')
					.setDescription(messages().amount)
					.setDescriptionLocalizations(translations('amount'))
					.setRequired(true)
					.setMinValue(key === 'set' ? 0 : 1)
					.setMaxValue(maxAdjustment)
			)
	);
}
const xpCommand = {
	data: xpData,
	async execute(i: Interaction) {
		const ui = messages(i.locale),
			fmt = format(i.locale);
		await i.deferReply({ flags: MessageFlags.Ephemeral });
		const guild = i.guild;
		if (!guild || guild.id !== process.env.GUILD_ID || !i.memberPermissions?.has(admin)) return i.editReply(ui.denied);
		const user = i.options.getUser('joueur', true);
		if (user.bot) return i.editReply(ui.bots);
		const op = i.options.getSubcommand();
		const amount = i.options.getInteger('montant', true);
		const result = await queueMember(user.id, async () => {
			const member = await guild.members.fetch({ user: user.id, force: true });
			const id = member.id;
			const before = await players.findUnique({ where: { id } });
			const xp = adjustedXp(before?.xp ?? 0, op, amount);
			if (xp > 2147483644) return ui.limit;
			const data = { xp, username: user.username, joinedAt: member.joinedAt ?? undefined };
			const saved = before
				? await players.update({ where: { id, xp: before.xp }, data })
				: await players.create({ data: { id, ...data } });
			const synced = await applyRole(member, xp, saved.level).catch(error => {
				log('xp.role_failed', {}, error);
				return false;
			});
			return (
				'<@' +
				id +
				'> · ' +
				fmt(before?.xp ?? 0) +
				' → ' +
				fmt(xp) +
				ui.xpLevel +
				levelFor(xp) +
				(synced ? '' : ui.retryRole)
			);
		});
		return i.editReply({ content: result, allowedMentions: { parse: [] } });
	}
};

let syncing = false;
const sync = {
	data: new SlashCommandBuilder()
		.setName('syncroles')
		.setDescription(messages().sync)
		.setDescriptionLocalizations(translations('sync'))
		.setDefaultMemberPermissions(admin)
		.addUserOption(o =>
			o.setName('joueur').setDescription(messages().only).setDescriptionLocalizations(translations('only'))
		),
	async execute(i: Interaction) {
		const ui = messages(i.locale);
		await i.deferReply({ flags: MessageFlags.Ephemeral });
		const guild = i.guild;
		if (!guild || guild.id !== process.env.GUILD_ID || !i.memberPermissions?.has(admin)) return i.editReply(ui.denied);
		if (syncing) return i.editReply(ui.syncing);
		const user = i.options.getUser('joueur');
		if (user?.bot) return i.editReply(ui.bots);
		syncing = true;
		try {
			const members = user
				? [await guild.members.fetch({ user: user.id, force: true })]
				: [...(await guild.members.fetch()).values()];
			let ok = 0,
				failed = 0;
			for (const member of members) {
				if (member.user.bot) continue;
				const success = await queueMember(member.id, async () => {
					const row = await players.findUnique({ where: { id: member.id } });
					return applyRole(member, row?.xp ?? 0, row?.level ?? 0);
				}).catch(error => {
					log('xp.role_failed', {}, error);
					return false;
				});
				if (success) ok++;
				else failed++;
			}
			return i.editReply(ui.synced + ok + ui.failures + failed);
		} finally {
			syncing = false;
		}
	}
};
export const progressionCommands = [rank, leaderboard, xpCommand, sync];
