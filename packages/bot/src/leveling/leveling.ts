import type { Guild, GuildMember, Message } from 'discord.js';
import { TextChannel } from 'discord.js';

import { log } from '../log.js';
import { canProgress } from '../rules/access.js';
import { LEVEL_UP_MESSAGES } from './levelup-messages.js';
import { XP_LEVELS } from './xp-config.js';
import { addXp, setLevel } from './xp-data.js';

// Keep role changes ordered for each member without blocking other members.
const pending = new Map<string, Promise<void>>();

export async function handleXp(message: Message) {
	if (!message.guild || message.guild.id !== process.env.GUILD_ID || message.author.bot) return;
	if (message.content.length < 5 || message.content.startsWith('http')) return;

	return queueMember(message.author.id, () => processXp(message));
}

export async function queueMember<T>(id: string, run: () => Promise<T>) {
	const previous = pending.get(id) ?? Promise.resolve();
	const task = previous.then(run);
	const settled = task.then(
		() => undefined,
		() => undefined
	);
	pending.set(id, settled);
	try {
		return await task;
	} finally {
		if (pending.get(id) === settled) pending.delete(id);
	}
}

export async function drainXp() {
	await Promise.all(pending.values());
}

async function processXp(message: Message) {
	const userId = message.author.id;
	const guild = message.guild;
	if (!guild) return;
	if (!(await canProgress(message.member))) return;
	const xpGain = Math.floor(Math.random() * 3) + 1;
	const user = await addXp(message, xpGain);
	const newLevel = levelFor(user.xp);
	if (newLevel === user.level) return;
	const member = await guild.members.fetch({ user: userId, force: true });
	if (!(await syncLevelRole(guild, member, newLevel))) return;
	if (!(await setLevel(userId, user.level, newLevel))) return;
	if (message.channel instanceof TextChannel) {
		const text = LEVEL_UP_MESSAGES[newLevel]?.replace('<@USER>', `<@${userId}>`);
		if (text) {
			await message.channel.send(text);
		}
	}
}

export function levelFor(xp: number) {
	return Math.max(
		0,
		XP_LEVELS.findLastIndex(level => xp >= level.xp)
	);
}

export async function syncLevelRole(guild: Guild, member: GuildMember, newLevel: number) {
	const levelInfo = XP_LEVELS[newLevel];
	if (!levelInfo.role) {
		log('xp.role_missing', { xpLevel: newLevel });
		return false;
	}
	const role = guild.roles.cache.get(levelInfo.role) ?? (await guild.roles.fetch(levelInfo.role).catch(() => null));
	if (!role) {
		log('xp.role_missing', { xpLevel: newLevel });
		return false;
	}
	if (!member.roles.cache.has(role.id)) await member.roles.add(role);
	for (const lvl of XP_LEVELS) {
		if (lvl.role && lvl.role !== role.id && member.roles.cache.has(lvl.role)) {
			await member.roles.remove(lvl.role);
		}
	}
	return true;
}
