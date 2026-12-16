export type ClanIngredientRequestStatus = 'PENDING' | 'ACCEPTED' | 'REFUSED' | 'CANCELLED';

export type ClanIngredientRequestDecision = Exclude<ClanIngredientRequestStatus, 'PENDING'>;

export interface ClanIngredientRequestLine {
	itemId: number;
	quantity: number;
}

export interface CreateClanIngredientRequestBody {
	ingredients: ClanIngredientRequestLine[];
	reason?: string;
}

export interface ClanIngredientRequestDTO {
	id: number;
	memberId: number;
	requesterName: string;
	mine: boolean;
	reason: string | null;
	status: ClanIngredientRequestStatus;
	createdAt: string;
	resolvedAt: string | null;
	items: {
		ingredientId: number;
		quantity: number;
	}[];
}

export interface ClanIngredientRequestsResponse {
	canManage: boolean;
	requests: ClanIngredientRequestDTO[];
}
