import { canStartClinicSurgeryAgain } from '@dinorpg/core/models/clinic/clinicSurgery.js';
import { RuntimeDialog } from '@dinorpg/core/models/dialogs/dialogRuntime.js';
import { GameEvent } from '@dinorpg/core/models/game/gameEvents.js';
import { rewardKeyById } from '@dinorpg/core/models/rewards/rewardsKeyMap.js';
import {
	CLINIC_SURGERY_SCENARIO_KEY,
	CLINIC_SURGERY_SCENARIO_STEPS
} from '@dinorpg/core/models/scenarios/data/clinicSurgeryScenario.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';

import { Prisma, Role } from '../../../../prisma/index.js';
import { getCompletedClanActionKeys } from '../../Clan/Service/completedClanActionKeys.service.js';
import { resetExpiredClinicSurgeryScenario } from '../../Clinic/Service/clinicSurgery.service.js';
import gameConfig from '../../config/game.config.js';
import { getUrmaEdition, getUrmaTrackingKey } from '../../Events/Service/easterUrma.service.js';
import { getStPatrickVisit } from '../../Events/Service/stPatrick.service.js';
import { getActiveGameEvents } from '../../GameEvent/Service/gameEvent.service.js';

type DialogTransaction = Prisma.TransactionClient;

export type DialogScenarioState = {
	updatedAt: Date;
	progression: number;
	tracking: number;
};

export type DialogContext = {
	user: {
		id: string;
		role: Role;
		lang: string;
		gold: number;
		shopKeeper: boolean;
		scenarios: Map<string, DialogScenarioState>;
		items: Map<number, number>;
		allDinozEquippedItemIds: Set<number>;
		allDinozStatusIds: Set<number>;
		ingredients: Map<number, number>;
		effects: Set<string>;
		tags: Set<string>;
		collections: Set<string>;
		userVars: Map<string, number>;
		dinozCount: number;
		stats: Map<string, number>;
	};
	dinoz: {
		id: number;
		userId: string;
		placeId: number;
		level: number;
		life: number;
		maxLife: number;
		statusIds: Set<number>;
		skillIds: Set<number>;
		itemIds: Set<number>;
		currentMissionKey: string | null;
		completedMissionKeys: Set<string>;
		currentMissionProgression: number | null;
	};
	dialog: {
		id: string;
		place: RuntimeDialog['place'];
	};
	world: {
		activeFeatures: Set<string>;
		activeEvents: Set<string>;
		completedClanActionKeys: Set<string>;
	};
	now: Date;
};

type BuildDialogContextParams = {
	userId: string;
	dinozId: number;
	dialog: Pick<RuntimeDialog, 'id' | 'place'>;
	now?: Date;
};

function buildQuantityMap<T>(
	entries: T[],
	getId: (entry: T) => number,
	getQuantity: (entry: T) => number
): Map<number, number> {
	const map = new Map<number, number>();
	for (const entry of entries) {
		map.set(getId(entry), getQuantity(entry));
	}
	return map;
}

function buildNumberSet<T>(entries: T[], getValue: (entry: T) => number): Set<number> {
	const set = new Set<number>();
	for (const entry of entries) {
		set.add(getValue(entry));
	}
	return set;
}

function buildAllDinozEquippedItemSet(
	entries: Array<{
		items: Array<{ itemId: number }>;
	}>
): Set<number> {
	const set = new Set<number>();
	for (const dinoz of entries) {
		for (const item of dinoz.items) {
			set.add(item.itemId);
		}
	}
	return set;
}

function buildEmptyStringSet(): Set<string> {
	return new Set<string>();
}

function buildEmptyNumberMap(): Map<string, number> {
	return new Map<string, number>();
}

function buildRewardKeySet(entries: Array<{ rewardId: number }>): Set<string> {
	const set = new Set<string>();
	for (const entry of entries) {
		const rewardKey = rewardKeyById[entry.rewardId];
		if (rewardKey) {
			set.add(rewardKey);
		}
	}
	return set;
}

export function getScenarioProgress(context: DialogContext, scenarioKey: string): number {
	return context.user.scenarios.get(scenarioKey)?.progression ?? 0;
}

