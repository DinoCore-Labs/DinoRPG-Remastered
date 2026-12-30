import { ItemType } from '@dinorpg/core/models/enums/ItemType.js';
import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import { FightOutcome, type FightResult } from '@dinorpg/core/models/fight/fightResult.js';
import { Item, itemList } from '@dinorpg/core/models/items/itemList.js';
import { NotificationType } from '@dinorpg/core/models/notif/notifType.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import { calculatePvPxp, getMaxXp } from '@dinorpg/core/utils/dinozUtils.js';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { Prisma } from '../../../../prisma/index.js';
import { calculateFightBetweenPlayers } from '../../Fight/Service/fight.service.js';
import { dischargeDinozScale } from '../../Inventory/Controller/dischargeDinozScale.controller.js';
import { removeItemFromDinoz } from '../../Inventory/Controller/removeItemFromDinoz.controller.js';
import { newNotif } from '../../Notification/Service/notification.service.js';
import { prisma } from '../../prisma.js';
import { calculateXPBonus, isAlive } from '../../utils/dinoz/dinozFiche.mapper.js';
import { STANDARD_PVP_RULES } from '../../utils/fight/fight.mapper.js';

type DevourerParams = {
	id: string;
};

const DEVOURER_PLACES = [PlaceEnum.DEVOREUSE_DE_L_EST, PlaceEnum.DEVOREUSE_DU_NORD, PlaceEnum.DEVOREUSE_DE_L_OUEST];

