import {
	ChannelType,
	type ChatInputCommandInteraction,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import { confirmDeployment, deploymentCommand } from '../github/notices.js';
import { ensureChannel } from '../tickets/channel.js';
import { configuration, configure } from '../tickets/config.js';
import { installPanel } from '../tickets/panel.js';
import { controls } from '../tickets/staff.js';

export const ticketCommand = {
	data: new SlashCommandBuilder()
		.setName('ticket')
		.setDescription('Gérer les tickets')
		.setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
		.addSubcommand(sub => sub.setName('setup').setDescription('Installer ou actualiser le panneau dans ce salon'))
		.addSubcommand(configuration)
		.addSubcommand(deploymentCommand)
		.addSubcommand(sub => sub.setName('controles').setDescription('Republier les contrôles du ticket dans son salon'))
		.addSubcommand(sub =>
			sub
				.setName('retry')
				.setDescription('Créer le salon manquant d’un ticket')
				.addIntegerOption(o =>
					o
						.setName('numero')
						.setDescription('Numéro du ticket')
						.setRequired(true)
						.setMinValue(1)
						.setMaxValue(2147483647)
				)
		),
	async execute(interaction: ChatInputCommandInteraction) {
		await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		if (
			!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
			interaction.guildId !== process.env.GUILD_ID
		) {
			return interaction.editReply('Commande réservée aux administrateurs de ce serveur.');
		}
		if (interaction.options.getSubcommand() === 'deploye')
			return interaction.editReply(await confirmDeployment(interaction));
		if (interaction.options.getSubcommand() === 'config') return interaction.editReply(await configure(interaction));
		if (interaction.options.getSubcommand() === 'controles') {
			const channel = interaction.channel;
			if (!interaction.guildId || channel?.type !== ChannelType.GuildText)
				return interaction.editReply('Salon invalide.');
			const ticket = await prisma.ticket.findFirst({ where: { guildId: interaction.guildId, channelId: channel.id } });
			if (!ticket) return interaction.editReply('Aucun ticket associé à ce salon.');
			const sent = await channel.send(controls(ticket));
			if (sent?.id) await prisma.ticket.update({ where: { id: ticket.id }, data: { controlsId: sent.id } });
			return interaction.editReply('Contrôles publiés.');
		}
		if (interaction.options.getSubcommand() === 'retry') {
			if (!interaction.guild) return interaction.editReply('Serveur indisponible.');
			return interaction.editReply(
				await ensureChannel(interaction.guild, interaction.options.getInteger('numero', true))
			);
		}
		const channel = interaction.channel;
		if (channel?.type !== ChannelType.GuildText) return interaction.editReply('Utilise un salon textuel du serveur.');
		const p = PermissionFlagsBits;
		if (!interaction.appPermissions.has([p.ViewChannel, p.SendMessages, p.EmbedLinks])) {
			return interaction.editReply('Le bot doit pouvoir voir ce salon, envoyer des messages et intégrer des liens.');
		}
		return interaction.editReply(await installPanel(channel));
	}
};
