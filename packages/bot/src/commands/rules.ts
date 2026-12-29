import {
	type ButtonInteraction,
	ChannelType,
	type ChatInputCommandInteraction,
	DiscordAPIError,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import { messages } from '../i18n/index.js';
import { queueMember } from '../leveling/leveling.js';
import { restoreRole } from '../leveling/roles.js';
import { log } from '../log.js';
import { currentRules, deadline, onPublication, registerMember } from '../rules/access.js';
import { copy, languages, type Locale, panel, reading, snapshot } from '../rules/content.js';

const data = new SlashCommandBuilder()
	.setName('rules')
	.setDescription('Gérer le règlement du serveur')
	.setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
	.addSubcommand(s => s.setName('setup').setDescription('Prévisualiser le panneau dans ce salon avant publication'))
	.addSubcommand(s =>
		s
			.setName('publish')
			.setDescription('Publier le règlement dans ce salon et activer le délai de 7 jours pour les membres actuels')
	)
	.addSubcommand(s => s.setName('refresh').setDescription('Restaurer le panneau actuel dans son salon'))
	.addSubcommand(s => s.setName('status').setDescription('Afficher la version et le nombre de signataires'))
	.addSubcommand(s =>
		s
			.setName('check')
			.setDescription('Vérifier la dernière acceptation')
			.addUserOption(o => o.setName('joueur').setDescription('Membre à vérifier').setRequired(true))
	);

async function manage(i: ChatInputCommandInteraction) {
	const guild = i.guild;
	if (!guild) return;
	const guildId = guild.id;
	const op = i.options.getSubcommand();
	const current = await currentRules(guildId);
	if (op === 'check') {
		const memberId = i.options.getUser('joueur', true).id;
		const last = await prisma.serverRulesAcceptance.findFirst({
			where: { guildId, memberId },
			orderBy: { acceptedAt: 'desc' }
		});
		return i.editReply(
			last
				? 'Dernière acceptation enregistrée • v' +
						last.version +
						' • ' +
						last.language +
						' • ' +
						last.acceptedAt.toISOString()
				: 'Aucune acceptation enregistrée.'
		);
	}
	if (op === 'status') {
		if (!current) return i.editReply('Contrôle inactif.');
		const rows = await prisma.serverRulesAcceptance.groupBy({
			by: ['memberId'],
			where: { guildId, version: current.version }
		});
		const failed = await prisma.rulesReminder.count({ where: { guildId, delivered: false } });
		return i.editReply(
			'Fin du délai <t:' +
				Math.floor(deadline() / 1000) +
				':F> • ' +
				failed +
				' MP non confirmés.\n' +
				'v' +
				current.version +
				' • <#' +
				current.channelId +
				'> • ' +
				rows.length +
				' signataire(s) distinct(s).'
		);
	}
	const channel = i.channel;
	if (!channel || (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement))
		return i.editReply('Utilise un salon textuel du serveur.');
	const channelId = channel.id;
	if (current && current.channelId !== channelId) return i.editReply('Utilise <#' + current.channelId + '>.');
	const changed = current?.content !== snapshot;
	const version = (current?.version ?? 0) + (changed ? 1 : 0);
	if (op === 'setup')
		return i.editReply({
			content:
				'Aperçu privé. La première publication (/rules publish) lance les 7 jours de transition et les rappels par MP.',
			...panel(version, guild.iconURL(), false)
		});
	if (op === 'refresh' && (!current || changed))
		return i.editReply('Utilise /rules publish pour publier cette version.');
	const payload = panel(version, guild.iconURL());
	let existing;
	if (current) {
		existing = await channel.messages.fetch(current.messageId).catch(error => {
			if (error instanceof DiscordAPIError && error.code === 10008) return null;
			throw error;
		});
	}
	const message = existing ? await existing.edit(payload) : await channel.send(payload);
	try {
		if (changed) {
			const published = await prisma.serverRules.create({
				data: { guildId, channelId, version, messageId: message.id, content: snapshot }
			});
			onPublication(published);
		} else if (current.messageId !== message.id) {
			await prisma.serverRules.update({
				where: { guildId_version: { guildId, version } },
				data: { messageId: message.id }
			});
		}
	} catch (error) {
		if (!existing) await message.delete().catch(err => log('discord.error', {}, err));
		else if (current)
			await existing.edit(panel(current.version, guild.iconURL())).catch(err => log('discord.error', {}, err));
		throw error;
	}
	return i.editReply('Règlement v' + version + ' actif • ' + message.url);
}

export const rulesCommand = {
	data,
	async execute(i: ChatInputCommandInteraction) {
		await i.deferReply({ flags: MessageFlags.Ephemeral });
		if (!i.memberPermissions?.has(PermissionFlagsBits.Administrator)) return i.editReply(messages(i.locale).denied);
		return queueMember('rules:' + i.guildId, () => manage(i));
	}
};

export async function rulesButton(i: ButtonInteraction) {
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const guild = i.guild;
	const [, action, rawVersion, locale] = i.customId.split(':');
	const l = locale as Locale;
	if (!guild || !languages.includes(l)) return i.editReply(messages(i.locale).error);
	const ui = copy[l];
	const guildId = guild.id;
	const version = Number(rawVersion);
	const current = await currentRules(guildId);
	if (!current || current.version !== version || current.channelId !== i.channelId) return i.editReply(ui.expired);
	if (action === 'read' && current.messageId === i.message.id) return i.editReply(reading(version, l, current.content));
	if (action !== 'accept' || !i.message.flags.has(MessageFlags.Ephemeral)) return i.editReply(ui.expired);
	const memberId = i.user.id;
	const member = await guild.members.fetch({ user: memberId, force: true });
	const joinedAt = member.joinedAt;
	if (!joinedAt || i.message.createdTimestamp < joinedAt.getTime()) return i.editReply(ui.expired);
	const saved = await queueMember('rules:' + guildId, async () => {
		if ((await currentRules(guildId))?.version !== version) return false;
		await registerMember(member);
		const key = { guildId, version, memberId, joinedAt };
		await prisma.serverRulesAcceptance.upsert({
			where: { guildId_version_memberId_joinedAt: key },
			create: { ...key, language: l },
			update: {}
		});
		return true;
	});
	if (!saved) return i.editReply(ui.expired);
	const result = await restoreRole(member).catch(error => {
		log('xp.role_failed', {}, error);
		return null;
	});
	return i.editReply(result?.synced ? '✅ ' + ui.done : ui.retry);
}
