import { raceList } from '@dinorpg/core/models/dinoz/raceList.js';
import { TournamentPhase } from '@dinorpg/core/models/dojo/tournament.js';
import { ItemType } from '@dinorpg/core/models/enums/ItemType.js';
import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import { RaceEnum } from '@dinorpg/core/models/enums/Race.js';
import { StatTracking } from '@dinorpg/core/models/enums/StatsTracking.js';
import { Item, itemList } from '@dinorpg/core/models/items/itemList.js';
import { Reward } from '@dinorpg/core/models/rewards/rewardList.js';
import {
	calculateDemonTickets,
	DEMON_SHOP_ENABLED_RACES,
	DEMON_SHOP_OFFER_COUNT,
	type DemonShopDinozSummary,
	type DemonShopLevelUpStep,
	type DemonShopOfferFiche,
	type DemonShopResponse,
	type DemonShopReviveResponse,
	type DemonShopSacrificeResponse
} from '@dinorpg/core/models/shop/demonShop.js';
import { skillList } from '@dinorpg/core/models/skills/skillList.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import { getRace } from '@dinorpg/core/utils/dinozUtils.js';

import { DinozState, GameLogType, MoneyType, Prisma } from '../../../../prisma/index.js';
import { getUserMaxDinoz } from '../../Dinoz/Controller/getActiveDinoz.js';
import { safeCreateGameLog } from '../../Gamelog/Controller/gamelog.controller.js';
import { computeUSkillsForUser } from '../../Level/Controller/applySkillEffect.controller.js';
import { prisma } from '../../prisma.js';
import { discoverUserSkillsTx } from '../../Skill/Controller/discoveredUserSkills.controller.js';
import { addDemonTicketTx, removeDemonTicketTx } from '../../User/Controller/money.controller.js';
import { withUserGameplayLock } from '../../utils/database/userGameplayLock.js';
import TournamentManager from '../../utils/tournamentManager.js';
import { generateDemonShopOfferData } from './generateDemonShopOffer.js';

const MAGIC_ITEM_COOLDOWN_HOURS = 119;

const ACTIVE_DINOZ_STATE_FILTER: Prisma.DinozWhereInput = {
	OR: [
		{ state: null },
		{
			state: {
				not: {
					in: [DinozState.frozen, DinozState.sacrificed]
				}
			}
		}
	]
};

function hasMagicItemOnCooldown(items: ReadonlyArray<{ itemId: number; equippedAt: Date }>, nowMs: number): boolean {
	for (const equipped of items) {
		const itemDef = itemList[equipped.itemId as Item];
		if (itemDef?.itemType === ItemType.MAGICAL && itemDef.itemId !== Item.GOLDEN_NAPODINO) {
			const hoursSinceEquip = (nowMs - equipped.equippedAt.getTime()) / (1000 * 60 * 60);
			if (hoursSinceEquip < MAGIC_ITEM_COOLDOWN_HOURS) {
				return true;
			}
		}
	}
	return false;
}

function pickRandomDemonRaces(count: number): RaceEnum[] {
	const pool = [...DEMON_SHOP_ENABLED_RACES];
	for (let i = pool.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[pool[i], pool[j]] = [pool[j], pool[i]];
	}
	const result: RaceEnum[] = [];
	for (let i = 0; i < count; i++) {
		result.push(pool[i % pool.length]);
	}
	return result;
}

function formatDemonOffer(row: {
	id: number;
	raceId: number;
	display: string;
	level: number;
	maxLife: number;
	nbrUpFire: number;
	nbrUpWood: number;
	nbrUpWater: number;
	nbrUpLightning: number;
	nbrUpAir: number;
	skills: number[];
	levelUpHistory: Prisma.JsonValue;
}): DemonShopOfferFiche {
	const race = getRace(row.raceId);
	const racialSkills = Object.values(skillList)
		.filter(skill => skill.raceId?.includes(race.raceId) && skill.isBaseSkill)
		.map(skill => skill.id);
	const history = Array.isArray(row.levelUpHistory) ? (row.levelUpHistory as unknown as DemonShopLevelUpStep[]) : [];
	return {
		id: row.id,
		raceId: row.raceId as RaceEnum,
		display: row.display,
		level: row.level,
		price: race.price,
		maxLife: row.maxLife,
		nbrUpFire: row.nbrUpFire,
		nbrUpWood: row.nbrUpWood,
		nbrUpWater: row.nbrUpWater,
		nbrUpLightning: row.nbrUpLightning,
		nbrUpAir: row.nbrUpAir,
		skills: [...row.skills],
		racialSkills,
		levelUpHistory: history
	};
}

