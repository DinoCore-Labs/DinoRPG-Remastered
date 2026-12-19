import { ClanHistoryType } from '@dinorpg/core/models/enums/ClanHistoryType.js';
import { ClanMemberRight } from '@dinorpg/core/models/enums/ClanMemberRight.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import { FastifyReply, FastifyRequest } from 'fastify';

import { getEffectiveDailyProgress, getEventEdition } from '../../Events/Service/eventTracking.service.js';
import { getActiveGameEvents } from '../../GameEvent/Service/gameEvent.service.js';
import { prisma } from '../../prisma.js';
import { isLeader } from '../Controller/isLeader.controller.js';
import { isMember } from '../Controller/isMember.controller.js';
import { memberHasRight } from '../Controller/memberHasRight.controller.js';
import { clanIdParamSchema, updateClanMemberRequestBodySchema } from '../Schema/clan.schema.js';
import { runClanTransaction } from './clanTransaction.service.js';

export async function getMemberHasRight(req: FastifyRequest, reply: FastifyReply) {
	try {
		const { clanId, right } = req.params as { clanId: number; right: ClanMemberRight };
		return reply.send(await memberHasRight(req.user.id, clanId, right));
	} catch (err) {
		return reply.status(400).send({ error: 'Invalid request' });
	}
}

export async function getClanMember(req: FastifyRequest, reply: FastifyReply) {
	const { clanId, memberId } = req.params as { clanId: number; memberId: number };

	if (!(await isMember(req.user.id, clanId))) {
		throw new ExpectedError('Access denied');
	}

	const member = await prisma.clanMember.findUnique({
		where: { id: memberId, clanId },
		select: {
			id: true,
			nickname: true,
			rights: true,
			user: {
				select: {
					name: true,
					id: true
				}
			}
		}
	});

	if (!member) {
		throw new ExpectedError('Member not found', { statusCode: 404 });
	}

	return reply.send(member);
}

