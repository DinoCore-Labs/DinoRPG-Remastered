import type { Guild, GuildMember } from 'discord.js';

import { prisma } from '../database/prisma.js';
import { queueMember } from '../leveling/leveling.js';
import { XP_LEVELS } from '../leveling/xp-config.js';
import { log } from '../log.js';
import { currentRules, deadline, hasAccepted } from './access.js';

function reminder(url: string) {
	const date = '<t:' + Math.floor(deadline() / 1000) + ':F>';
	return [
		'📜 **DinoRPG Remastered** • ' + date,
		'🇫🇷 Accepte le règlement avant cette date pour garder ton rang. Ton XP est conservée.',
		'🇬🇧 Accept the rules by this date to keep your rank. Your XP is safe.',
		'🇪🇸 Acepta las normas antes de esta fecha para conservar tu rango. No perderás tu XP.',
		'🇩🇪 Akzeptiere die Regeln bis dahin, um deinen Rang zu behalten. Deine XP bleiben erhalten.',
		url
	].join('\n');
}

export async function transitionMember(member: GuildMember, publishedAt: Date, url: string, expired: boolean) {
	if (member.user.bot || !member.joinedAt || member.joinedAt >= publishedAt) return;
	const guildId = member.guild.id;
	const memberId = member.id;
	await queueMember(memberId, async () => {
		if (await hasAccepted(member)) return;
		if (expired) {
			// Remove only configured XP roles. Never overwrite the member's complete role list.
			for (const { role } of XP_LEVELS) {
				if (role && member.roles.cache.has(role)) await member.roles.remove(role);
			}
			return;
		}
		const key = { guildId, memberId };
		const claim = await prisma.rulesReminder.createMany({ data: [key], skipDuplicates: true });
		if (!claim.count) return;
		try {
			await member.send(reminder(url));
		} catch (error) {
			log('rules.reminder_failed', {}, error);
			return;
		}
		await prisma.rulesReminder.update({ where: { guildId_memberId: key }, data: { delivered: true } });
	});
}

export function startTransition(guild: Guild) {
	let stopped = false;
	let running: Promise<void> | undefined;
	let next = 0;
	async function sweep() {
		if (!deadline() || Date.now() < next) return;
		const guildId = guild.id;
		const where = { guildId_version: { guildId, version: 1 } };
		const first = await prisma.serverRules.findUnique({ where });
		if (!first || first.transitionFinishedAt) {
			next = Infinity;
			return;
		}
		const active = await currentRules(guildId);
		if (!active) return;
		const channel = await guild.channels.fetch(active.channelId);
		if (!channel?.isTextBased()) throw new Error('Missing rules channel');
		const message = await channel.messages.fetch({ message: active.messageId, force: true });
		if (!message.components.length) throw new Error('Missing rules panel');
		const expired = Date.now() >= deadline();
		let failed = false;
		let after: string | undefined;
		while (!stopped) {
			const members = await guild.members.list({ limit: 1000, after });
			for (const member of members.values()) {
				if (stopped) return;
				try {
					await transitionMember(member, first.publishedAt, message.url, expired);
				} catch (error) {
					failed = true;
					log('rules.transition_failed', {}, error);
				}
			}
			if (members.size < 1000) break;
			after = members.lastKey();
		}
		if (stopped || failed) return;
		if (expired) await prisma.serverRules.update({ where, data: { transitionFinishedAt: new Date() } });
		next = expired ? Infinity : deadline();
	}
	function tick() {
		if (!running && !stopped)
			running = sweep()
				.catch(error => log('rules.transition_failed', {}, error))
				.finally(() => {
					running = undefined;
				});
	}
	const timer = setInterval(tick, 60000);
	tick();
	return async () => {
		stopped = true;
		clearInterval(timer);
		await running;
	};
}
