import { RaceEnum } from '@dinorpg/core/models/enums/Race.js';
import { Reward } from '@dinorpg/core/models/rewards/rewardList.js';
import {
	calculateDemonTickets,
	DEMON_SHOP_ENABLED_RACES,
	DEMON_SHOP_LEVEL_UP_COUNT,
	DEMON_SHOP_RACE_CONFIGS,
	getDemonRaceShopConfig
} from '@dinorpg/core/models/shop/demonShop.js';
import { describe, expect, it } from 'vitest';

describe('demonShop core models', () => {
	it('computes expected demon tickets across historical levels and extrapolates to 80+', () => {
		expect(calculateDemonTickets(1)).toBe(1);
		expect(calculateDemonTickets(5)).toBe(5);
		expect(calculateDemonTickets(20)).toBe(48);
		expect(calculateDemonTickets(30)).toBe(120);
		expect(calculateDemonTickets(40)).toBe(275);
		expect(calculateDemonTickets(50)).toBe(608);
		expect(calculateDemonTickets(60)).toBe(1320);
		expect(calculateDemonTickets(70)).toBe(2842);
		expect(calculateDemonTickets(75)).toBe(4164);
		expect(calculateDemonTickets(80)).toBe(6097);

		let previous = 0;
		for (let level = 1; level <= 90; level++) {
			const tickets = calculateDemonTickets(level);
			expect(tickets).toBeGreaterThan(previous);
			previous = tickets;
		}
	});

	it('throws on invalid levels', () => {
		expect(() => calculateDemonTickets(0)).toThrow();
		expect(() => calculateDemonTickets(-5)).toThrow();
		expect(() => calculateDemonTickets(1.5)).toThrow();
	});

	it('enables only the 4 base Demon races and records quotas for all 7', () => {
		expect(DEMON_SHOP_ENABLED_RACES).toEqual([
			RaceEnum.WINKS_DEMON,
			RaceEnum.PIGMOU_DEMON,
			RaceEnum.GORILLOZ_DEMON,
			RaceEnum.WANWAN_DEMON
		]);
		expect(DEMON_SHOP_RACE_CONFIGS).toHaveLength(7);

		for (const config of DEMON_SHOP_RACE_CONFIGS) {
			const q = config.initialLevelUpQuotas;
			const total = q.fire + q.wood + q.water + q.lightning + q.air;
			expect(total).toBe(DEMON_SHOP_LEVEL_UP_COUNT);
			if (!config.enabled) {
				expect(config.requiredReward).toBe(Reward.BELIUS);
			}
		}

		expect(getDemonRaceShopConfig(RaceEnum.WANWAN_DEMON)?.initialLevelUpQuotas).toEqual({
			fire: 1,
			wood: 2,
			water: 1,
			lightning: 4,
			air: 1
		});
	});
});
