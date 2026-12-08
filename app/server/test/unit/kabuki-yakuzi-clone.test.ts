import { ElementType } from '@dinorpg/core/models/enums/ElementType.js';
import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import { FighterType } from '@dinorpg/core/models/fight/fighterType.js';
import { Boss, bossList } from '@dinorpg/core/models/monster/bossList.js';
import { describe, expect, it } from 'vitest';

import type { DetailedFight } from '../../src/utils/fight/generateFight.js';
import { createYakuziClone, initializeMonster } from '../../src/utils/fight/getFighters.js';

const createFight = () => {
	const yakuzi = initializeMonster(
		{
			existingMonsters: 0,
			renfortApplied: 0,
			wormCalls: 0
		},
		null,
		1,
		bossList[Boss.YAKUZI],
		PlaceEnum.FORGES_DU_GTC,
		false,
		() => 0.5
	);
	const fight = {
		fighters: [yakuzi],
		rng: () => 0.5
	} as unknown as DetailedFight;
	return { yakuzi, fight };
};

describe('MT Yakuzi clone', () => {
	it('preserves the original VOID element wheel', () => {
		const { yakuzi, fight } = createFight();
		const clone = createYakuziClone(yakuzi, fight);
		expect(yakuzi.elements).toEqual([ElementType.VOID]);
		expect(clone.elements).toEqual([ElementType.VOID]);
		expect(clone.element).toBe(ElementType.VOID);
		expect(clone.stats.base[ElementType.VOID]).toBe(22);
	});

	it('preserves the original monster appearance', () => {
		const { yakuzi, fight } = createFight();
		const clone = createYakuziClone(yakuzi, fight);
		expect(clone.type).toBe(FighterType.CLONE);
		expect(clone.cloneOfType).toBe(FighterType.BOSS);
		expect(clone.display).toBe('yakuzi');
		expect(clone.name).toBe(yakuzi.name);
		expect(clone.dark).toBe(yakuzi.dark);
		expect(clone.size).toBe(yakuzi.size ?? 100);
	});

	it('creates a level one clone with one HP', () => {
		const { yakuzi, fight } = createFight();
		const clone = createYakuziClone(yakuzi, fight);
		expect(clone.level).toBe(1);
		expect(clone.hp).toBe(1);
		expect(clone.startingHp).toBe(1);
		expect(clone.maxHp).toBe(1);
		expect(clone.master).toBe(yakuzi.id);
		expect(clone.attacker).toBe(yakuzi.attacker);
		expect(clone.time).toBe(yakuzi.time);
		expect(clone.id).not.toBe(yakuzi.id);
		expect(clone.skills).toEqual([]);
		expect(clone.items).toEqual([]);
	});

	it('preserves a custom monster size independently of HP', () => {
		const { yakuzi, fight } = createFight();
		yakuzi.size = 80;
		const clone = createYakuziClone(yakuzi, fight);
		expect(clone.maxHp).toBe(1);
		expect(clone.size).toBe(80);
	});
});
