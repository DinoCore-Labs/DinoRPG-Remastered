import { raceList } from '@dinorpg/core/models/dinoz/raceList.js';
import { ElementType } from '@dinorpg/core/models/enums/ElementType.js';
import { RaceEnum } from '@dinorpg/core/models/enums/Race.js';
import {
	DEMON_SHOP_ENABLED_RACES,
	DEMON_SHOP_INITIAL_LEVEL,
	DEMON_SHOP_LEVEL_UP_COUNT,
	type DemonShopLevelUpStep,
	getDemonRaceShopConfig
} from '@dinorpg/core/models/shop/demonShop.js';
import { describe, expect, it } from 'vitest';

import {
	generateDemonShopOfferData,
	matchesElementQuotas,
	rollInitialDemonElements
} from '../../src/Shop/Controller/generateDemonShopOffer.js';
import { reincarnateDinoz } from '../../src/utils/dinoz/level.mapper.js';

describe('generateDemonShopOfferData', () => {
	it.each(DEMON_SHOP_ENABLED_RACES)(
		'generates a valid level 10 Demon Dinoz with exact race quotas and deterministic seed for race %s',
		raceId => {
			const race = raceList[raceId];
			const config = getDemonRaceShopConfig(raceId)!;
			const offer = generateDemonShopOfferData('00000000-0000-0000-0000-000000000001', race, {
				salt: 'test_salt'
			});

			expect(offer.level).toBe(DEMON_SHOP_INITIAL_LEVEL);
			expect(offer.display[1]).toBe('A');

			const history = offer.levelUpHistory as unknown as DemonShopLevelUpStep[];
			expect(history).toHaveLength(DEMON_SHOP_LEVEL_UP_COUNT);
			expect(history.map(step => step.level)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);

			const rolledElements = history.map(step => step.element);
			expect(matchesElementQuotas(rolledElements, config.initialLevelUpQuotas)).toBe(true);

			// Replaying the saved seed must reproduce the exact same 9 initial elements (keepSeed reincarnation)
			const replayed = rollInitialDemonElements(race, offer.seed, 'test_salt');
			expect(replayed).toEqual(rolledElements);

			// Base racial skill must be present
			for (const racialSkillId of race.skillId ?? []) {
				expect(offer.skills).toContain(racialSkillId);
			}
		}
	);

	it('allows choosing unlock alongside learnable skills with uniform weight', () => {
		const race = raceList[RaceEnum.PIGMOU_DEMON];
		// Picking the last option in the pool always selects "unlock" as soon as unlockable skills exist
		const offer = generateDemonShopOfferData('00000000-0000-0000-0000-000000000001', race, {
			salt: 'test_salt',
			randomFn: () => 0.9999
		});
		const history = offer.levelUpHistory as unknown as DemonShopLevelUpStep[];
		const fireSteps = history.filter(step => step.element === ElementType.FIRE);
		// Pigmou has 5 Fire ups: 1st Fire up learns a tier-1 skill, 2nd Fire up can immediately unlock
		expect(fireSteps[0].kind).toBe('skill');
		expect(fireSteps[1].kind).toBe('unlock');
	});

	it('preserves Demon display marker on reincarnation while resetting normal races', () => {
		const demonRace = raceList[RaceEnum.PIGMOU_DEMON];
		const normalRace = raceList[RaceEnum.PIGMOU];
		const demonUpdate = reincarnateDinoz(demonRace, '1Aabcdefghijk000', true, '00000000-0000-0000-0000-000000000001');
		const normalUpdate = reincarnateDinoz(normalRace, '19abcdefghijk000', true, '00000000-0000-0000-0000-000000000001');

		expect((demonUpdate.display as string)[1]).toBe('A');
		expect((normalUpdate.display as string)[1]).toBe('0');
	});
});
