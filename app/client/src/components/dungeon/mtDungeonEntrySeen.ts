const ENTRY_STORAGE_KEY_PREFIX = 'dinorpg:mtDungeonEntrySeen';
const EXIT_STORAGE_KEY_PREFIX = 'dinorpg:mtDungeonExitSeen';

function storageKey(prefix: string, playerId?: number | string | null): string {
	return `${prefix}:${playerId ?? 'guest'}`;
}

function readSeenDungeons(prefix: string, playerId?: number | string | null): string[] {
	if (typeof window === 'undefined') return [];
	try {
		const raw = window.localStorage.getItem(storageKey(prefix, playerId));
		if (!raw) return [];
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
	} catch {
		return [];
	}
}

function markSeenDungeon(prefix: string, dungeonId: string, playerId?: number | string | null): void {
	if (!dungeonId || typeof window === 'undefined') return;
	try {
		const seen = readSeenDungeons(prefix, playerId);
		if (seen.includes(dungeonId)) return;
		seen.push(dungeonId);
		window.localStorage.setItem(storageKey(prefix, playerId), JSON.stringify(seen));
	} catch {
		// Ignore storage errors (private browsing / quota exceeded).
	}
}

export function hasSeenMtDungeonEntry(dungeonId: string, playerId?: number | string | null): boolean {
	if (!dungeonId) return false;
	return readSeenDungeons(ENTRY_STORAGE_KEY_PREFIX, playerId).includes(dungeonId);
}

export function markMtDungeonEntrySeen(dungeonId: string, playerId?: number | string | null): void {
	markSeenDungeon(ENTRY_STORAGE_KEY_PREFIX, dungeonId, playerId);
}

export function hasSeenMtDungeonExit(dungeonId: string, playerId?: number | string | null): boolean {
	if (!dungeonId) return false;
	return readSeenDungeons(EXIT_STORAGE_KEY_PREFIX, playerId).includes(dungeonId);
}

export function markMtDungeonExitSeen(dungeonId: string, playerId?: number | string | null): void {
	markSeenDungeon(EXIT_STORAGE_KEY_PREFIX, dungeonId, playerId);
}
