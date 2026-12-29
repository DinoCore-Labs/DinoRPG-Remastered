import type { GuildMember } from 'discord.js';

import { prisma } from '../database/prisma.js';

// Single guild, single bot process. Load before login, update after publication.
let activatedAt: Date | undefined;

export function onPublication(rules: { version: number; publishedAt: Date }) {
	if (rules.version === 1) activatedAt = rules.publishedAt;
}

export async function loadRules(guildId: string) {
	const first = await prisma.serverRules.findUnique({ where: { guildId_version: { guildId, version: 1 } } });
	activatedAt = first?.publishedAt;
}

export function needsCheck(member?: GuildMember | null) {
	return !!activatedAt && (!member?.joinedAt || member.joinedAt >= activatedAt);
}

export async function canProgress(member?: GuildMember | null) {
	if (!needsCheck(member)) return true;
	if (!member?.joinedAt) return false;
	return !!(await prisma.serverRulesAcceptance.findFirst({
		where: { guildId: member.guild.id, memberId: member.id, joinedAt: member.joinedAt },
		select: { version: true }
	}));
}

export function currentRules(guildId: string) {
	return prisma.serverRules.findFirst({ where: { guildId }, orderBy: { version: 'desc' } });
}

export function registerMember(member: GuildMember) {
	const data = { username: member.user.username, joinedAt: member.joinedAt };
	return prisma.discordMember.upsert({ where: { id: member.id }, create: { id: member.id, ...data }, update: data });
}