export function getScenarioTracking(context: DialogContext, scenarioKey: string): number {
	return context.user.scenarios.get(scenarioKey)?.tracking ?? 0;
}

export function getUserItemQuantity(context: DialogContext, itemId: number): number {
	return context.user.items.get(itemId) ?? 0;
}

export function getUserIngredientQuantity(context: DialogContext, ingredientId: number): number {
	return context.user.ingredients.get(ingredientId) ?? 0;
}

export function hasDinozStatus(context: DialogContext, statusId: number): boolean {
	return context.dinoz.statusIds.has(statusId);
}

export function hasDinozSkill(context: DialogContext, skillId: number): boolean {
	return context.dinoz.skillIds.has(skillId);
}

function buildAllDinozStatusSet(
	entries: Array<{
		status: Array<{ statusId: number }>;
	}>
): Set<number> {
	const set = new Set<number>();
	for (const dinoz of entries) {
		for (const status of dinoz.status) {
			set.add(status.statusId);
		}
	}
	return set;
}

function buildScenarioMap(
	entries: Array<{
		scenarioKey: string;
		progression: number;
		tracking: number;
		updatedAt: Date;
	}>
): Map<string, DialogScenarioState> {
	const map = new Map<string, DialogScenarioState>();
	for (const entry of entries) {
		map.set(entry.scenarioKey, {
			progression: entry.progression,
			tracking: entry.tracking,
			updatedAt: entry.updatedAt
		});
	}
	return map;
}

function buildStringNumberMap(
	entries: Array<{
		stat: string;
		quantity: number;
	}>
): Map<string, number> {
	const map = new Map<string, number>();
	for (const entry of entries) {
		map.set(entry.stat, entry.quantity);
	}
	return map;
}

function buildStringSet(entries: Array<{ tag: string }>): Set<string> {
	return new Set(entries.map(entry => entry.tag));
}