async function assertDemonShopAccessTx(tx: Prisma.TransactionClient, userId: string): Promise<void> {
	const hasDemonReward = await tx.userRewards.findUnique({
		where: {
			rewardId_userId: {
				rewardId: Reward.DEMON,
				userId
			}
		},
		select: { rewardId: true }
	});
	if (!hasDemonReward) {
		throw new ExpectedError('demonShopNotUnlocked', { statusCode: 403 });
	}
	const dinozAtCemetery = await tx.dinoz.findFirst({
		where: {
			userId,
			placeId: PlaceEnum.CIMETIERE,
			...ACTIVE_DINOZ_STATE_FILTER
		},
		select: { id: true }
	});
	if (!dinozAtCemetery) {
		throw new ExpectedError('noDinozAtCemetery', { statusCode: 403 });
	}
}

async function ensureDemonOffersTx(tx: Prisma.TransactionClient, userId: string) {
	const lockedUser = await tx.$queryRaw<Array<{ id: string }>>`
		SELECT "id"
		FROM "User"
		WHERE "id" = ${userId}::uuid
		FOR UPDATE
	`;
	if (lockedUser.length !== 1) {
		throw new ExpectedError('userNotFound', { statusCode: 404 });
	}

	const existing = await tx.userDemonShop.findMany({
		where: { userId },
		orderBy: { id: 'asc' }
	});
	if (existing.length > 0) {
		return existing;
	}

	const selectedRaces = pickRandomDemonRaces(DEMON_SHOP_OFFER_COUNT);
	const rows = selectedRaces.map(raceId => generateDemonShopOfferData(userId, raceList[raceId]));
	await tx.userDemonShop.createMany({ data: rows });

	return tx.userDemonShop.findMany({
		where: { userId },
		orderBy: { id: 'asc' }
	});
}

function getSacrificeBlockedReason(params: {
	activeDinozCount: number;
	hasConcentration: boolean;
	isInDungeon: boolean;
	isDefendingDevourer: boolean;
	isInActiveTournament: boolean;
	hasMagicCooldown: boolean;
}): string | null {
	if (params.activeDinozCount <= 1) return 'cannotSacrificeLastDinoz';
	if (params.hasMagicCooldown) return 'cannotSacrificeMagicItemCooldown';
	if (params.isInDungeon) return 'cannotSacrificeDinozInDungeon';
	if (params.hasConcentration) return 'cannotSacrificeConcentratingDinoz';
	if (params.isDefendingDevourer) return 'cannotSacrificeDefendingDinoz';
	if (params.isInActiveTournament) return 'cannotSacrificeTournamentDinoz';
	return null;
}

export async function getDemonShopData(userId: string): Promise<DemonShopResponse> {
	const currentTournament = await TournamentManager.getCurrentTournamentState(prisma);
	const activeTournamentId =
		currentTournament && currentTournament.phase !== TournamentPhase.ENDED ? currentTournament.id : null;

	return prisma.$transaction(async tx => {
		await assertDemonShopAccessTx(tx, userId);

		const offers = await ensureDemonOffersTx(tx, userId);

		const user = await tx.user.findUnique({
			where: { id: userId },
			select: {
				leader: true,
				messie: true,
				wallets: {
					where: { type: MoneyType.DEMON_TICKET },
					select: { amount: true }
				},
				mtDungeonRuns: {
					select: { leaderDinozId: true }
				},
				dinoz: {
					where: {
						OR: [
							{
								placeId: PlaceEnum.CIMETIERE,
								state: null
							},
							{
								state: DinozState.sacrificed
							}
						]
					},
					orderBy: [{ level: 'desc' }, { id: 'asc' }],
					select: {
						id: true,
						name: true,
						raceId: true,
						display: true,
						level: true,
						state: true,
						leaderId: true,
						nbrUpFire: true,
						nbrUpWood: true,
						nbrUpWater: true,
						nbrUpLightning: true,
						nbrUpAir: true,
						devourerDefendedId: true,
						concentration: { select: { dinozId: true } },
						items: { select: { itemId: true, equippedAt: true } },
						skills: { select: { skillId: true } },
						TournamentTeam: activeTournamentId
							? {
									where: { tournamentId: activeTournamentId },
									select: { id: true }
								}
							: false
					}
				}
			}
		});
		if (!user) {
			throw new ExpectedError('userNotFound', { statusCode: 404 });
		}

		const activeDinozCount = await tx.dinoz.count({
			where: {
				userId,
				...ACTIVE_DINOZ_STATE_FILTER
			}
		});

		const maxDinoz = getUserMaxDinoz(user);
		const demonTickets = user.wallets[0]?.amount ?? 0;
		const activeDungeonLeaderIds = new Set(user.mtDungeonRuns.map(run => run.leaderDinozId));
		const nowMs = Date.now();

		const sacrificeCandidates: DemonShopDinozSummary[] = [];
		const sacrificedDinoz: DemonShopDinozSummary[] = [];

		for (const d of user.dinoz) {
			const tickets = calculateDemonTickets(d.level);
			const baseSummary: DemonShopDinozSummary = {
				id: d.id,
				name: d.name,
				raceId: d.raceId as RaceEnum,
				display: d.display,
				level: d.level,
				nbrUpFire: d.nbrUpFire,
				nbrUpWood: d.nbrUpWood,
				nbrUpWater: d.nbrUpWater,
				nbrUpLightning: d.nbrUpLightning,
				nbrUpAir: d.nbrUpAir,
				skills: d.skills.map(s => s.skillId),
				tickets
			};

			if (d.state === DinozState.sacrificed) {
				sacrificedDinoz.push(baseSummary);
			} else {
				const isInDungeon =
					activeDungeonLeaderIds.has(d.id) || (d.leaderId !== null && activeDungeonLeaderIds.has(d.leaderId));
				const isInActiveTournament = Array.isArray(d.TournamentTeam) && d.TournamentTeam.length > 0;
				const blockedReason = getSacrificeBlockedReason({
					activeDinozCount,
					hasConcentration: d.concentration !== null,
					isInDungeon,
					isDefendingDevourer: d.devourerDefendedId !== null,
					isInActiveTournament,
					hasMagicCooldown: hasMagicItemOnCooldown(d.items, nowMs)
				});
				sacrificeCandidates.push({
					...baseSummary,
					canSacrifice: blockedReason === null,
					blockedReason
				});
			}
		}

		return {
			demonTickets,
			activeDinozCount,
			maxDinoz,
			sacrificeCandidates,
			demonOffers: offers.map(formatDemonOffer),
			sacrificedDinoz
		};
	});
}

