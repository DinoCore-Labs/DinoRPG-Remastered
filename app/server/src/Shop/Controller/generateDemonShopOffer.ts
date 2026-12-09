import { DinozRace } from '@dinorpg/core/models/dinoz/dinozRace.js';
import { ElementType } from '@dinorpg/core/models/enums/ElementType.js';
import {
	DEMON_SHOP_INITIAL_LEVEL,
	DEMON_SHOP_LEVEL_UP_COUNT,
	type DemonShopLevelUpStep,
	type ElementQuotas,
	getDemonRaceShopConfig
} from '@dinorpg/core/models/shop/demonShop.js';
import { skillList } from '@dinorpg/core/models/skills/skillList.js';
import { randomUUID } from 'crypto';

import { Prisma } from '../../../../prisma/index.js';
import { GLOBAL } from '../../context.js';
import { generateDinozDisplay } from '../../utils/dinoz/displayDinoz.js';
import { getRandomUpElement } from '../../utils/dinoz/getRandomUpElement.js';
import { getDinozUpChance, getLearnableSkills, getUnlockableSkills } from '../../utils/dinoz/level.mapper.js';
import { applySkillToDinoz } from '../../utils/dinoz/skillParser.js';

const MAX_SEED_SEARCH_ATTEMPTS = 10_000;

export function rollInitialDemonElements(race: DinozRace, seed: string, salt = GLOBAL.config.salt): ElementType[] {
	const elements: ElementType[] = [];
	for (let step = 0; step < DEMON_SHOP_LEVEL_UP_COUNT; step++) {
		const levelSuffix = step === 0 ? '' : String(step);
		const rolled = getRandomUpElement(race.upChance, seed + salt + levelSuffix) as ElementType;
		elements.push(rolled);
	}
	return elements;
}

export function matchesElementQuotas(elements: readonly ElementType[], quotas: Readonly<ElementQuotas>): boolean {
	let fire = 0;
	let wood = 0;
	let water = 0;
	let lightning = 0;
	let air = 0;
	for (const element of elements) {
		switch (element) {
			case ElementType.FIRE:
				fire++;
				break;
			case ElementType.WOOD:
				wood++;
				break;
			case ElementType.WATER:
				water++;
				break;
			case ElementType.LIGHTNING:
				lightning++;
				break;
			case ElementType.AIR:
				air++;
				break;
		}
	}
	return (
		fire === quotas.fire &&
		wood === quotas.wood &&
		water === quotas.water &&
		lightning === quotas.lightning &&
		air === quotas.air
	);
}

function buildShuffledQuotaElements(quotas: Readonly<ElementQuotas>): ElementType[] {
	const elements: ElementType[] = [];
	for (let i = 0; i < quotas.fire; i++) elements.push(ElementType.FIRE);
	for (let i = 0; i < quotas.wood; i++) elements.push(ElementType.WOOD);
	for (let i = 0; i < quotas.water; i++) elements.push(ElementType.WATER);
	for (let i = 0; i < quotas.lightning; i++) elements.push(ElementType.LIGHTNING);
	for (let i = 0; i < quotas.air; i++) elements.push(ElementType.AIR);
	for (let i = elements.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[elements[i], elements[j]] = [elements[j], elements[i]];
	}
	return elements;
}

/**
 * Finds a real UUID seed whose first 9 deterministic level-up rolls via
 * `getRandomUpElement(race.upChance, ...)` match the race's exact historical
 * Demon quotas. This guarantees that reincarnating with `keepSeed` naturally
 * replays the exact same 9 initial element rolls in the exact same order.
 */
export function findSeedMatchingDemonQuotas(
	race: DinozRace,
	quotas: Readonly<ElementQuotas>,
	salt = GLOBAL.config.salt,
	maxAttempts = MAX_SEED_SEARCH_ATTEMPTS
): { seed: string; elements: ElementType[] } {
	for (let attempt = 0; attempt < maxAttempts; attempt++) {
		const candidateSeed = randomUUID();
		const rolled = rollInitialDemonElements(race, candidateSeed, salt);
		if (matchesElementQuotas(rolled, quotas)) {
			return { seed: candidateSeed, elements: rolled };
		}
	}
	return {
		seed: randomUUID(),
		elements: buildShuffledQuotaElements(quotas)
	};
}

function incrementElementStat(
	dinoz: {
		nbrUpFire: number;
		nbrUpWood: number;
		nbrUpWater: number;
		nbrUpLightning: number;
		nbrUpAir: number;
	},
	element: ElementType
): void {
	switch (element) {
		case ElementType.FIRE:
			dinoz.nbrUpFire += 1;
			break;
		case ElementType.WOOD:
			dinoz.nbrUpWood += 1;
			break;
		case ElementType.WATER:
			dinoz.nbrUpWater += 1;
			break;
		case ElementType.LIGHTNING:
			dinoz.nbrUpLightning += 1;
			break;
		case ElementType.AIR:
			dinoz.nbrUpAir += 1;
			break;
	}
}

