import { ClanMemberRight } from '@dinorpg/core/models/enums/ClanMemberRight.js';

import type { Prisma } from '../../../../prisma/index.js';
import { prisma } from '../../prisma.js';

export async function memberHasRight(
	userId: string,
	clanId: number,
	right: ClanMemberRight,
	db: Prisma.TransactionClient = prisma
): Promise<boolean> {
	const member = await db.clanMember.findUnique({
		where: {
			userId: userId
		},
		select: {
			clanId: true,
			rights: true,
			clan: {
				select: {
					leaderId: true
				}
			}
		}
	});
	if (!member || member.clanId !== clanId) return false;

	if (member.clan.leaderId === userId || (member.rights as string[]).includes(right)) {
		return true;
	}
	return false;
}
