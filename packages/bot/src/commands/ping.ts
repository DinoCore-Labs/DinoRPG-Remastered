import { type ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';

import { messages, translations } from '../i18n/index.js';

export const pingCommand = {
	data: new SlashCommandBuilder()
		.setName('ping')
		.setDescription(messages().ping)
		.setDescriptionLocalizations(translations('ping')),

	async execute(interaction: ChatInputCommandInteraction) {
		const ui = messages(interaction.locale);
		await interaction.reply(ui.pong);
	}
};
