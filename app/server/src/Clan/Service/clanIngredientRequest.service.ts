import type {
	ClanIngredientRequestDTO,
	ClanIngredientRequestsResponse
} from '@dinorpg/core/models/clan/clanIngredientRequest.js';
import { ClanHistoryType } from '@dinorpg/core/models/enums/ClanHistoryType.js';
import { ClanMemberRight } from '@dinorpg/core/models/enums/ClanMemberRight.js';
import { ingredientList } from '@dinorpg/core/models/ingredients/ingredientList.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import type { FastifyReply, FastifyRequest } from 'fastify';

import type { Prisma } from '../../../../prisma/index.js';
import {
	clanIdParamSchema,
	clanIngredientRequestParamSchema,
	createClanIngredientRequestSchema,
	resolveClanIngredientRequestSchema
} from '../Schema/clan.schema.js';
import { runClanTransaction } from './clanTransaction.service.js';

async function getMembership(tx: Prisma.TransactionClient, userId: string, clanId: number) {
	const member = await tx.clanMember.findUnique({
		where: { userId },
		select: {
			id: true,
			userId: true,
			clanId: true,
			rights: true,
			clan: {
				select: {
					leaderId: true
				}
			}
		}
	});

	if (!member || member.clanId !== clanId) {
		throw new ExpectedError('clanIngredientRequest.notMember', {
			statusCode: 403
		});
	}

	return member;
}

function canManageRequests(member: Awaited<ReturnType<typeof getMembership>>): boolean {
	return member.clan.leaderId === member.userId || member.rights.includes(ClanMemberRight.TREASURE_MANAGE_REQUESTS);
}

function getIngredient(ingredientId: number) {
	const ingredient = ingredientList[ingredientId as keyof typeof ingredientList];

	if (!ingredient) {
		throw new ExpectedError('clanIngredientRequest.invalidIngredient');
	}

	return ingredient;
}

function getMaxQuantity(ingredientId: number, shopKeeper: boolean): number {
	const ingredient = getIngredient(ingredientId);

	return shopKeeper ? Math.round(ingredient.maxQuantity * 1.5) : ingredient.maxQuantity;
}

async function assertInventoryCapacity(
	tx: Prisma.TransactionClient,
	userId: string,
	items: { ingredientId: number; quantity: number }[]
): Promise<void> {
	const user = await tx.user.findUniqueOrThrow({
		where: { id: userId },
		select: {
			shopKeeper: true,
			ingredients: {
				select: {
					ingredientId: true,
					quantity: true
				}
			}
		}
	});

	const stocks = new Map(user.ingredients.map(i => [i.ingredientId, i.quantity]));

	for (const item of items) {
		const current = stocks.get(item.ingredientId) ?? 0;
		const max = getMaxQuantity(item.ingredientId, user.shopKeeper);

		if (current + item.quantity > max) {
			throw new ExpectedError('clanIngredientRequest.inventoryFull', { statusCode: 409 });
		}
	}
}

// Liste des demandes
export async function getClanIngredientRequests(req: FastifyRequest, reply: FastifyReply) {
	const { clanId } = clanIdParamSchema.parse(req.params);
	const userId = req.user.id;
	const result = await runClanTransaction(async tx => {
		const member = await getMembership(tx, userId, clanId);
		const canManage = canManageRequests(member);
		const scope: Prisma.ClanIngredientRequestWhereInput = {
			member: { clanId },
			...(canManage ? {} : { memberId: member.id })
		};
		const include = {
			items: {
				orderBy: {
					ingredientId: 'asc' as const
				}
			},
			member: {
				select: {
					user: {
						select: {
							name: true
						}
					}
				}
			}
		};
		const pending = await tx.clanIngredientRequest.findMany({
			where: {
				...scope,
				status: 'PENDING'
			},
			include,
			orderBy: { createdAt: 'asc' }
		});
		const requests: ClanIngredientRequestDTO[] = pending.map(request => ({
			id: request.id,
			memberId: request.memberId,
			requesterName: request.member.user.name,
			mine: request.memberId === member.id,
			reason: request.reason,
			status: request.status,
			createdAt: request.createdAt.toISOString(),
			resolvedAt: request.resolvedAt?.toISOString() ?? null,
			items: request.items.map(item => ({
				ingredientId: item.ingredientId,
				quantity: item.quantity
			}))
		}));
		return {
			canManage,
			requests
		} satisfies ClanIngredientRequestsResponse;
	});
	return reply.send(result);
}

// Création d'une demande
export async function createClanIngredientRequest(req: FastifyRequest, reply: FastifyReply) {
	const { clanId } = clanIdParamSchema.parse(req.params);

	const { ingredients, reason } = createClanIngredientRequestSchema.parse(req.body);

	const userId = req.user.id;

	const items = ingredients.map(({ itemId, quantity }) => {
		getIngredient(itemId);

		return {
			ingredientId: itemId,
			quantity
		};
	});

	const request = await runClanTransaction(async tx => {
		const member = await getMembership(tx, userId, clanId);

		const pending = await tx.clanIngredientRequest.findFirst({
			where: {
				memberId: member.id,
				status: 'PENDING'
			},
			select: {
				id: true
			}
		});

		if (pending) {
			throw new ExpectedError('clanIngredientRequest.alreadyPending', { statusCode: 409 });
		}

		await assertInventoryCapacity(tx, userId, items);

		return tx.clanIngredientRequest.create({
			data: {
				memberId: member.id,
				reason: reason || null,
				items: {
					create: items
				}
			},
			select: {
				id: true
			}
		});
	});

	return reply.code(201).send({
		success: true,
		requestId: request.id
	});
}

