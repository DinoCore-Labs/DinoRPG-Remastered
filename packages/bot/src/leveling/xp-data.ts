import type { Message } from 'discord.js';

import { prisma } from '../database/prisma.js';

export function addXp(message: Message, amount: number) {
	const { id, username } = message.author;
	const activity = {
		username,
		joinedAt: message.member?.joinedAt ?? undefined,
		lastMessageAt: message.createdAt,
		lastXpAt: message.createdAt
	};

	return prisma.discordMember.upsert({
		where: { id },
		create: { id, ...activity, xp: amount, messageCount: 1 },
		update: { ...activity, xp: { increment: amount }, messageCount: { increment: 1 } },
		select: { xp: true, level: true }
	});
}

export async function setLevel(id: string, previous: number, level: number) {
	const result = await prisma.discordMember.updateMany({
		where: { id, level: previous },
		data: { level }
	});
	return result.count === 1;
}
