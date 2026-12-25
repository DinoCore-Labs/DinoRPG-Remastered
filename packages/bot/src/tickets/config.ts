import { ChannelType, type ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { TicketType } from '../generated/prisma/client.js';
import { categories } from './panel.js';

export const configuration = new SlashCommandSubcommandBuilder()
	.setName('config')
	.setDescription('Consulter ou modifier une catégorie de tickets')
	.addStringOption(o =>
		o
			.setName('type')
			.setDescription('Type de demande')
			.setRequired(true)
			.addChoices(...Object.entries(categories).map(([value, [, name]]) => ({ name, value })))
	)
	.addRoleOption(o => o.setName('staff').setDescription('Rôle autorisé à gérer les tickets'))
	.addChannelOption(o =>
		o
			.setName('categorie')
			.setDescription('Catégorie Discord des nouveaux salons')
			.addChannelTypes(ChannelType.GuildCategory)
	)
	.addBooleanOption(o => o.setName('active').setDescription('Accepter de nouvelles demandes'))
	.addBooleanOption(o => o.setName('reset').setDescription('Retirer le rôle et la catégorie parente'));

export async function configure(i: ChatInputCommandInteraction) {
	const type = i.options.getString('type', true) as TicketType;
	const role = i.options.getRole('staff');
	const parent = i.options.getChannel('categorie');
	const enabled = i.options.getBoolean('active');
	const reset = i.options.getBoolean('reset');
	if (!Object.hasOwn(categories, type) || !i.guildId) return 'Catégorie inconnue.';
	if (reset && (role || parent)) return 'Utilise reset sans rôle ni catégorie.';
	if (role && (role.id === i.guildId || role.managed))
		return 'Choisis un rôle dédié, hors rôles automatiques et @everyone.';
	if (parent && parent.type !== ChannelType.GuildCategory) return 'Choisis une catégorie Discord.';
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
		categories[type][1] + ' · ' + (config.enabled ? 'Active' : 'Désactivée'),
		'Équipe : ' + (config.staffRoleId ? '<@&' + config.staffRoleId + '>' : 'administrateurs uniquement'),
		'Catégorie Discord : ' + (config.discordCategoryId ? '<#' + config.discordCategoryId + '>' : 'aucune'),
		'Les droits des boutons changent immédiatement. Les permissions des salons existants restent inchangées.',
		'Après activation ou désactivation, actualise le panneau avec /ticket setup.'
	].join('\n');
}
