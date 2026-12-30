import { describe, expect, it } from 'vitest';

import { guardianRoster, includeGuardian } from '../../../src/Dungeon/Service/mtDungeonGuardianParty.js';

describe('dungeon door guardians', () => {
	const weak = { id: 'weak', level: 2 };
	const strong = { id: 'strong', level: 20 };
	const guardian = { id: 'guardian', level: 18 };

	it('keeps the supported XML keys in order', () => {
		expect(guardianRoster(['any', 'worm', 'unknown-key', 'worm'])).toEqual(['worm', 'worm']);
	});

	it('preserves an existing guardian and its position', () => {
		expect(includeGuardian([weak, guardian], guardian)).toEqual([weak, guardian]);
	});

	it('replaces only one closest-level opponent, even in a repeated group', () => {
		expect(includeGuardian([weak, strong, strong], guardian)).toEqual([weak, guardian, strong]);
	});

	it('preserves the generated count from one to the dungeon cap', () => {
		for (let size = 1; size <= 24; size++) {
			const result = includeGuardian(Array(size).fill(weak), guardian);
			expect(result).toHaveLength(size);
			expect(result).toContain(guardian);
		}
	});

	it('provides a guardian even for an empty draw', () => {
		expect(includeGuardian([], guardian)).toEqual([guardian]);
	});
});