export async function sacrificeDinozAtDemonShop(userId: string, dinozId: number): Promise<DemonShopSacrificeResponse> {
	return withUserGameplayLock(userId, async () => {
		const currentTournament = await TournamentManager.getCurrentTournamentState(prisma);
		const activeTournamentId =
			currentTournament && currentTournament.phase !== TournamentPhase.ENDED ? currentTournament.id : null;

		const result = await prisma.$transaction(async tx => {
			await assertDemonShopAccessTx(tx, userId);

			const dinoz = await tx.dinoz.findUnique({
				where: { id: dinozId },
				select: {
					id: true,
					userId: true,
					name: true,
					level: true,
					placeId: true,
					state: true,
					leaderId: true,
					devourerDefendedId: true,
					concentration: { select: { dinozId: true } },
					followers: { select: { id: true } },
					items: { select: { id: true, itemId: true, equippedAt: true } },
					TournamentTeam: activeTournamentId
						? {
								where: { tournamentId: activeTournamentId },
								select: { id: true }
							}
						: false
				}
			});

			if (!dinoz) {
				throw new ExpectedError('dinozNotFound', { statusCode: 404 });
			}
			if (dinoz.userId !== userId) {
				throw new ExpectedError('dinozDoesNotBelongToUser', { statusCode: 403 });
			}
			if (dinoz.placeId !== PlaceEnum.CIMETIERE || dinoz.state !== null) {
				throw new ExpectedError('cannotSacrificeDinoz', { statusCode: 400 });
			}

			const activeDinozCount = await tx.dinoz.count({
				where: {
					userId,
					...ACTIVE_DINOZ_STATE_FILTER
				}
			});

			const dungeonRuns = await tx.mtDungeonRun.findMany({
				where: {
					userId,
					leaderDinozId: {
						in: dinoz.leaderId !== null ? [dinoz.id, dinoz.leaderId] : [dinoz.id]
					}
				},
				select: { id: true }
			});

			const isInActiveTournament = Array.isArray(dinoz.TournamentTeam) && dinoz.TournamentTeam.length > 0;
			const blockedReason = getSacrificeBlockedReason({
				activeDinozCount,
				hasConcentration: dinoz.concentration !== null,
				isInDungeon: dungeonRuns.length > 0,
				isDefendingDevourer: dinoz.devourerDefendedId !== null,
				isInActiveTournament,
				hasMagicCooldown: hasMagicItemOnCooldown(dinoz.items, Date.now())
			});
			if (blockedReason) {
				throw new ExpectedError(blockedReason, { statusCode: 400 });
			}

			// Detach group links cleanly
			if (dinoz.followers.length > 0) {
				await tx.dinoz.updateMany({
					where: { leaderId: dinoz.id },
					data: { leaderId: null }
				});
			}

			// Remove from Dojo team if assigned
			await tx.dojoTeam.deleteMany({
				where: { dinozId: dinoz.id }
			});

			// Return all equipped items back to user inventory
			if (dinoz.items.length > 0) {
				const countsByItemId = new Map<number, number>();
				for (const item of dinoz.items) {
					countsByItemId.set(item.itemId, (countsByItemId.get(item.itemId) ?? 0) + 1);
				}
				for (const [itemId, qty] of countsByItemId.entries()) {
					await tx.userItems.upsert({
						where: { itemId_userId: { itemId, userId } },
						create: { itemId, userId, quantity: qty },
						update: { quantity: { increment: qty } }
					});
				}
				await tx.dinozItems.deleteMany({
					where: { dinozId: dinoz.id }
				});
			}

			// Mark Dinoz as sacrificed
			await tx.dinoz.update({
				where: { id: dinoz.id },
				data: {
					state: DinozState.sacrificed,
					stateTimer: null,
					leaderId: null
				}
			});

			const ticketsGained = calculateDemonTickets(dinoz.level);
			const wallet = await addDemonTicketTx(tx, userId, ticketsGained);

			// Update player ranking
			const ranking = await tx.ranking.findUnique({
				where: { userId },
				select: { id: true, dinozCount: true, points: true }
			});
			if (ranking) {
				const nextCount = Math.max(0, ranking.dinozCount - 1);
				const nextPoints = Math.max(0, ranking.points - dinoz.level);
				await tx.ranking.update({
					where: { id: ranking.id },
					data: {
						dinozCount: nextCount,
						points: nextPoints,
						average: nextCount > 0 ? Math.round(nextPoints / nextCount) : 0
					}
				});
			}

			return {
				dinozId: dinoz.id,
				ticketsGained,
				demonTickets: wallet.amount
			};
		});

		await computeUSkillsForUser(userId);
		return result;
	});
}

