import { type Client, EmbedBuilder, Events, NewsChannel } from 'discord.js';

import { shared } from '../i18n/index.js';
import { restoreRole } from '../leveling/roles.js';
import { log } from '../log.js';

export default function registerGuildMemberAddEvent(client: Client) {
	client.on(Events.GuildMemberAdd, async member => {
		if (member.guild.id !== process.env.GUILD_ID || member.user.bot) return;
		const result = await restoreRole(member).catch(error => {
			log('xp.role_failed', {}, error);
			return null;
		});
		const welcome = result?.level === 0 ? shared.welcome : shared.welcomeBack;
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
			.setDescription(welcome.replace('{user}', member.id))
			.setFooter({ text: shared.footer })
			.setTimestamp();

		await channel.send({ embeds: [embed] }).catch(error => log('discord.welcome_failed', {}, error));
	});
}
