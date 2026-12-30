import { beforeEach, describe, expect, it } from 'vitest';

import { claimBankSaving, createBankSaving } from '../../src/Bank/Controller/bankSaving.controller.js';
import { prisma } from '../../src/prisma.js';
import { cleanDatabase } from '../helpers/database.js';
import { createTestUser } from '../helpers/factories/user.factory.js';

beforeEach(async () => {
	await cleanDatabase();
});

async function player(gold = 10000) {
	const { id } = await createTestUser();
	await prisma.userWallet.update({ where: { userId_type: { userId: id, type: 'GOLD' } }, data: { amount: gold } });
	return id;
}

async function balance(userId: string) {
	const wallet = await prisma.userWallet.findUniqueOrThrow({ where: { userId_type: { userId, type: 'GOLD' } } });
	return wallet.amount;
}

describe('bank saving atomicity', () => {
	it.each([7, 30])('accepts a single concurrent deposit for the %i-day plan', async durationDays => {
		const userId = await player();
		const attempts = await Promise.allSettled(
			Array.from({ length: 6 }, () => createBankSaving(userId, 1000, durationDays))
		);
		expect(attempts.filter(result => result.status === 'fulfilled')).toHaveLength(1);
		for (const result of attempts) {
			if (result.status === 'rejected') expect(result.reason).toMatchObject({ code: 'bankSavingPlanAlreadyActive' });
		}
		expect(await prisma.bankSaving.findMany({ where: { userId } })).toMatchObject([
			{ durationDays, amount: 1000, claimedAt: null }
		]);
		expect(await balance(userId)).toBe(9000);
	});

	it('allows different durations for the same player and the same duration for another player', async () => {
		const first = await player();
		const second = await player();
		await Promise.all([
			createBankSaving(first, 1000, 7),
			createBankSaving(first, 2000, 30),
			createBankSaving(second, 3000, 7)
		]);
		expect(await balance(first)).toBe(7000);
		expect(await balance(second)).toBe(7000);
		expect(await prisma.bankSaving.count()).toBe(3);
	});

	it('keeps the wallet nonnegative when two durations compete for the same gold', async () => {
		const userId = await player(1000);
		const attempts = await Promise.allSettled([createBankSaving(userId, 1000, 7), createBankSaving(userId, 1000, 30)]);
		expect(attempts.filter(result => result.status === 'rejected')).toMatchObject([
			{ reason: { code: 'notEnoughGold' } }
		]);
		expect(await balance(userId)).toBe(0);
		expect(await prisma.bankSaving.count({ where: { userId } })).toBe(1);
	});

	it('keeps a mature plan active until claimed and pays interest only once before reopening', async () => {
		const userId = await player();
		const { saving } = await createBankSaving(userId, 1000, 7);
		await prisma.bankSaving.update({ where: { id: saving.id }, data: { unlockAt: new Date(Date.now() - 1000) } });
		await expect(createBankSaving(userId, 1000, 7)).rejects.toMatchObject({ code: 'bankSavingPlanAlreadyActive' });
		const claims = await Promise.allSettled([claimBankSaving(userId, saving.id), claimBankSaving(userId, saving.id)]);
		expect(claims.filter(result => result.status === 'rejected')).toMatchObject([
			{ reason: { code: 'bankSavingAlreadyClaimed' } }
		]);
		expect(await balance(userId)).toBe(10100);
		await createBankSaving(userId, 1000, 7);
		expect(await balance(userId)).toBe(9100);
		expect(await prisma.bankSaving.count({ where: { userId, claimedAt: null } })).toBe(1);
	});
});
