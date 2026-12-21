import { beforeEach, describe, expect, it } from 'vitest';

import {
	hasSeenMtDungeonEntry,
	hasSeenMtDungeonExit,
	markMtDungeonEntrySeen,
	markMtDungeonExitSeen
} from '../../../src/components/dungeon/mtDungeonEntrySeen.js';

describe('MT dungeon first-time entry and exit tracking', () => {
	beforeEach(() => {
		window.localStorage.clear();
	});

	it('marks a dungeon entry as seen only for the given player and dungeon', () => {
		expect(hasSeenMtDungeonEntry('katak', 42)).toBe(false);

		markMtDungeonEntrySeen('katak', 42);

		expect(hasSeenMtDungeonEntry('katak', 42)).toBe(true);
		expect(hasSeenMtDungeonEntry('stepp', 42)).toBe(false);
		expect(hasSeenMtDungeonEntry('katak', 99)).toBe(false);
		expect(hasSeenMtDungeonExit('katak', 42)).toBe(false);
	});

	it('marks a dungeon exit as seen independently per player and dungeon', () => {
		expect(hasSeenMtDungeonExit('katak', 42)).toBe(false);

		markMtDungeonExitSeen('katak', 42);

		expect(hasSeenMtDungeonExit('katak', 42)).toBe(true);
		expect(hasSeenMtDungeonExit('stepp', 42)).toBe(false);
		expect(hasSeenMtDungeonExit('katak', 99)).toBe(false);
		expect(hasSeenMtDungeonEntry('katak', 42)).toBe(false);
	});

	it('does not duplicate entries when marked multiple times', () => {
		markMtDungeonEntrySeen('katak', 42);
		markMtDungeonEntrySeen('katak', 42);
		markMtDungeonExitSeen('katak', 42);
		markMtDungeonExitSeen('katak', 42);

		expect(window.localStorage.getItem('dinorpg:mtDungeonEntrySeen:42')).toBe('["katak"]');
		expect(window.localStorage.getItem('dinorpg:mtDungeonExitSeen:42')).toBe('["katak"]');
	});
});
