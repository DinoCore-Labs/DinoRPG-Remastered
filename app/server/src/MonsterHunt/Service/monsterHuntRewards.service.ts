import type { MonsterHuntReward } from '@dinorpg/core/models/monsterHunt/monsterHunt.js';

export function parseHuntRewards(value: unknown): MonsterHuntReward[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.map((entry): MonsterHuntReward => {
		if (!entry || typeof entry !== 'object') {
			throw new Error('Invalid Monster Hunt reward');
		}
		const { type, itemId, rewardId, quantity } = entry;
		if (type === 'EPIC' && Number.isSafeInteger(rewardId)) {
			return {
				type,
				rewardId
			};
		}
		if (!Number.isSafeInteger(quantity) || quantity <= 0) {
			throw new Error('Invalid Monster Hunt reward quantity');
		}
		if (type === 'ITEM' && Number.isSafeInteger(itemId)) {
			return {
				type,
				itemId,
				quantity
			};
		}
		if (type === 'DEMON_TICKET' || type === 'TREASURE_TICKET' || type === 'GOLD') {
			return {
				type,
				quantity
			};
		}
		throw new Error('Unknown Monster Hunt reward');
	});
}