export async function buildDialogContext(
	tx: DialogTransaction,
	params: BuildDialogContextParams
): Promise<DialogContext> {
	const user = await tx.user.findUnique({
		where: { id: params.userId },
		select: {
			id: true,
			role: true,
			shopKeeper: true,
			profile: {
				select: {
					language: true
				}
			},
			wallets: {
				where: {
					type: 'GOLD'
				},
				select: {
					amount: true
				},
				take: 1
			}
		}
	});
	const userItems = await tx.userItems.findMany({
		where: { userId: params.userId },
		select: {
			itemId: true,
			quantity: true
		}
	});
	const allUserDinoz = await tx.dinoz.findMany({
		where: { userId: params.userId },
		select: {
			items: { select: { itemId: true } },
			status: { select: { statusId: true } }
		}
	});
	const userIngredients = await tx.userIngredients.findMany({
		where: { userId: params.userId },
		select: {
			ingredientId: true,
			quantity: true
		}
	});
	const userRewards = await tx.userRewards.findMany({
		where: { userId: params.userId },
		select: {
			rewardId: true
		}
	});
	const loadUserScenarios = () =>
		tx.userScenario.findMany({
			where: {
				userId: params.userId
			},
			select: {
				scenarioKey: true,
				progression: true,
				tracking: true,
				updatedAt: true
			}
		});
	let userScenarios = await loadUserScenarios();
	const userStats = await tx.userTracking.findMany({
		where: {
			userId: params.userId
		},
		select: {
			stat: true,
			quantity: true
		}
	});
	const userTags = await tx.userTag.findMany({
		where: {
			userId: params.userId
		},
		select: {
			tag: true
		}
	});
	const dinoz = await tx.dinoz.findUnique({
		where: { id: params.dinozId },
		select: {
			id: true,
			userId: true,
			placeId: true,
			level: true,
			life: true,
			maxLife: true,
			status: {
				select: {
					statusId: true
				}
			},
			skills: {
				select: {
					skillId: true
				}
			},
			items: {
				select: {
					itemId: true
				}
			}
		}
	});
	const dinozMissions = await tx.dinozMissions.findMany({
		where: { dinozId: params.dinozId },
		select: {
			missionKey: true,
			progression: true,
			isCompleted: true
		}
	});
	const currentMission = dinozMissions.find(mission => !mission.isCompleted) ?? null;
	const completedMissionKeys = new Set(
		dinozMissions.filter(mission => mission.isCompleted).map(mission => mission.missionKey)
	);
	if (!user) {
		throw new ExpectedError('userNotFound', { params: { userId: params.userId } });
	}
	if (!dinoz) {
		throw new ExpectedError('dinozNotFound', {
			params: {
				dinozId: params.dinozId
			}
		});
	}
	if (dinoz.userId !== params.userId) {
		throw new ExpectedError('dinozDoesNotBelongToUser', {
			params: {
				dinozId: params.dinozId,
				userId: params.userId
			}
		});
	}
	const completedClanActionKeys = await getCompletedClanActionKeys(tx, params.userId);
	const now = params.now ?? new Date();
	const surgeryScenario = userScenarios.find(scenario => scenario.scenarioKey === CLINIC_SURGERY_SCENARIO_KEY);
	if (
		surgeryScenario?.progression === CLINIC_SURGERY_SCENARIO_STEPS.COOLDOWN &&
		canStartClinicSurgeryAgain(surgeryScenario.updatedAt, now)
	) {
		await resetExpiredClinicSurgeryScenario(tx, params.userId, now);
		// Reload the scenarios after the reset.
		userScenarios = await loadUserScenarios();
	}
	const activeEvents = new Set(getActiveGameEvents(now).map(event => event.event));
	const patrick = activeEvents.has(GameEvent.ST_PATRICK) ? getStPatrickVisit(now) : null;
	const claimed =
		patrick &&
		(await tx.userEventTracking.findUnique({
			where: {
				eventId_edition_userId: {
					...patrick.tracking,
					userId: params.userId
				}
			},
			select: {
				id: true
			}
		}));
	const urmaEdition = getUrmaEdition(now);
	const urmaTracking = await tx.userEventTracking.findUnique({
		where: {
			eventId_edition_userId: {
				eventId: getUrmaTrackingKey(urmaEdition),
				edition: urmaEdition,
				userId: params.userId
			}
		},
		select: {
			total: true
		}
	});
	return {
		user: {
			id: user.id,
			role: user.role,
			shopKeeper: user.shopKeeper,
			lang: user.profile?.language ?? 'fr',
			gold: user.wallets[0]?.amount ?? 0,
			scenarios: buildScenarioMap(userScenarios),
			stats: buildStringNumberMap(userStats),
			items: buildQuantityMap(
				userItems,
				entry => entry.itemId,
				entry => entry.quantity
			),
			allDinozEquippedItemIds: buildAllDinozEquippedItemSet(allUserDinoz),
			allDinozStatusIds: buildAllDinozStatusSet(allUserDinoz),
			ingredients: buildQuantityMap(
				userIngredients,
				entry => entry.ingredientId,
				entry => entry.quantity
			),
			effects: buildEmptyStringSet(),
			tags: buildStringSet(userTags),
			collections: buildRewardKeySet(userRewards),
			userVars: new Map([
				...buildStringNumberMap(userStats),
				['paques', urmaTracking?.total ?? 0],
				['stpatrickday', patrick?.day ?? 0],
				['stpatrickclaimed', claimed ? 1 : 0]
			]),
			dinozCount: allUserDinoz.length
		},
		dinoz: {
			id: dinoz.id,
			userId: dinoz.userId,
			placeId: dinoz.placeId,
			level: dinoz.level,
			life: dinoz.life,
			maxLife: dinoz.maxLife,
			statusIds: buildNumberSet(dinoz.status, entry => entry.statusId),
			skillIds: buildNumberSet(dinoz.skills, entry => entry.skillId),
			itemIds: buildNumberSet(dinoz.items, entry => entry.itemId),
			currentMissionKey: currentMission?.missionKey ?? null,
			currentMissionProgression: currentMission?.progression ?? null,
			completedMissionKeys
		},
		dialog: {
			id: params.dialog.id,
			place: params.dialog.place
		},
		world: {
			activeFeatures: new Set(gameConfig.world.activeFeatures),
			activeEvents,
			completedClanActionKeys: new Set(completedClanActionKeys)
		},
		now: now
	};
}
