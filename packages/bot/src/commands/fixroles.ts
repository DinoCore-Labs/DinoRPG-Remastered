import { type ChatInputCommandInteraction, PermissionFlagsBits, Role, SlashCommandBuilder } from 'discord.js';

import { messages, translations } from '../i18n/index.js';
import { log } from '../log.js';
import { fetchAllMembers } from '../utils/fetchAllMembers.js';

export const fixRolesCommand = {
	data: new SlashCommandBuilder()
		.setName('fixroles')
		.setDescription(messages().fix)
		.setDescriptionLocalizations(translations('fix'))
		.setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

	async execute(interaction: ChatInputCommandInteraction) {
		const ui = messages(interaction.locale);
		const guild = interaction.guild;
		if (!guild) return interaction.reply(ui.noGuild);

		const ROLE_ID = process.env.ROLE_LVL0!;
		const role = guild.roles.cache.get(ROLE_ID);

		if (!role) {
			return interaction.reply(ui.noRole);
		}

		await interaction.reply(ui.working);

		const members = await fetchAllMembers(guild.id, process.env.DISCORD_TOKEN!);

		let count = 0;

		for (const memberData of members) {
			const member = await guild.members.fetch(memberData.user.id).catch(error => {
				log('xp.member_failed', {}, error);
				return null;
			});
			if (!member || member.user.bot) continue;

			const alreadyHas = member.roles.cache.has(ROLE_ID);
			if (!alreadyHas) {
				try {
					await member.roles.add(role);
					count++;
				} catch (err) {
					log('xp.role_failed', { xpLevel: 0 }, err);
				}
			}
		}

		await interaction.editReply(ui.done.replace('{count}', String(count)));
	}
};