// Acceptation, refus ou annulation
export async function resolveClanIngredientRequest(req: FastifyRequest, reply: FastifyReply) {
	const { clanId, requestId } = clanIngredientRequestParamSchema.parse(req.params);
	const { decision } = resolveClanIngredientRequestSchema.parse(req.body);
	const userId = req.user.id;
	const result = await runClanTransaction(async tx => {
		const actor = await getMembership(tx, userId, clanId);
		const request = await tx.clanIngredientRequest.findFirst({
			where: {
				id: requestId,
				member: { clanId }
			},
			include: {
				items: {
					orderBy: {
						ingredientId: 'asc'
					}
				},
				member: {
					select: {
						id: true,
						userId: true,
						user: {
							select: {
								name: true,
								shopKeeper: true
							}
						}
					}
				}
			}
		});
		if (!request) {
			throw new ExpectedError('clanIngredientRequest.notFound', { statusCode: 404 });
		}
		const isOwnRequest = request.memberId === actor.id;
		if (decision === 'CANCELLED') {
			if (!isOwnRequest) {
				throw new ExpectedError('clanIngredientRequest.permissionDenied', { statusCode: 403 });
			}
		} else {
			if (!canManageRequests(actor)) {
				throw new ExpectedError('clanIngredientRequest.permissionDenied', { statusCode: 403 });
			}
			const isClanLeader = actor.clan.leaderId === userId;
			if (isOwnRequest && !isClanLeader) {
				throw new ExpectedError('clanIngredientRequest.selfApproval', { statusCode: 403 });
			}
		}
		if (request.status !== 'PENDING') {
			throw new ExpectedError('clanIngredientRequest.alreadyResolved', { statusCode: 409 });
		}
		// Réserver la résolution dans cette transaction.
		const updatedRequest = await tx.clanIngredientRequest.updateMany({
			where: {
				id: request.id,
				status: 'PENDING'
			},
			data: {
				status: decision,
				resolvedAt: new Date(),
				resolvedById: userId
			}
		});
		if (updatedRequest.count !== 1) {
			throw new ExpectedError('clanIngredientRequest.alreadyResolved', { statusCode: 409 });
		}
		if (decision !== 'ACCEPTED') {
			if (decision === 'REFUSED') {
				await tx.clanHistory.create({
					data: {
						clanId,
						authorId: userId,
						type: ClanHistoryType.TREASURE_REQUEST_REFUSED,
						authorMessage: JSON.stringify({
							recipient: request.member.user.name,
							items: request.items.map(item => ({
								ingredientId: item.ingredientId,
								quantity: item.quantity
							}))
						})
					}
				});
			}
			return {
				success: true,
				status: decision
			};
		}
		const recipientId = request.member.userId;
		// Même verrou gameplay que les actions de clan.
		await tx.$executeRaw`
			SELECT pg_advisory_xact_lock(
				hashtextextended(
					${`gameplay:${recipientId}`},
					0::bigint
				)
			)
		`;
		await assertInventoryCapacity(tx, recipientId, request.items);
		let distributionValue = 0;
		for (const item of request.items) {
			const { ingredientId, quantity } = item;
			const ingredient = getIngredient(ingredientId);
			// Retrait sécurisé du trésor.
			const removed = await tx.clanIngredient.updateMany({
				where: {
					clanId,
					ingredientId,
					quantity: {
						gte: quantity
					}
				},
				data: {
					quantity: {
						decrement: quantity
					}
				}
			});
			if (removed.count !== 1) {
				throw new ExpectedError('clanIngredientRequest.insufficientTreasure', { statusCode: 409 });
			}
			await tx.clanIngredient.deleteMany({
				where: {
					clanId,
					ingredientId,
					quantity: 0
				}
			});
			// Initialiser la ligne d'inventaire si nécessaire.
			await tx.userIngredients.upsert({
				where: {
					ingredientId_userId: {
						ingredientId,
						userId: recipientId
					}
				},
				create: {
					userId: recipientId,
					ingredientId,
					quantity: 0
				},
				update: {}
			});
			const max = getMaxQuantity(ingredientId, request.member.user.shopKeeper);
			// Vérification atomique de la capacité.
			const credited = await tx.userIngredients.updateMany({
				where: {
					userId: recipientId,
					ingredientId,
					quantity: {
						lte: max - quantity
					}
				},
				data: {
					quantity: {
						increment: quantity
					}
				}
			});
			if (credited.count !== 1) {
				throw new ExpectedError('clanIngredientRequest.inventoryFull', { statusCode: 409 });
			}
			distributionValue += ingredient.price * quantity;
		}
		// Mise à jour du classement du trésor.
		const updatedClan = await tx.clan.updateMany({
			where: {
				id: clanId,
				treasureValue: {
					gte: distributionValue
				}
			},
			data: {
				treasureValue: {
					decrement: distributionValue
				}
			}
		});
		if (updatedClan.count !== 1) {
			throw new ExpectedError('clanIngredientRequest.invalidTreasureValue', { statusCode: 409 });
		}
		await tx.clanHistory.create({
			data: {
				clanId,
				authorId: userId,
				type: ClanHistoryType.TREASURE_DISTRIBUTION,
				authorMessage: JSON.stringify({
					recipient: request.member.user.name,
					items: request.items.map(item => ({
						ingredientId: item.ingredientId,
						quantity: item.quantity
					}))
				})
			}
		});
		return {
			success: true,
			status: decision,
			distributionValue
		};
	});
	return reply.send(result);
}
