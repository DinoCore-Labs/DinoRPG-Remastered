/**
 * This file contains code derived from or adapted from:
 * Eternaltwin DinoRPG
 * Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/3a73bbc6d751e4916cc5fd2e5f23bc2cfd42fc6d/core/src/models/fight/FightResult.mts
 *
 * Copyright in the original contributions remains with the respective
 * authors and contributors.
 *
 * Modified by DinoRPG Remastered contributors from 2026-02-09 through 2026-08-04.
 * See NOTICE.md and the Git history for provenance and modification details.
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { DinozStatusId } from '../dinoz/statusList.js';
import { ElementType } from '../enums/ElementType.js';
import { PlaceEnum } from '../enums/PlaceEnum.js';
import { MissionInteractionCompleteResponse } from '../missions/missionInteraction.js';
import { MonsterFiche } from '../monster/monsterFiche.js';
import { Monster } from '../monster/monsterList.js';
import { TrainingCenterProgramKey } from '../trainingCenter/trainingCenter.js';
import { FighterResultFiche } from './detailedFighter.js';
import { FightText } from './fightDialog.js';
import { FighterType } from './fighterType.js';
import { FightStep } from './fightStep.js';
import { EntranceEffect } from './transpiler.js';

export type FightSource = 'normal' | 'dialog' | 'mission' | 'training_center' | 'scenario';

export type FightDialogReturn = {
	dialogId: string;
	phaseId: string;
};

export type FightScenarioReturn = {
	key: string;
	fightKey: string;
	progressed: boolean;
	progression: number;
};

export interface MonsterHuntLootResult {
	lootKey: string;
	nameKey: string;
	icon: string | null;
	points: number;
	count: number;
}

export interface MonsterHuntRewardResult {
	points: number;
	rewards: {
		type: 'ITEM' | 'TREASURE_TICKET' | 'GOLD' | 'DEMON_TICKET' | 'EPIC';
		value: number;
		quantity: number;
	}[];
}

export interface FightResult {
	fighters: FighterRecap[];
	goldEarned: number;
	xpEarned: number;
	levelUp: boolean;
	totalHpLost: number;
	result: boolean;
	history: FightStep[];
	hpLost: {
		id: number;
		hpLost: number;
	}[];
	itemsUsed: {
		id: number;
		itemsUsed: number[];
	}[];
	place: PlaceEnum;
	startText?: FightText;
	endText?: FightText;
	itemWon?: number;
	itemWonQuantity?: number;
	monsterHuntLoot?: MonsterHuntLootResult[];
	monsterHuntRewards?: MonsterHuntRewardResult[];
	statusReward?: DinozStatusId;
	dialogReturn?: FightDialogReturn;
	source?: FightSource;
	/** Server-authored dungeon combat return context. */
	dungeonReturn?: { leaderDinozId: number; mapId: string };
	background?: string;
	trainingProgram?: TrainingCenterProgramKey;
	missionCompletion?: MissionInteractionCompleteResponse | null;
	scenario?: FightScenarioReturn;
	autoReequipped?: { itemId: number; count: number }[];
	missingReequip?: { itemId: number; count: number }[];
	monsterKillCount?: number;
	movementEvent?: {
		key: string;
		text: string;
	};
	bothStand?: boolean;
}

export interface FighterRecap {
	id: number;
	type: FighterType;
	cloneOfType?: FighterType;
	name: string;
	display: string | undefined;
	attacker: boolean;
	maxHp: number;
	startingHp: number;
	energy: number;
	maxEnergy: number;
	energyRecovery: number;
	costume?: MonsterFiche;
	dark?: boolean;
	size?: number;
	entrance?: EntranceEffect;
}

export interface CatchResult {
	dinozId: number;
	monsterId: Monster;
	hp: number;
	id?: number;
}

export type FightStats = {
	// Total starting HP (initial fighters only)
	startingHp: number;
	// Total ending HP (not counting reinforcements)
	endingHp: number;
	// Total HP lost
	hpLost: number;
	// Total HP healed
	hpHealed: number;
	// Total attacks by me
	attacks: number;
	// Total attacks on me
	times_attacked: number;
	// Total multi-hits
	multiHits: number;
	// Total assaults by me
	assaults: number;
	// Total critical hits
	criticalHits: number;
	// Total assaults on me
	times_assaulted: number;
	// Total evasions
	evasions: number;
	// Total counters
	counters: number;
	// Total times poison was applied to an opponent
	poisoned: number;
	// Total damage dealt with poison to an opponent
	poison_damage: number;
	// Total times the Dinoz on the team were poisoned (not counting reinforcements)
	times_poisoned: number;
	// Total damage dealt with burn to opponents
	burn_damage: number;
	// Number of reinforcements called (e.g. clone, korgon, etc.)
	reinforcements: number;
	// Total times (not total duration) an opponent was petrified
	petrified: number;
	elements: Record<
		ElementType,
		{
			// Total damage dealt in one element
			damage_dealt: number;
			// Total number of attacks carried in one element
			attacks: number;
			// Total damage received in one element
			damage_received: number;
			// Total number of times an attack was received
			defenses: number;
		}
	>;
};

export enum FightOutcome {
	// Left side, always a player
	AttackerWin,
	// Right side, can be player or monsters
	DefenderWin,
	// No one, all fighters on both side are dead
	Tie,
	// Fight timed out, rewards and other results depend on the context
	Timeout
}
export interface FightProcessResult {
	// Seed used for the fight
	seed: string;
	// Outcome of the fight
	outcome: FightOutcome;
	// List of attackers
	attackers: FighterResultFiche[];
	// List of defenders
	defenders: FighterResultFiche[];
	// List of catches to update
	catches: CatchResult[];
	// History of the fight
	steps: FightStep[];
	// Stats
	stats: FullFightStats;
	place: PlaceEnum;
	fighters: FighterRecap[];
}

export interface FullFightStats {
	attack: FightStats;
	defense: FightStats;
}
