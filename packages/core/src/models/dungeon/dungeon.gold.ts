/**
 * DinoRPG Remastered dungeon gold distribution.
 *
 * Every positive-value gold pile grants a permanent base reward.
 * An additional bonus depends on the remaining shared dungeon reserve.
 *
 * Only the bonus is withdrawn from the global reserve.
 * Individual pickup flags prevent repeated collection.
 */

export const MT_DUNGEON_GOLD_BASE_MULTIPLIER = 10;

export interface MtDungeonGoldAward {
	amount: number;
	poolDebit: number;
}

export function mtDungeonGoldAward(
	rawMapValue: number,
	remainingGold: number,
	initialGold: number
): MtDungeonGoldAward {
	if (!Number.isSafeInteger(rawMapValue) || rawMapValue < 0 || rawMapValue > 255) {
		throw new RangeError('Invalid MT IGold 8-bit value');
	}
	if (
		!Number.isSafeInteger(initialGold) ||
		initialGold < 0 ||
		initialGold > 2147483647 ||
		!Number.isSafeInteger(remainingGold) ||
		remainingGold < 0 ||
		remainingGold > initialGold
	) {
		throw new RangeError('Invalid remaining or initial dungeon gold');
	}
	if (rawMapValue === 0 || initialGold === 0) {
		return {
			amount: 0,
			poolDebit: 0
		};
	}
	const base = rawMapValue * MT_DUNGEON_GOLD_BASE_MULTIPLIER;
	const poolDebit = Math.min(remainingGold, Math.ceil((base * remainingGold) / initialGold));
	return {
		amount: base + poolDebit,
		poolDebit
	};
}
