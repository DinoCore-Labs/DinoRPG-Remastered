import { AsyncLocalStorage } from 'node:async_hooks';

import type { Prisma } from '../../prisma/index.js';
import { prisma } from './prisma.js';

type AfterCommit = () => Promise<unknown>;
const pendingEffects = new AsyncLocalStorage<AfterCommit[]>();

// Only best-effort effects (logs, notifications) are deferred. Database writes use tx explicitly.
export function deferUntilCommit(effect: AfterCommit): boolean {
	const queue = pendingEffects.getStore();
	if (!queue) return false;
	queue.push(effect);
	return true;
}

export function joinTransaction<T>(
	tx: Prisma.TransactionClient | undefined,
	work: (db: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
	return tx ? work(tx) : prisma.$transaction(work);
}

export async function withCommitEffects<T>(work: () => Promise<T>, onError: (error: unknown) => void): Promise<T> {
	const effects: AfterCommit[] = [];
	const result = await pendingEffects.run(effects, work);
	for (const effect of effects) {
		void Promise.resolve().then(effect).catch(onError);
	}
	return result;
}
