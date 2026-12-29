import { type Client, EmbedBuilder, Events, type GuildMember, NewsChannel } from 'discord.js';

import { shared } from '../i18n/index.js';
import { restoreRole } from '../leveling/roles.js';
import { log } from '../log.js';
import { canProgress, currentRules, needsCheck, registerMember } from '../rules/access.js';

async function greeting(member: GuildMember) {
	if (needsCheck(member)) await registerMember(member);
	if (!(await canProgress(member))) {
		const rules = await currentRules(member.guild.id);
		if (!rules) throw new Error('Missing published rules');
		return (
			shared.welcomeBack +
			'\n📜 <#' +
			rules.channelId +
			'> • Accepte le règlement • Accept the rules • Acepta las normas • Akzeptiere die Regeln'
		);
	}
	const result = await restoreRole(member);
	return result.level === 0 ? shared.welcome : shared.welcomeBack;
}

export default function registerGuildMemberAddEvent(client: Client) {
	client.on(Events.GuildMemberAdd, async member => {
		if (member.guild.id !== process.env.GUILD_ID || member.user.bot) return;
		const welcome = await greeting(member).catch(error => {
			log('xp.role_failed', {}, error);
			return shared.welcomeBack;
		});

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
