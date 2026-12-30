import { beforeEach, describe, expect, it, vi } from 'vitest';

import { loadMtDungeonProgress } from '../../../src/Dungeon/Service/mtDungeonProgress.service.js';

const mocks = vi.hoisted(() => ({
	findUnique: vi.fn()
}));

vi.mock('../../../src/prisma.js', () => ({
	prisma: {
		mtDungeonProgress: {
			findUnique: mocks.findUnique
		}
	}
}));

describe('MT account-wide dungeon progress', () => {
	beforeEach(() => {
		vi.resetAllMocks();
	});

	it('loads the same progress for two leaders of the same account', async () => {
		const stageStates = {
			stepp_0: {
				keys: [true],
				flags: [4, 8, 12],
				fog: [1, 2, 3]
			}
		};
		mocks.findUnique.mockResolvedValue({ stageStates });
		const first = await loadMtDungeonProgress(
			{
				userId: 'player-1',
				leaderDinozId: 43
			},
			'stepp_0'
		);
		const second = await loadMtDungeonProgress(
			{
				userId: 'player-1',
				leaderDinozId: 99
			},
			'stepp_0'
		);
		expect(first).toEqual(stageStates);
		expect(second).toEqual(stageStates);
		expect(mocks.findUnique).toHaveBeenCalledTimes(2);
		for (const [query] of mocks.findUnique.mock.calls) {
			expect(query.where).toEqual({
				userId_dungeonId: {
					userId: 'player-1',
					dungeonId: 'stepp'
				}
			});
		}
	});

	it('uses the same dungeon identity for every stage', async () => {
		mocks.findUnique.mockResolvedValue(null);
		await loadMtDungeonProgress(
			{
				userId: 'player-1',
				leaderDinozId: 43
			},
			'stepp_3'
		);
		expect(mocks.findUnique).toHaveBeenCalledWith({
			where: {
				userId_dungeonId: {
					userId: 'player-1',
					dungeonId: 'stepp'
				}
			},
			select: {
				stageStates: true
			}
		});
	});

	it('keeps progress isolated between player accounts', async () => {
		mocks.findUnique.mockImplementation(async ({ where }) => {
			if (where.userId_dungeonId.userId !== 'player-1') {
				return null;
			}
			return {
				stageStates: {
					stepp_0: {
						keys: [true],
						flags: [12],
						fog: null
					}
				}
			};
		});
		const result = await loadMtDungeonProgress(
			{
				userId: 'player-2',
				leaderDinozId: 99
			},
			'stepp_0'
		);
		expect(result).toBeNull();
	});

	it('returns null when the account never explored the dungeon', async () => {
		mocks.findUnique.mockResolvedValue(null);
		const result = await loadMtDungeonProgress(
			{
				userId: 'player-1',
				leaderDinozId: 43
			},
			'stepp_0'
		);
		expect(result).toBeNull();
	});

	it('rejects invalid dungeon identifiers', async () => {
		await expect(
			loadMtDungeonProgress(
				{
					userId: 'player-1',
					leaderDinozId: 43
				},
				'invalid'
			)
		).rejects.toThrow('Invalid MT dungeon stage ID');
		expect(mocks.findUnique).not.toHaveBeenCalled();
	});
});
