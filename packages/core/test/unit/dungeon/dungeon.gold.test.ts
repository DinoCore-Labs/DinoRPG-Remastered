import { describe, expect, it } from 'vitest';

import { mtDungeonGoldAward } from '../../../src/models/dungeon/dungeon.gold.js';

describe('MT dungeon gold distribution', () => {
	it('grants the maximum bonus when the reserve is full', () => {
		expect(mtDungeonGoldAward(50, 1_500_000, 1_500_000)).toEqual({
			amount: 1000,
			poolDebit: 500
		});
	});

	it('grants a proportional bonus when the reserve is half depleted', () => {
		expect(mtDungeonGoldAward(50, 750_000, 1_500_000)).toEqual({
			amount: 750,
			poolDebit: 250
		});
	});

	it('preserves the base reward when the reserve is empty', () => {
		expect(mtDungeonGoldAward(50, 0, 1_500_000)).toEqual({
			amount: 500,
			poolDebit: 0
		});
	});

	it('never debits more gold than the remaining reserve', () => {
		expect(mtDungeonGoldAward(180, 1, 1_500_000)).toEqual({
			amount: 1801,
			poolDebit: 1
		});
	});

	it('preserves a meaningful reward for the smallest Caverns pile', () => {
		expect(mtDungeonGoldAward(6, 0, 1_500_000)).toEqual({
			amount: 60,
			poolDebit: 0
		});
	});

	it('does not award gold for a zero-value pile', () => {
		expect(mtDungeonGoldAward(0, 150_000, 150_000)).toEqual({
			amount: 0,
			poolDebit: 0
		});
	});

	it('does not award gold in a dungeon with no configured budget', () => {
		expect(mtDungeonGoldAward(255, 0, 0)).toEqual({
			amount: 0,
			poolDebit: 0
		});
	});

	it('guarantees the base reward after repeated withdrawals', () => {
		let remaining = 1_500_000;
		for (let i = 0; i < 50_000; i++) {
			const reward = mtDungeonGoldAward(50, remaining, 1_500_000);
			expect(reward.amount).toBeGreaterThanOrEqual(500);
			expect(reward.poolDebit).toBeLessThanOrEqual(remaining);
			remaining -= reward.poolDebit;
		}
		expect(remaining).toBe(0);
	});

	it('rejects forged or inconsistent values', () => {
		for (const value of [-1, 256, 5.2, NaN, Infinity]) {
			expect(() => mtDungeonGoldAward(value, 100, 100)).toThrow(RangeError);
		}
		for (const [remaining, initial] of [
			[-1, 100],
			[101, 100],
			[1.4, 100],
			[0, -1],
			[0, 2147483648]
		]) {
			expect(() => mtDungeonGoldAward(1, remaining, initial)).toThrow(RangeError);
		}
	});
});
