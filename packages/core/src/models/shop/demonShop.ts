import { ElementType } from '../enums/ElementType.js';
import { RaceEnum } from '../enums/Race.js';
import { Reward } from '../rewards/rewardList.js';

export const DEMON_SHOP_OFFER_COUNT = 3;
export const DEMON_SHOP_INITIAL_LEVEL = 10;
export const DEMON_SHOP_LEVEL_UP_COUNT = DEMON_SHOP_INITIAL_LEVEL - 1;

export interface ElementQuotas {
	fire: number;
	wood: number;
	water: number;
	lightning: number;
	air: number;
}

export interface DemonRaceShopConfig {
	readonly raceId: RaceEnum;
	readonly enabled: boolean;
	readonly requiredReward?: Reward;
	/** Exact number of element level-ups across levels 2..10 (sum === 9). */
	readonly initialLevelUpQuotas: Readonly<ElementQuotas>;
}

/**
 * Historical Demon Dinoz configurations (levels 2..10 element quotas).
 *
 * Only the 4 base Demon races (Winks, Pigmou, Gorilloz, Wanwan) are currently
 * enabled in the Demon Shop. The 3 Belius races (Moueffe, Planaille, Kabuki)
 * are already documented here with their quotas for when Belius is released.
 */
export const DEMON_SHOP_RACE_CONFIGS: readonly DemonRaceShopConfig[] = Object.freeze([
	{
		raceId: RaceEnum.WINKS_DEMON,
		enabled: true,
		initialLevelUpQuotas: Object.freeze({ fire: 0, wood: 1, water: 4, lightning: 3, air: 1 })
	},
	{
		raceId: RaceEnum.PIGMOU_DEMON,
		enabled: true,
		initialLevelUpQuotas: Object.freeze({ fire: 5, wood: 1, water: 2, lightning: 1, air: 0 })
	},
	{
		raceId: RaceEnum.GORILLOZ_DEMON,
		enabled: true,
		initialLevelUpQuotas: Object.freeze({ fire: 1, wood: 6, water: 1, lightning: 1, air: 0 })
	},
	{
		raceId: RaceEnum.WANWAN_DEMON,
		enabled: true,
		initialLevelUpQuotas: Object.freeze({ fire: 1, wood: 2, water: 1, lightning: 4, air: 1 })
	},
	{
		raceId: RaceEnum.MOUEFFE_DEMON,
		enabled: false,
		requiredReward: Reward.BELIUS,
		initialLevelUpQuotas: Object.freeze({ fire: 4, wood: 2, water: 1, lightning: 1, air: 1 })
	},
	{
		raceId: RaceEnum.PLANAILLE_DEMON,
		enabled: false,
		requiredReward: Reward.BELIUS,
		initialLevelUpQuotas: Object.freeze({ fire: 1, wood: 1, water: 0, lightning: 5, air: 2 })
	},
	{
		raceId: RaceEnum.KABUKI_DEMON,
		enabled: false,
		requiredReward: Reward.BELIUS,
		initialLevelUpQuotas: Object.freeze({ fire: 1, wood: 0, water: 3, lightning: 1, air: 4 })
	}
]);

export const DEMON_SHOP_ENABLED_RACES: readonly RaceEnum[] = Object.freeze(
	DEMON_SHOP_RACE_CONFIGS.filter(config => config.enabled).map(config => config.raceId)
);

export function getDemonRaceShopConfig(raceId: RaceEnum): DemonRaceShopConfig | undefined {
	return DEMON_SHOP_RACE_CONFIGS.find(config => config.raceId === raceId);
}

/**
 * Continuous exponential formula for Demon Tickets gained on sacrifice
 * (and required to revive a sacrificed Dinoz).
 *
 * Fitted on historical DinoRPG levels 1..70 (e.g. L1=1, L50=608, L60=1320, L70=2842)
 * and extrapolates smoothly to levels 71..80+ (e.g. L75=4164, L80=6097).
 */
export function calculateDemonTickets(level: number): number {
	if (!Number.isInteger(level) || level < 1) {
		throw new Error(`Invalid Dinoz level for demon ticket calculation: ${level}`);
	}
	return Math.max(1, Math.round(14.0654 * Math.pow(1.0789, level) - 0.0915 * level - 14.6107));
}

export interface DemonShopLevelUpStep {
	level: number;
	element: ElementType;
	kind: 'skill' | 'unlock';
	skillId?: number;
}

export interface DemonShopOfferFiche {
	id: number;
	raceId: RaceEnum;
	display: string;
	level: number;
	price: number;
	maxLife: number;
	nbrUpFire: number;
	nbrUpWood: number;
	nbrUpWater: number;
	nbrUpLightning: number;
	nbrUpAir: number;
	skills: number[];
	racialSkills: number[];
	levelUpHistory: DemonShopLevelUpStep[];
}

export interface DemonShopDinozSummary {
	id: number;
	name: string;
	raceId: RaceEnum;
	display: string;
	level: number;
	nbrUpFire: number;
	nbrUpWood: number;
	nbrUpWater: number;
	nbrUpLightning: number;
	nbrUpAir: number;
	skills: number[];
	tickets: number;
	canSacrifice?: boolean;
	blockedReason?: string | null;
}

export interface DemonShopResponse {
	demonTickets: number;
	activeDinozCount: number;
	maxDinoz: number;
	sacrificeCandidates: DemonShopDinozSummary[];
	demonOffers: DemonShopOfferFiche[];
	sacrificedDinoz: DemonShopDinozSummary[];
}

export interface DemonShopSacrificeResponse {
	dinozId: number;
	ticketsGained: number;
	demonTickets: number;
}

export interface DemonShopReviveResponse {
	dinozId: number;
	ticketsSpent: number;
	demonTickets: number;
}