export async function buyDemonFromDemonShop(userId: string, offerId: number) {
	return withUserGameplayLock(userId, async () => {
		const result = await prisma.$transaction(async tx => {
			await assertDemonShopAccessTx(tx, userId);

			const offer = await tx.userDemonShop.findUnique({
				where: { id: offerId }
			});
			if (!offer || offer.userId !== userId) {
				throw new ExpectedError('dinozNotFound', { statusCode: 404 });
			}
			if (!DEMON_SHOP_ENABLED_RACES.includes(offer.raceId as RaceEnum)) {
				throw new ExpectedError('dinozNotFound', { statusCode: 400 });
			}

			const race = getRace(offer.raceId);

			// Check active Dinoz capacity inside transaction
			const user = await tx.user.findUnique({
				where: { id: userId },
				select: { leader: true, messie: true }
			});
			if (!user) {
				throw new ExpectedError('userNotFound', { statusCode: 404 });
			}
			const activeDinozCount = await tx.dinoz.count({
				where: {
					userId,
					...ACTIVE_DINOZ_STATE_FILTER
				}
			});
			const maxDinoz = getUserMaxDinoz(user);
			if (activeDinozCount >= maxDinoz) {
				throw new ExpectedError('tooManyActiveDinoz', { statusCode: 400 });
			}

			// Atomic Demon Ticket debit
			const wallet = await removeDemonTicketTx(tx, userId, race.price);

			// Claim offer & refresh ONLY the Demon Shop for this user
			const claimed = await tx.userDemonShop.deleteMany({
				where: { id: offerId, userId }
			});
			if (claimed.count !== 1) {
				throw new ExpectedError('dinozNotFound', { statusCode: 404 });
			}
			await tx.userDemonShop.deleteMany({
				where: { userId }
			});

			const dinozCreated = await tx.dinoz.create({
				data: {
					name: '?',
					canRename: true,
					raceId: offer.raceId,
					display: offer.display,
					seed: offer.seed,
					level: offer.level,
					life: offer.maxLife,
					maxLife: offer.maxLife,
					experience: 0,
					placeId: PlaceEnum.CIMETIERE,
					nbrUpFire: offer.nbrUpFire,
					nbrUpWood: offer.nbrUpWood,
					nbrUpWater: offer.nbrUpWater,
					nbrUpLightning: offer.nbrUpLightning,
					nbrUpAir: offer.nbrUpAir,
					nextUpElementId: offer.nextUpElementId,
					nextUpAltElementId: offer.nextUpAltElementId,
					user: { connect: { id: userId } }
				}
			});

			if (offer.skills.length > 0) {
				await tx.dinozSkills.createMany({
					data: offer.skills.map(skillId => ({
						dinozId: dinozCreated.id,
						skillId,
						state: true
					}))
				});
				await discoverUserSkillsTx(tx, {
					userId,
					skillIds: offer.skills
				});
			}

			if (offer.unlockableSkills.length > 0) {
				await tx.dinozSkillsUnlockable.createMany({
					data: offer.unlockableSkills.map(skillId => ({
						dinozId: dinozCreated.id,
						skillId
					}))
				});
			}

			await tx.userTracking.upsert({
				where: {
					stat_userId: {
						stat: StatTracking.GET_DINOZ,
						userId
					}
				},
				update: { quantity: { increment: 1 } },
				create: { stat: StatTracking.GET_DINOZ, quantity: 1, userId }
			});

			const ranking = await tx.ranking.findUnique({
				where: { userId },
				select: { id: true, dinozCount: true, points: true }
			});
			if (ranking) {
				const nextCount = ranking.dinozCount + 1;
				const nextPoints = ranking.points + offer.level;
				await tx.ranking.update({
					where: { id: ranking.id },
					data: {
						dinozCount: nextCount,
						points: nextPoints,
						average: nextCount > 0 ? Math.round(nextPoints / nextCount) : 0
					}
				});
			}

			return {
				dinozCreated,
				price: race.price,
				demonTickets: wallet.amount
			};
		});

		await computeUSkillsForUser(userId);

		safeCreateGameLog({
			type: GameLogType.CreateDinoz,
			userId,
			dinozId: result.dinozCreated.id,
			dinozNameSnapshot: result.dinozCreated.name,
			metadata: {
				source: 'demon_shop',
				raceId: result.dinozCreated.raceId,
				display: result.dinozCreated.display,
				level: result.dinozCreated.level,
				demonTicketsSpent: result.price
			}
		});

		return result;
	});
}

