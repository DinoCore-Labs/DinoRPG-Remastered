import type { GuildMember } from 'discord.js';

import { prisma } from '../database/prisma.js';

// Single guild, single bot process. Load before login, update after publication.
let activatedAt: Date | undefined;
export const gracePeriod = 7 * 24 * 60 * 60 * 1000;
let until = 0;
export function deadline() {
	return until;
}

export function onPublication(rules: { version: number; publishedAt: Date; transitionStartedAt: Date }) {
	if (rules.version !== 1) return;
	activatedAt = rules.publishedAt;
	until = rules.transitionStartedAt.getTime() + gracePeriod;
}

export async function loadRules(guildId: string) {
	const first = await prisma.serverRules.findUnique({ where: { guildId_version: { guildId, version: 1 } } });
	if (first) onPublication(first);
	else {
		activatedAt = undefined;
		until = 0;
	}
}

export function needsCheck(member?: GuildMember | null) {
	return !!activatedAt && (!member?.joinedAt || member.joinedAt >= activatedAt || Date.now() >= until);
}

export async function canProgress(member?: GuildMember | null) {
	if (!needsCheck(member)) return true;
	if (!member?.joinedAt) return false;
	return hasAccepted(member);
}

export async function hasAccepted(member: GuildMember) {
	if (!member.joinedAt) return false;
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
