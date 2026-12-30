import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import { MARKET_OFFER_DURATION_MS } from '@dinorpg/core/models/market/constants.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { DinozState, GameLogType, OfferStatus } from '../../../../prisma/index.js';
import { safeCreateGameLog } from '../../Gamelog/Controller/gamelog.controller.js';
import { prisma } from '../../prisma.js';
import { assertUserHasDinozAtMarket } from '../Helpers/market.helper.js';
import {
	assertUserOwnsOfferContent,
	groupOfferContent,
	removeOfferContentFromInventoryTx
} from '../Helpers/marketInventory.helper.js';
import { createMarketOfferBodySchema } from '../Schema/market.schema.js';
import { scheduleNextMarketOfferExpiration } from './expireMarketOffers.service.js';

export async function createMarketOffer(req: FastifyRequest, reply: FastifyReply) {
	const userId = req.user.id;
	await assertUserHasDinozAtMarket(userId);
	const parsed = createMarketOfferBodySchema.parse(req.body);
	const body = { ...parsed, ...groupOfferContent(parsed.items, parsed.ingredients) };
	const dinozId = body.dinozId ?? null;
	if (!dinozId && body.items.length === 0 && body.ingredients.length === 0) {
		throw new ExpectedError('emptyOffer');
	}
	await assertUserOwnsOfferContent(userId, body.items, body.ingredients);
	const user = await prisma.user.findUniqueOrThrow({
		where: { id: userId },
		select: {
			id: true,
			name: true
		}
	});
	if (dinozId) {
		const dinoz = await prisma.dinoz.findFirst({
			where: {
				id: dinozId,
				userId
			},
			select: {
				id: true,
				placeId: true,
				state: true,
				leaderId: true,
				followers: {
					select: {
						id: true
					}
				},
				items: {
					select: {
						id: true
					}
				}
			}
		});
		if (!dinoz) {
			throw new ExpectedError('invalidDinoz');
		}
		if (dinoz.placeId !== PlaceEnum.PLACE_DU_MARCHE) {
			throw new ExpectedError('dinozNotAtMarket');
		}
		if (dinoz.state === DinozState.selling) {
			throw new ExpectedError('dinozAlreadySelling');
		}
		if (dinoz.state !== null) {
			throw new ExpectedError('invalidDinozState');
		}
		if (dinoz.leaderId || dinoz.followers.length > 0) {
			throw new ExpectedError('dinozInGroup');
		}
		if (dinoz.items.length > 0) {
			throw new ExpectedError('equippedItems');
		}
	}
	const offer = await prisma.$transaction(async tx => {
		/*
		 * Serialize offer creation for the same seller.
		 *
		 * An advisory transaction lock prevents two concurrent
		 * requests from both creating an ONGOING offer without
		 * locking the User row itself.
		 */
		await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
		const existingOffer = await tx.offer.findFirst({
			where: {
				sellerId: userId,
				status: OfferStatus.ONGOING
			},
			select: {
				id: true
			}
		});
		if (existingOffer) {
			throw new ExpectedError('alreadyOffer');
		}
		const createdOffer = await tx.offer.create({
			data: {
				sellerId: userId,
				sellerName: user.name,
				dinozId,
				total: body.total,
				endDate: new Date(Date.now() + MARKET_OFFER_DURATION_MS),
				status: OfferStatus.ONGOING,
				items: {
					create: [
						...body.items.map(item => ({
							itemId: item.itemId,
							quantity: item.quantity,
							isIngredient: false
						})),
						...body.ingredients.map(ingredient => ({
							itemId: ingredient.ingredientId,
							quantity: ingredient.quantity,
							isIngredient: true
						}))
					]
				}
			}
		});
		if (dinozId) {
			await tx.dinoz.update({
				where: { id: dinozId },
				data: {
					state: DinozState.selling
				}
			});
		}
		await removeOfferContentFromInventoryTx(tx, userId, body.items, body.ingredients);
		await safeCreateGameLog({
			type: GameLogType.OfferNew,
			userId,
			dinozId,
			values: [],
			metadata: {
				offerId: createdOffer.id,
				total: body.total,
				dinozId,
				items: body.items,
				ingredients: body.ingredients,
				endDate: createdOffer.endDate.toISOString()
			}
		});
		return createdOffer;
	});
	req.log.info(
		{
			category: 'market',
			action: 'offer_created',
			offerId: offer.id,
			sellerId: userId,
			dinozId,
			total: body.total,
			itemCount: body.items.length,
			ingredientCount: body.ingredients.length,
			requestId: req.id
		},
		'Market offer created'
	);
	await scheduleNextMarketOfferExpiration();
	return reply.send(offer);
}
