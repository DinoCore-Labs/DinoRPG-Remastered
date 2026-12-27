import { PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';

import { messages, translations } from '../i18n/index.js';
import { syncRolesCommand } from './progression.js';

// Legacy command, with the same authorization and concurrency guard as /syncroles.
export const fixRolesCommand = {
	data: new SlashCommandBuilder()
		.setName('fixroles')
		.setDescription(messages().fix)
		.setDescriptionLocalizations(translations('fix'))
		.setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
	execute: syncRolesCommand.execute
};
