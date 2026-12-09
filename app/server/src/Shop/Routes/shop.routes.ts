import { FastifyInstance } from 'fastify';

import {
	demonShopDinozIdParamsSchema,
	demonShopOfferIdParamsSchema,
	itinerantDinozIdParamsSchema,
	sellIngredientsBodySchema,
	shopDinozIdParamsSchema,
	shopIdParamsSchema
} from '../Schema/shop.schema.js';
import { buyDinoz } from '../Service/buyDinoz.service.js';
import { buyItemHandler } from '../Service/buyItems.service.js';
import {
	buyDemonHandler,
	getDemonShopHandler,
	reviveSacrificedDinozHandler,
	sacrificeDinozHandler
} from '../Service/demonShop.service.js';
import { getDinozFromDinozShop } from '../Service/getDinozFromDinozShop.service.js';
import { getIngredientsFromItinerantShop } from '../Service/getIngredientsFromItinerantShop.service.js';
import { getItemsFromShopHandler } from '../Service/getItemsFromShop.service.js';
import { sellIngredient } from '../Service/sellIngredients.service.js';

export async function shopRoutes(app: FastifyInstance) {
	// Shop Dinoz
	app.get('/dinoz', { preHandler: app.authenticate, schema: { tags: ['Shop'] } }, getDinozFromDinozShop);
	app.post(
		'/dinoz/buydinoz/:id',
		{
			preHandler: app.authenticate,
			schema: {
				tags: ['Shop'],
				params: shopDinozIdParamsSchema
			}
		},
		buyDinoz
	);
	// Demon Shop
	app.get('/demon', { preHandler: app.authenticate, schema: { tags: ['Shop'] } }, getDemonShopHandler);
	app.post(
		'/demon/sacrifice/:dinozId',
		{
			preHandler: app.authenticate,
			schema: {
				tags: ['Shop'],
				params: demonShopDinozIdParamsSchema
			}
		},
		sacrificeDinozHandler
	);
	app.post(
		'/demon/buy/:offerId',
		{
			preHandler: app.authenticate,
			schema: {
				tags: ['Shop'],
				params: demonShopOfferIdParamsSchema
			}
		},
		buyDemonHandler
	);
	app.post(
		'/demon/revive/:dinozId',
		{
			preHandler: app.authenticate,
			schema: {
				tags: ['Shop'],
				params: demonShopDinozIdParamsSchema
			}
		},
		reviveSacrificedDinozHandler
	);
	// Shop Items or Ingredients
	app.get(
		'/getshop/:shopId',
		{
			preHandler: app.authenticate,
			schema: {
				tags: ['Shop'],
				params: shopIdParamsSchema
			}
		},
		getItemsFromShopHandler
	);
	app.put(
		'/buyitem/:shopId',
		{
			preHandler: app.authenticate,
			schema: {
				tags: ['Shop'],
				params: shopIdParamsSchema
			}
		},
		buyItemHandler
	);
	// Itinerant Merchant
	app.get(
		'/getitinerantshop/:dinozId',
		{
			preHandler: app.authenticate,
			schema: {
				tags: ['Shop'],
				params: itinerantDinozIdParamsSchema
			}
		},
		getIngredientsFromItinerantShop
	);
	app.put(
		'/sellingredient/:dinozId',
		{
			preHandler: app.authenticate,
			schema: {
				tags: ['Shop'],
				params: itinerantDinozIdParamsSchema,
				body: sellIngredientsBodySchema
			}
		},
		sellIngredient
	);
}