export async function devourerAttackHandler(req: FastifyRequest<{ Params: DevourerParams }>, reply: FastifyReply) {
	const dinozId = Number(req.params.id);
	const userId = req.user.id;
	const result = await prisma.$transaction(
		async tx => {
			const user = await tx.user.findUnique({
				where: { id: userId }
			});
			if (!user) {
				throw new ExpectedError('userNotFound', {
					params: { userId }
				});
			}
			const team = await tx.dinoz.findMany({
				where: {
					userId,
					OR: [{ id: dinozId }, { leaderId: dinozId }]
				},
				include: {
					items: true,
					skills: {
						where: { state: { equals: true } }
					},
					status: true,
					catches: true,
					user: true
				}
			});
			const leader = team.find(d => d.id === dinozId);
			if (!leader) {
				throw new ExpectedError('dinozNotFound', {
					params: { dinozId }
				});
			}
			if (leader.leaderId) {
				throw new ExpectedError('Only leaders can attack');
			}
			if (!DEVOURER_PLACES.includes(leader.placeId)) {
				throw new ExpectedError('Not on a Devourer place');
			}
			for (const d of team) {
				if (!isAlive(d)) {
					throw new ExpectedError('Dead dinoz in team');
				}
				if (d.state !== null) {
					throw new ExpectedError('Dinoz is busy');
				}
				if (d.placeId !== leader.placeId) {
					throw new ExpectedError('Dinoz not on same place');
				}
				if (!d.fight) {
					throw new ExpectedError('Dinoz does not have an action available');
				}
			}
			const placeId = leader.placeId;
			const currentControl = await tx.devourerControl.findUnique({
				where: { placeId },
				include: {
					dinozs: {
						include: {
							items: true,
							skills: {
								where: { state: { equals: true } }
							},
							status: true,
							catches: true,
							user: true
						}
					}
				}
			});
			// Prevent fighting against your own defending team.
			if (currentControl?.userId === userId) {
				throw new ExpectedError('You already control this devourer');
			}
			const defenders = currentControl?.dinozs.filter(d => d.life > 0) ?? [];
			// Consume exactly one action per attacking Dinoz.
			const spent = await tx.dinoz.updateMany({
				where: {
					userId,
					id: {
						in: team.map(d => d.id)
					},
					fight: true
				},
				data: {
					fight: false
				}
			});
			if (spent.count !== team.length) {
				throw new ExpectedError('Action already used');
			}
			// Transfer ownership of the Devourer.
			const capture = async () => {
				if (currentControl) {
					await tx.devourerControl.delete({
						where: { placeId }
					});
				}
				await tx.devourerControl.create({
					data: {
						placeId,
						userId,
						dinozs: {
							connect: team.map(d => ({
								id: d.id
							}))
						}
					}
				});
			};
			// Consume at most one Devourer attack point.
			if (currentControl && currentControl.dinozs.length > 0) {
				const attack = await tx.user.updateMany({
					where: {
						id: userId,
						devourerAttacksLeft: { gt: 0 }
					},
					data: {
						devourerAttacksLeft: {
							decrement: 1
						}
					}
				});
				if (attack.count !== 1) {
					throw new ExpectedError('No more attacks left');
				}
			}
			// No actual fight means no XP reward.
			if (!currentControl || defenders.length === 0) {
				await capture();
				return {
					success: true,
					fight: null,
					victory: true
				};
			}
			await tx.notification.create({
				data: {
					userId: currentControl.userId,
					type: NotificationType.DEVOURER_ATTACKED,
					content: JSON.stringify({ placeId })
				}
			});
			const fightResult = calculateFightBetweenPlayers(
				STANDARD_PVP_RULES,
				team,
				user.cooker,
				defenders,
				defenders[0]?.user?.cooker ?? false,
				placeId
			);
			const victory = fightResult.outcome === FightOutcome.AttackerWin;
			let xpEarned = 0;
			let levelUp = false;
			// Apply HP losses, XP rewards and equipment consumption
			// to both participating teams.
			for (const attacking of [true, false]) {
				const side = attacking ? team : defenders;
				const opponents = attacking ? defenders : team;
				const fighters = attacking ? fightResult.attackers : fightResult.defenders;
				const won = fightResult.outcome === (attacking ? FightOutcome.AttackerWin : FightOutcome.DefenderWin);
				const averageOpponentLevel = opponents.reduce((sum, d) => sum + d.level, 0) / opponents.length;
				for (const fighter of fighters) {
					const dinoz = side.find(d => d.id === fighter.dinozId);
					if (!dinoz) {
						throw new ExpectedError('Unknown Devourer fighter');
					}
					const maxXp = getMaxXp(dinoz);
					let xp = 0;
					// Only the winning team earns experience.
					if (won && dinoz.experience < maxXp) {
						const baseXp = calculatePvPxp(averageOpponentLevel, dinoz.level);
						xp = calculateXPBonus(dinoz, baseXp, dinoz.user);
					}
					// The response belongs to the attacking player.
					if (attacking && xp > 0) {
						xpEarned += xp;
						if (dinoz.experience + xp >= maxXp) {
							levelUp = true;
						}
					}
					// Persist real HP losses and earned experience.
					if (fighter.hpLost > 0 || xp > 0) {
						await tx.dinoz.update({
							where: {
								id: dinoz.id
							},
							data: {
								life: {
									decrement: fighter.hpLost
								},
								experience: {
									increment: xp
								}
							}
						});
					}
					// Permanent equipment must never be consumed.
					for (const itemUsed of fighter.itemsUsed) {
						const isPermanentItem = itemUsed === Item.GOLDEN_NAPODINO || itemUsed === Item.BAMBOO_FRIEND;
						if (isPermanentItem) {
							continue;
						}
						if (itemUsed === Item.SCALE) {
							await dischargeDinozScale(dinoz.id, tx);
							continue;
						}
						const itemRef = itemList[itemUsed];
						if (itemRef.itemType === ItemType.CLASSIC) {
							await removeItemFromDinoz(dinoz.id, itemUsed, tx);
						}
					}
				}
			}
			// Update Devourer ownership.
			if (victory) {
				await capture();
			} else {
				const anyDefenderAlive = fightResult.defenders.some(fighter => {
					const dinoz = defenders.find(d => d.id === fighter.dinozId);

					return dinoz && dinoz.life - fighter.hpLost > 0;
				});
				if (!anyDefenderAlive) {
					await tx.devourerControl.delete({
						where: { placeId }
					});
				}
			}
			const clientFightResult: FightResult = {
				fighters: fightResult.fighters,
				goldEarned: 0,
				xpEarned,
				levelUp,
				totalHpLost: fightResult.attackers.reduce((acc, fighter) => acc + fighter.hpLost, 0),
				result: victory,
				history: fightResult.steps,
				hpLost: fightResult.attackers.map(f => ({
					id: f.dinozId,
					hpLost: f.hpLost
				})),
				itemsUsed: fightResult.attackers.map(f => ({
					id: f.dinozId,
					itemsUsed: f.itemsUsed.filter(item => item !== Item.GOLDEN_NAPODINO && item !== Item.BAMBOO_FRIEND)
				})),
				place: placeId,
				endText: victory
					? {
							type: 'message',
							text: 'scenarios.devourer.texts.tower_won'
						}
					: undefined
			};
			// Archive the fight inside the same transaction.
			await tx.fightArchive.create({
				data: {
					fighters: JSON.stringify(
						fightResult.fighters.map(f => ({
							id: f.id,
							type: f.type,
							name: f.name,
							display: f.display,
							attacker: f.attacker,
							maxHp: f.maxHp,
							startingHp: f.startingHp,
							energy: f.energy,
							maxEnergy: f.maxEnergy,
							energyRecovery: f.energyRecovery,
							dark: f.dark,
							size: f.size,
							entrance: f.entrance
						}))
					),
					steps: JSON.stringify(fightResult.steps),
					seed: fightResult.seed,
					result: victory,
					user: {
						connect: { id: userId }
					},
					leftUser: {
						connect: { id: userId }
					},
					rightUser: {
						connect: {
							id: currentControl.userId
						}
					},
					devourerPlaceId: placeId
				}
			});
			return {
				success: true,
				fight: clientFightResult,
				victory
			};
		},
		{
			isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
			maxWait: 5_000,
			timeout: 30_000
		}
	);
	return reply.send(result);
}

