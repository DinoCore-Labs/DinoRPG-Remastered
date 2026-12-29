import type { GuildMember } from 'discord.js';

import { prisma } from '../database/prisma.js';
import { canProgress } from '../rules/access.js';
import { levelFor, queueMember, syncLevelRole } from './leveling.js';
import { setLevel } from './xp-data.js';

export async function applyRole(member: GuildMember, xp: number, previous: number) {
	if (!(await canProgress(member))) return false;
	const level = levelFor(xp);
	if (!(await syncLevelRole(member.guild, member, level))) return false;
	return previous === level || setLevel(member.id, previous, level);
}

// Read the balance inside the same queue as messages and manual adjustments.
export function restoreRole(member: GuildMember) {
	return queueMember(member.id, async () => {
		const row = await prisma.discordMember.findUnique({ where: { id: member.id }, select: { xp: true, level: true } });
		const xp = row?.xp ?? 0;
		return { level: levelFor(xp), synced: await applyRole(member, xp, row?.level ?? 0) };
	});
}
