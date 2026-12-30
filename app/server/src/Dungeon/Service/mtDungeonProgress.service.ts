/**
 * Permanent MT dungeon discoveries shared by all Dinoz
 * belonging to the same player account.
 *
 * Active dungeon sessions remain bound to their party leader.
 */
import { snapshotMtDungeonProgress } from '@dinorpg/core/models/dungeon/dungeon.progress.js';
import {
	isValidMtDungeonSession,
	type MtDungeonSession,
	type MtSessionConfiguration
} from '@dinorpg/core/models/dungeon/dungeon.session.js';

import { Prisma } from '../../../../prisma/index.js';
import { prisma } from '../../prisma.js';
import type { MtSessionIdentity } from './mtDungeonSession.service.js';

function dungeonIdFor(mapId: string): string {
	const match = /^([a-z][a-z0-9]*)_(0|[1-9][0-9]*)$/.exec(mapId);
	if (!match) {
		throw new Error('Invalid MT dungeon stage ID');
	}
	return match[1]!;
}

/**
 * Load permanent account-wide dungeon discoveries,
 * regardless of the current party leader.
 */
export async function loadMtDungeonProgress(identity: MtSessionIdentity, mapId: string): Promise<unknown | null> {
	const dungeonId = dungeonIdFor(mapId);
	const row = await prisma.mtDungeonProgress.findUnique({
		where: {
			userId_dungeonId: {
				userId: identity.userId,
				dungeonId
			}
		},
		select: {
			stageStates: true
		}
	});
	return row?.stageStates ?? null;
}

/**
 * Persist all dungeon discoveries for the player account.
 *
 * Must be called inside the same transaction that
 * removes the active dungeon session.
 */
export async function saveMtDungeonProgress(
	tx: Pick<Prisma.TransactionClient, 'mtDungeonProgress'>,
	identity: MtSessionIdentity,
	run: MtDungeonSession,
	cfg: MtSessionConfiguration
): Promise<void> {
	const dungeonId = dungeonIdFor(run.mapId);
	if (!isValidMtDungeonSession(run, cfg)) {
		throw new Error('Invalid MT run: cannot persist progress');
	}
	const stageStates = snapshotMtDungeonProgress(run) as unknown as Prisma.InputJsonValue;
	await tx.mtDungeonProgress.upsert({
		where: {
			userId_dungeonId: {
				userId: identity.userId,
				dungeonId
			}
		},
		create: {
			userId: identity.userId,
			dungeonId,
			stageStates
		},
		update: {
			stageStates
		}
	});
}