export async function devourerDefendStopHandler(req: FastifyRequest<{ Params: DevourerParams }>, reply: FastifyReply) {
	const dinozId = Number(req.params.id);
	const userId = req.user.id;
	const dinoz = await prisma.dinoz.findUnique({ where: { id: dinozId } });
	if (!dinoz || dinoz.userId !== userId) {
		throw new ExpectedError('dinozNotFound', {
			params: {
				dinozId
			}
		});
	}
	if (dinoz.leaderId) throw new ExpectedError('Only leaders can stop defend');
	const placeId = dinoz.placeId;
	if (!DEVOURER_PLACES.includes(placeId)) throw new ExpectedError('Not on a Devourer place');
	const currentControl = await prisma.devourerControl.findUnique({ where: { placeId } });
	if (!currentControl || currentControl.userId !== userId) {
		throw new ExpectedError('You do not control this devourer');
	}
	await prisma.devourerControl.delete({ where: { placeId } });
	return reply.send({ success: true });
}

export async function devourerGetDefendersHandler(
	req: FastifyRequest<{ Params: { placeId: string } }>,
	reply: FastifyReply
) {
	const placeId = Number(req.params.placeId);
	if (!DEVOURER_PLACES.includes(placeId)) throw new ExpectedError('Not on a Devourer place');

	const currentControl = await prisma.devourerControl.findUnique({
		where: { placeId },
		include: {
			user: {
				select: { id: true, name: true, clan: { select: { name: true } } }
			},
			dinozs: {
				select: {
					id: true,
					name: true,
					level: true,
					raceId: true,
					display: true,
					life: true
				}
			}
		}
	});

	const user = await prisma.user.findUnique({
		where: { id: req.user.id },
		select: { devourerAttacksLeft: true }
	});

	if (!currentControl) return reply.send({ defenders: null, attacksLeft: user?.devourerAttacksLeft || 0 });

	return reply.send({
		defenders: {
			userId: currentControl.user.id,
			username: currentControl.user.name,
			clanName: currentControl.user.clan?.name || null,
			dinozs: currentControl.dinozs
				.filter(d => d.life > 0)
				.map(d => ({
					id: d.id,
					name: d.name,
					level: d.level,
					type: d.raceId,
					apparence: d.display
				}))
		},
		attacksLeft: user?.devourerAttacksLeft || 0
	});
}

export async function devourerGetHistoryHandler(
	req: FastifyRequest<{ Params: { placeId: string }; Querystring: { page?: string } }>,
	reply: FastifyReply
) {
	const placeId = Number(req.params.placeId);
	const page = Number(req.query.page || 1);
	if (!DEVOURER_PLACES.includes(placeId)) throw new ExpectedError('Not on a Devourer place');

	const total = await prisma.fightArchive.count({ where: { devourerPlaceId: placeId } });
	const archive = await prisma.fightArchive.findMany({
		take: 10,
		skip: 10 * page - 10,
		where: { devourerPlaceId: placeId },
		select: {
			id: true,
			createdDate: true,
			result: true,
			leftUser: { select: { id: true, name: true } },
			rightUser: { select: { id: true, name: true } }
		},
		orderBy: { createdDate: 'desc' }
	});

	return reply.send({
		fights: archive,
		total
	});
}