export function generateDemonShopOfferData(
	userId: string,
	race: DinozRace,
	options?: {
		salt?: string;
		randomFn?: () => number;
	}
): Prisma.UserDemonShopCreateManyInput {
	const salt = options?.salt ?? GLOBAL.config.salt;
	const randomFn = options?.randomFn ?? Math.random;
	const raceConfig = getDemonRaceShopConfig(race.raceId);
	if (!raceConfig) {
		throw new Error(`No Demon Shop configuration found for race ${race.raceId}`);
	}

	const { seed, elements } = findSeedMatchingDemonQuotas(race, raceConfig.initialLevelUpQuotas, salt);

	const baseSkills = Object.values(skillList)
		.filter(skill => skill.raceId?.includes(race.raceId) && skill.isBaseSkill)
		.map(skill => skill.id);

	const virtualDinoz = {
		id: 0,
		raceId: race.raceId,
		maxLife: 100,
		nbrUpFire: race.nbrFire,
		nbrUpWood: race.nbrWood,
		nbrUpWater: race.nbrWater,
		nbrUpLightning: race.nbrLightning,
		nbrUpAir: race.nbrAir,
		status: [] as { statusId: number }[],
		skills: baseSkills.map(skillId => ({ skillId })),
		unlockableSkills: [] as { skillId: number }[]
	};

	const levelUpHistory: DemonShopLevelUpStep[] = [];

	for (let step = 0; step < elements.length; step++) {
		const element = elements[step];
		const newLevel = step + 2;

		const learnable = getLearnableSkills(virtualDinoz, element);
		const unlockable = getUnlockableSkills(virtualDinoz, element);
		const canUnlock = unlockable.length > 0;
		const totalChoices = learnable.length + (canUnlock ? 1 : 0);

		if (totalChoices > 0) {
			const pickedIndex = Math.min(totalChoices - 1, Math.floor(randomFn() * totalChoices));
			if (pickedIndex < learnable.length) {
				const picked = learnable[pickedIndex];
				const skillDetails = Object.values(skillList).find(s => s.id === picked.skillId);

				if (skillDetails?.effects) {
					applySkillToDinoz(skillDetails.effects, virtualDinoz);
				}
				virtualDinoz.skills.push({ skillId: picked.skillId });

				const newlyUnlockable = Object.values(skillList)
					.filter(s => s.unlockedFrom?.includes(picked.skillId))
					.filter(s => s.unlockedFrom?.every(reqId => virtualDinoz.skills.some(ds => ds.skillId === reqId)))
					.filter(s => !s.raceId || s.raceId.includes(race.raceId))
					.filter(s => !virtualDinoz.skills.some(ds => ds.skillId === s.id))
					.filter(s => !virtualDinoz.unlockableSkills.some(us => us.skillId === s.id));

				for (const nextSkill of newlyUnlockable) {
					virtualDinoz.unlockableSkills.push({ skillId: nextSkill.id });
				}

				levelUpHistory.push({
					level: newLevel,
					element,
					kind: 'skill',
					skillId: picked.skillId
				});
			} else {
				const unlockedIds = new Set(unlockable.map(u => u.skillId));
				virtualDinoz.unlockableSkills = virtualDinoz.unlockableSkills.filter(u => !unlockedIds.has(u.skillId));
				levelUpHistory.push({
					level: newLevel,
					element,
					kind: 'unlock'
				});
			}
		}

		incrementElementStat(virtualDinoz, element);
	}

	const allLearnable = getLearnableSkills(virtualDinoz);
	const allUnlockable = getUnlockableSkills(virtualDinoz);
	const nextUpChance = getDinozUpChance(allLearnable, allUnlockable, race);

	const nextUpElementId = getRandomUpElement(nextUpChance, seed + salt + DEMON_SHOP_LEVEL_UP_COUNT);
	const nextUpAltElementId = getRandomUpElement(nextUpChance, seed + salt + DEMON_SHOP_LEVEL_UP_COUNT + 'pdc');

	return {
		userId,
		raceId: race.raceId,
		display: generateDinozDisplay(race, '0', '0', '0'),
		seed,
		level: DEMON_SHOP_INITIAL_LEVEL,
		maxLife: virtualDinoz.maxLife,
		nbrUpFire: virtualDinoz.nbrUpFire,
		nbrUpWood: virtualDinoz.nbrUpWood,
		nbrUpWater: virtualDinoz.nbrUpWater,
		nbrUpLightning: virtualDinoz.nbrUpLightning,
		nbrUpAir: virtualDinoz.nbrUpAir,
		nextUpElementId,
		nextUpAltElementId,
		skills: virtualDinoz.skills.map(s => s.skillId),
		unlockableSkills: virtualDinoz.unlockableSkills.map(u => u.skillId),
		levelUpHistory: levelUpHistory as unknown as Prisma.InputJsonValue
	};
}
