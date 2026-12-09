import type { DinozFiche } from '@dinorpg/core/models/dinoz/dinozFiche.js';
import type { IngredientFiche } from '@dinorpg/core/models/ingredients/ingredientFiche.js';
import type {
	DemonShopResponse,
	DemonShopReviveResponse,
	DemonShopSacrificeResponse
} from '@dinorpg/core/models/shop/demonShop.js';
import type { DinozShopFicheLite } from '@dinorpg/core/models/shop/dinozShopFiche.js';
import type { ItemShopFiche, ShopDTO, ShopFeedBack } from '@dinorpg/core/models/shop/shopFiche.js';

import { api } from '../utils/http';

export const ShopService = {
	getDinozFromDinozShop(): Promise<DinozShopFicheLite[]> {
		return api.get<DinozShopFicheLite[]>('/shop/dinoz');
	},
	buyDinoz(id: number): Promise<DinozFiche> {
		return api.post<DinozFiche>(`/shop/dinoz/buydinoz/${id}`);
	},
	getItemsFromItemShop(shopId: number): Promise<ItemShopFiche[]> {
		return api.get<ItemShopFiche[]>(`/shop/getshop/${shopId}`);
	},
	buyItem(shopId: number, itemId: number, quantity: number): Promise<ShopFeedBack> {
		return api.put<ShopFeedBack>(`/shop/buyitem/${shopId}`, {
			itemId,
			quantity
		});
	},
	getIngredientsFromIngredientsShop(dinozId: number): Promise<IngredientFiche[]> {
		return api.get<IngredientFiche[]>(`/shop/getitinerantshop/${dinozId}`);
	},
	sellIngredient(dinozId: number, ingredients: ShopDTO[]): Promise<{ gold: number; soldGold: number }> {
		return api.put<{ gold: number; soldGold: number }>(`/shop/sellingredient/${dinozId}`, {
			ingredients
		});
	},
	getDemonShop(): Promise<DemonShopResponse> {
		return api.get<DemonShopResponse>('/shop/demon');
	},
	sacrificeDinoz(dinozId: number): Promise<DemonShopSacrificeResponse> {
		return api.post<DemonShopSacrificeResponse>(`/shop/demon/sacrifice/${dinozId}`);
	},
	buyDemonDinoz(offerId: number): Promise<{ dinoz: DinozFiche; demonTickets: number }> {
		return api.post<{ dinoz: DinozFiche; demonTickets: number }>(`/shop/demon/buy/${offerId}`);
	},
	reviveSacrificedDinoz(dinozId: number): Promise<DemonShopReviveResponse> {
		return api.post<DemonShopReviveResponse>(`/shop/demon/revive/${dinozId}`);
	}
};
