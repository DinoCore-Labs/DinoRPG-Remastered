import { monsterByKey } from '@dinorpg/core/models/monster/monsterKeyMap.js';

// Preserve XML order for the coordinate-based draw in both the view and the fight.
export function guardianRoster(keys: readonly string[]): string[] {
	return keys.filter(key => key !== 'any' && Object.hasOwn(monsterByKey, key));
}

export function includeGuardian<T extends { id: unknown; level: number }>(party: T[], guardian: T): T[] {
	if (!party.length) return [guardian];
	if (party.some(monster => monster.id === guardian.id)) return party;

	// Keep the generated count and minimise the change in total monster levels.
	const closest = party.reduce((best, monster) =>
		Math.abs(monster.level - guardian.level) < Math.abs(best.level - guardian.level) ? monster : best
	);
	const index = party.indexOf(closest);
	return party.map((monster, i) => (i === index ? guardian : monster));
}