export async function updateClanMember(req: FastifyRequest, reply: FastifyReply) {
	const { clanId } = clanIdParamSchema.parse(req.params);
	const { clanMember } = updateClanMemberRequestBodySchema.parse(req.body);
	const userId = req.user.id;
	await runClanTransaction(async tx => {
		const actor = await tx.clanMember.findUnique({
			where: { userId },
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

		if (!actor || actor.clanId !== clanId) {
			throw new ExpectedError('clanIngredientRequest.permissionDenied', { statusCode: 403 });
		}
		const isClanLeader = actor.clan.leaderId === userId;
		if (!isClanLeader && !actor.rights.includes(ClanMemberRight.MEMBER_EDIT)) {
			throw new ExpectedError('clanIngredientRequest.permissionDenied', { statusCode: 403 });
		}
		const target = await tx.clanMember.findFirst({
			where: {
				id: clanMember.id,
				clanId
			},
			select: {
				id: true,
				rights: true
			}
		});
		if (!target) {
			throw new ExpectedError('clanIngredientRequest.notMember', { statusCode: 404 });
		}
		const treasureRight = ClanMemberRight.TREASURE_MANAGE_REQUESTS;
		const hadTreasureRight = target.rights.includes(treasureRight);
		const wantsTreasureRight = clanMember.rights.includes(treasureRight);
		if (!isClanLeader && hadTreasureRight !== wantsTreasureRight) {
			throw new ExpectedError('clanIngredientRequest.onlyLeaderCanGrant', { statusCode: 403 });
		}
		await tx.clanMember.update({
			where: {
				id: target.id,
				clanId
			},
			data: {
				nickname: clanMember.nickname,
				rights: [...new Set(clanMember.rights)]
			}
		});
	});
	return reply.send({ success: true });
}

export async function excludeClanMember(req: FastifyRequest, reply: FastifyReply) {
	const { clanId, memberId } = req.params as { clanId: number; memberId: number };

	const userId = req.user.id;
	await runClanTransaction(async tx => {
		if (!(await memberHasRight(userId, clanId, ClanMemberRight.MEMBER_EXCLUDE, tx))) {
			throw new ExpectedError('Permission denied', { statusCode: 403 });
		}

		const member = await tx.clanMember.findUnique({
			where: { id: memberId, clanId },
			select: {
				userId: true,
				user: { select: { name: true } },
				clan: { select: { leaderId: true } }
			}
		});

		if (!member) {
			throw new ExpectedError('Member not found', { statusCode: 404 });
		}
		if (member.clan.leaderId === member.userId) {
			throw new ExpectedError('Cannot exclude the leader', { statusCode: 403 });
		}

		await tx.clanMember.delete({
			where: { id: memberId, clanId }
		});
		await tx.user.update({
			where: { id: member.userId, clanId },
			data: { clanId: null }
		});
		await tx.clanHistory.create({
			data: {
				clanId,
				authorId: userId,
				type: ClanHistoryType.PLAYER_EXCLUSION,
				authorMessage: member.user.name
			}
		});
	});

	return reply.send({ success: true });
}

export async function leaveClanSelf(req: FastifyRequest, reply: FastifyReply) {
	const userId = req.user.id;

	const member = await prisma.clanMember.findUnique({
		where: { userId: userId },
		select: {
			id: true,
			clanId: true,
			clan: { select: { leaderId: true } }
		}
	});

	if (!member) {
		throw new ExpectedError('You are not in a clan');
	}

	if (member.clan.leaderId === userId) {
		throw new ExpectedError('Leader cannot leave');
	}

	await prisma.$transaction(async tx => {
		await tx.clanMember.delete({
			where: { id: member.id }
		});
		await tx.user.update({
			where: { id: userId },
			data: { clanId: null }
		});
		await tx.clanHistory.create({
			data: {
				clanId: member.clanId,
				authorId: userId,
				type: ClanHistoryType.PLAYER_LEAVE,
				authorMessage: req.user.name
			}
		});
	});

	return reply.send({ success: true });
}

export async function getClanMembersList(req: FastifyRequest, reply: FastifyReply) {
	const params = clanIdParamSchema.parse(req.params);
	const now = new Date();
	const activeEvents = getActiveGameEvents(now);
	const edition = getEventEdition(now);
	const currentEventId = activeEvents.length > 0 ? activeEvents[0].event : undefined;

	const membersList = await prisma.clanMember.findMany({
		where: {
			clanId: params.clanId
		},
		select: {
			id: true,
			nickname: true,
			rights: true,
			donation: true,
			userId: true,
			user: {
				select: {
					id: true,
					name: true,
					leaderOf: {
						select: {
							id: true
						}
					},
					lastLogin: true,
					userEventTrackings: currentEventId
						? {
								where: {
									eventId: currentEventId,
									edition
								},
								select: {
									total: true,
									daily: true,
									updatedAt: true
								}
							}
						: false
				}
			},
			clan: {
				select: {
					id: true
				}
			}
		},
		orderBy: {
			id: 'asc'
		}
	});

	if (!currentEventId) {
		return reply.send(membersList);
	}

	return reply.send(
		membersList.map(member => ({
			...member,
			user: {
				...member.user,
				userEventTrackings: (member.user.userEventTrackings ?? []).map(tracking => ({
					total: tracking.total,
					daily: getEffectiveDailyProgress(tracking, now)
				}))
			}
		}))
	);
}

export async function updateClanLeader(req: FastifyRequest, reply: FastifyReply) {
	const { clanId, id: userId } = req.params as {
		clanId: number;
		id: string;
	};
	await runClanTransaction(async tx => {
		const clan = await tx.clan.findUnique({
			where: { id: clanId },
			select: {
				leaderId: true
			}
		});
		if (!clan || clan.leaderId !== req.user.id) {
			throw new ExpectedError('clanIngredientRequest.permissionDenied', { statusCode: 403 });
		}
		const target = await tx.clanMember.findUnique({
			where: { userId },
			select: {
				clanId: true
			}
		});
		if (!target || target.clanId !== clanId) {
			throw new ExpectedError('clanIngredientRequest.notMember', { statusCode: 403 });
		}
		if (userId === req.user.id) {
			return;
		}
		await tx.clan.update({
			where: {
				id: clanId,
				leaderId: req.user.id
			},
			data: { leaderId: userId }
		});
		await tx.clanMember.update({
			where: { userId: req.user.id, clanId },
			data: { rights: [] }
		});
		await tx.clanMember.update({
			where: { userId, clanId },
			data: {
				rights: Object.values(ClanMemberRight)
			}
		});
		await tx.clanHistory.create({
			data: {
				clanId,
				authorId: userId,
				type: ClanHistoryType.NEW_LEADER,
				authorMessage: req.user.name
			}
		});
	});
	return reply.send({ success: true });
}
