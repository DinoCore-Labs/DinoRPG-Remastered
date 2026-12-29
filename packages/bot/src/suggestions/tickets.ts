import { prisma } from '../database/prisma.js';
import type { Prisma } from '../generated/prisma/client.js';

export function openSuggestions(guildId: string): Prisma.TicketWhereInput {
	return {
		guildId,
		type: 'SUGGESTION',
		publicAtCreation: true,
		channelId: { not: null },
		status: { notIn: ['RESOLVED', 'CLOSED'] },
		githubIssue: null
	};
}

export const accepted = { phase: 'ACCEPTED', hidden: false } as const;

export async function approved(ticketId: number, guildId: string) {
	return !!(await prisma.suggestionCard.findFirst({ where: { guildId, ticketId, ...accepted }, select: { id: true } }));
}

// An issue can already have a card. Keep its vote on conflict and combine subscriptions.
export async function mergeCards(source: number, target: number) {
	await prisma.$transaction(async tx => {
		await tx.$queryRaw`SELECT id FROM "SuggestionCard" WHERE id IN (${source},${target}) ORDER BY id FOR UPDATE`;
		await tx.$executeRaw`
 INSERT INTO "SuggestionMember" ("cardId","userId",locale,"inFavor",following)
 SELECT ${target},"userId",locale,"inFavor",following FROM "SuggestionMember" WHERE "cardId"=${source}
 ON CONFLICT ("cardId","userId") DO UPDATE SET
 "inFavor"=COALESCE("SuggestionMember"."inFavor",EXCLUDED."inFavor"),
 following="SuggestionMember".following OR EXCLUDED.following`;
		await tx.suggestionMember.deleteMany({ where: { cardId: source } });
		await tx.suggestionCard.update({ where: { id: source }, data: { hidden: true, ticketId: null } });
	});
}
