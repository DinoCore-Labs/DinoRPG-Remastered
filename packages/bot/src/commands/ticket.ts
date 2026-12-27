import {
	ChannelType,
	type ChatInputCommandInteraction,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import { confirmDeployment, deploymentCommand } from '../github/notices.js';
import { messages, translations } from '../i18n/index.js';
import { ensureChannel } from '../tickets/channel.js';
import { configuration, configure } from '../tickets/config.js';
import { installPanel } from '../tickets/panel.js';
import { controls } from '../tickets/staff.js';

export const ticketCommand = {
	data: new SlashCommandBuilder()
		.setName('ticket')
		.setDescription(messages().tickets)
		.setDescriptionLocalizations(translations('tickets'))
		.setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
		.addSubcommand(sub =>
			sub.setName('setup').setDescription(messages().setup).setDescriptionLocalizations(translations('setup'))
		)
		.addSubcommand(configuration)
		.addSubcommand(deploymentCommand)
		.addSubcommand(sub =>
			sub.setName('controles').setDescription(messages().controls).setDescriptionLocalizations(translations('controls'))
		)
		.addSubcommand(sub =>
			sub
				.setName('retry')
				.setDescription(messages().retry)
				.setDescriptionLocalizations(translations('retry'))
				.addIntegerOption(o =>
					o
						.setName('numero')
						.setDescription(messages().number)
						.setDescriptionLocalizations(translations('number'))
						.setRequired(true)
						.setMinValue(1)
						.setMaxValue(2147483647)
				)
		),
	async execute(interaction: ChatInputCommandInteraction) {
		const ui = messages(interaction.locale);
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		if (
			!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
			interaction.guildId !== process.env.GUILD_ID
		) {
			return interaction.editReply(ui.admins);
		}
		if (interaction.options.getSubcommand() === 'deploye')
			return interaction.editReply(await confirmDeployment(interaction));
		if (interaction.options.getSubcommand() === 'config') return interaction.editReply(await configure(interaction));
		if (interaction.options.getSubcommand() === 'controles') {
			const channel = interaction.channel;
			if (!interaction.guildId || channel?.type !== ChannelType.GuildText)
				return interaction.editReply(ui.invalidChannel);
			const ticket = await prisma.ticket.findFirst({ where: { guildId: interaction.guildId, channelId: channel.id } });
			if (!ticket) return interaction.editReply(ui.noTicket);
			const sent = await channel.send(controls(ticket));
			if (sent?.id) await prisma.ticket.update({ where: { id: ticket.id }, data: { controlsId: sent.id } });
			return interaction.editReply(ui.posted);
		}
		if (interaction.options.getSubcommand() === 'retry') {
			if (!interaction.guild) return interaction.editReply(ui.guildOffline);
			return interaction.editReply(
				await ensureChannel(interaction.guild, interaction.options.getInteger('numero', true), interaction.locale, true)
			);
		}
		const channel = interaction.channel;
		if (channel?.type !== ChannelType.GuildText) return interaction.editReply(ui.useText);
		const p = PermissionFlagsBits;
		if (!interaction.appPermissions.has([p.ViewChannel, p.SendMessages, p.EmbedLinks])) {
			return interaction.editReply(ui.permissions);
		}
		return interaction.editReply(await installPanel(channel, interaction.locale));
	}
};
