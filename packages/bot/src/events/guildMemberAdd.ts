import { type Client, EmbedBuilder, Events, NewsChannel } from 'discord.js';

import { shared } from '../i18n/index.js';
import { log } from '../log.js';

export default function registerGuildMemberAddEvent(client: Client) {
	client.on(Events.GuildMemberAdd, async member => {
		//
		// 1) Ajouter le rôle niveau 0
		//
		const roleId = process.env.ROLE_LVL0!;
		const role = member.guild.roles.cache.get(roleId);

		if (role) {
			try {
				await member.roles.add(role);
			} catch (err) {
				log('xp.role_failed', { xpLevel: 0 }, err);
			}
		} else {
			log('xp.role_missing', { xpLevel: 0 });
		}

		//
		// 2) Salon de bienvenue
		//
		const welcomeChannelId = process.env.WELCOME_CHANNEL_ID!;

		const channel = member.guild.channels.cache.get(welcomeChannelId);

		if (!channel || !(channel instanceof NewsChannel)) {
			log('discord.welcome_missing');
			return;
		}

		//
		// 3) Embed stylé DinoRPG
		//
		const embed = new EmbedBuilder()
			.setColor('#ff9933')
			.setTitle(shared.welcomeTitle)
			.setThumbnail(member.user.displayAvatarURL({ size: 1024 }))
			.setDescription(shared.welcome.replace('{user}', member.id))
			.setFooter({ text: shared.footer })
			.setTimestamp();

		await channel.send({ embeds: [embed] }).catch(error => log('discord.welcome_failed', {}, error));
	});
}
