import { ChannelType, type ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { TicketType } from '../generated/prisma/client.js';
import { messages, translations } from '../i18n/index.js';
import { categories } from './panel.js';

export const configuration = new SlashCommandSubcommandBuilder()
	.setName('config')
	.setDescription(messages().config)
	.setDescriptionLocalizations(translations('config'))
	.addStringOption(o =>
		o
			.setName('type')
			.setDescription(messages().type)
			.setDescriptionLocalizations(translations('type'))
			.setRequired(true)
			.addChoices(
				...Object.entries(categories).map(([value, [, key]]) => ({
					name: messages()[key],
					name_localizations: translations(key),
					value
				}))
			)
	)
	.addRoleOption(o =>
		o.setName('staff').setDescription(messages().role).setDescriptionLocalizations(translations('role'))
	)
	.addChannelOption(o =>
		o
			.setName('categorie')
			.setDescription(messages().parent)
			.setDescriptionLocalizations(translations('parent'))
			.addChannelTypes(ChannelType.GuildCategory)
	)
	.addBooleanOption(o =>
		o.setName('active').setDescription(messages().accept).setDescriptionLocalizations(translations('accept'))
	)
	.addBooleanOption(o =>
		o.setName('reset').setDescription(messages().reset).setDescriptionLocalizations(translations('reset'))
	);

export async function configure(i: ChatInputCommandInteraction) {
	const ui = messages(i.locale);
	const type = i.options.getString('type', true) as TicketType;
	const role = i.options.getRole('staff');
	const parent = i.options.getChannel('categorie');
	const enabled = i.options.getBoolean('active');
	const reset = i.options.getBoolean('reset');
	if (!Object.hasOwn(categories, type) || !i.guildId) return ui.unknown;
	if (reset && (role || parent)) return ui.resetOnly;
	if (role && (role.id === i.guildId || role.managed)) return ui.dedicated;
	if (parent && parent.type !== ChannelType.GuildCategory) return ui.selectParent;
	const where = { type };
	const config =
		reset || role || parent || enabled !== null
			? await prisma.ticketCategory.update({
					where,
					data: {
						staffRoleId: reset ? null : role?.id,
						discordCategoryId: reset ? null : parent?.id,
						enabled: enabled ?? undefined
					}
				})
			: await prisma.ticketCategory.findUniqueOrThrow({ where });
	return [
		ui[categories[type][1]] + ' · ' + (config.enabled ? ui.active : ui.inactive),
		ui.team + (config.staffRoleId ? '<@&' + config.staffRoleId + '>' : ui.adminsOnly),
		ui.discordCategory + (config.discordCategoryId ? '<#' + config.discordCategoryId + '>' : ui.none),
		ui.rights,
		ui.refresh
	].join('\n');
}