export async function reviveSacrificedDinoz(userId: string, dinozId: number): Promise<DemonShopReviveResponse> {
	return withUserGameplayLock(userId, async () => {
		const result = await prisma.$transaction(async tx => {
			await assertDemonShopAccessTx(tx, userId);

			const dinoz = await tx.dinoz.findUnique({
				where: { id: dinozId },
				select: {
					id: true,
					userId: true,
					name: true,
					level: true,
					state: true
				}
			});
			if (!dinoz || dinoz.userId !== userId || dinoz.state !== DinozState.sacrificed) {
				throw new ExpectedError('dinozNotFound', { statusCode: 404 });
			}

			const user = await tx.user.findUnique({
				where: { id: userId },
				select: { leader: true, messie: true }
			});
			if (!user) {
				throw new ExpectedError('userNotFound', { statusCode: 404 });
			}
			const activeDinozCount = await tx.dinoz.count({
				where: {
					userId,
					...ACTIVE_DINOZ_STATE_FILTER
				}
			});
			const maxDinoz = getUserMaxDinoz(user);
			if (activeDinozCount >= maxDinoz) {
				throw new ExpectedError('tooManyActiveDinoz', { statusCode: 400 });
			}

			const ticketsSpent = calculateDemonTickets(dinoz.level);
			const wallet = await removeDemonTicketTx(tx, userId, ticketsSpent);

			await tx.dinoz.update({
				where: { id: dinoz.id },
				data: {
					state: null,
					stateTimer: null,
					placeId: PlaceEnum.CIMETIERE
				}
			});

			const ranking = await tx.ranking.findUnique({
				where: { userId },
				select: { id: true, dinozCount: true, points: true }
			});
			if (ranking) {
				const nextCount = ranking.dinozCount + 1;
				const nextPoints = ranking.points + dinoz.level;
				await tx.ranking.update({
					where: { id: ranking.id },
					data: {
						dinozCount: nextCount,
						points: nextPoints,
						average: nextCount > 0 ? Math.round(nextPoints / nextCount) : 0
					}
				});
			}

			return {
				dinozId: dinoz.id,
				dinozName: dinoz.name,
				level: dinoz.level,
				ticketsSpent,
				demonTickets: wallet.amount
			};
		});

		await computeUSkillsForUser(userId);

		safeCreateGameLog({
			type: GameLogType.Revive,
			userId,
			dinozId: result.dinozId,
			dinozNameSnapshot: result.dinozName,
			metadata: {
				source: 'demon_shop',
				level: result.level,
				demonTicketsSpent: result.ticketsSpent
			}
		});

		return {
			dinozId: result.dinozId,
			ticketsSpent: result.ticketsSpent,
			demonTickets: result.demonTickets
		};
	});
}
