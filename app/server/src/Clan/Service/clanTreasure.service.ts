import { ingredientList } from '@dinorpg/core/models/ingredients/ingredientList.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import { FastifyReply, FastifyRequest } from 'fastify';

import { prisma } from '../../prisma.js';
import { isMember } from '../Controller/isMember.controller.js';
import { clanIdParamSchema, giveIngredientBodySchema } from '../Schema/clan.schema.js';
import { runClanTransaction } from './clanTransaction.service.js';

export async function getClanTreasure(req: FastifyRequest, reply: FastifyReply) {
	const { clanId } = clanIdParamSchema.parse(req.params);

	const ingredients = await prisma.clanIngredient.findMany({
		where: { clanId },
		select: {
			ingredientId: true,
			quantity: true
		}
	});

	return reply.send(ingredients);
}

export async function giveIngredient(req: FastifyRequest, reply: FastifyReply) {
	const userId = req.user.id;
	const { clanId } = clanIdParamSchema.parse(req.params);
	const { ingredients } = giveIngredientBodySchema.parse(req.body);

	let totalDonationValue = 0;

	const validatedIngredients = ingredients
		.map(({ itemId, quantity }) => {
			const ingredient = ingredientList[itemId as keyof typeof ingredientList];

			if (!ingredient) {
				throw new ExpectedError('ingredientNotFound');
			}

			totalDonationValue += ingredient.price * quantity;

			return {
				ingredientId: itemId,
				quantity
			};
		})
		.sort((a, b) => a.ingredientId - b.ingredientId);

	await runClanTransaction(async tx => {
		await tx.$executeRaw`
			SELECT pg_advisory_xact_lock(
				hashtextextended(${`gameplay:${userId}`}, 0::bigint)
			)
		`;

		const member = await tx.clanMember.findUnique({
			where: { userId },
			select: { clanId: true }
		});

		if (!member || member.clanId !== clanId) {
			throw new ExpectedError('notClanMember');
		}

		for (const { ingredientId, quantity } of validatedIngredients) {
			const updated = await tx.userIngredients.updateMany({
				where: {
					userId,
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
			if (updated.count !== 1) {
				throw new ExpectedError('notEnoughIngredients');
			}
			await tx.clanIngredient.upsert({
				where: {
					ingredientId_clanId: {
						ingredientId,
						clanId
					}
				},
				create: {
					clanId,
					ingredientId,
					quantity
				},
				update: {
					quantity: {
						increment: quantity
					}
				}
			});
		}
		await tx.clan.update({
			where: { id: clanId },
			data: {
				treasureValue: {
					increment: totalDonationValue
				}
			}
		});
		await tx.clanMember.update({
			where: { userId, clanId },
			data: {
				donation: {
					increment: totalDonationValue
				}
			}
		});
	});
	return reply.send({
		success: true,
		donationValue: totalDonationValue
	});
}
