/**
 * This file contains code derived from or adapted from:
 * Eternaltwin DinoRPG
 * Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/3a73bbc6d751e4916cc5fd2e5f23bc2cfd42fc6d/core/src/models/dinoz/ActionList.mts
 *
 * Copyright in the original contributions remains with the respective
 * authors and contributors.
 *
 * Modified by DinoRPG Remastered contributors from 2026-02-09 through 2026-08-04.
 * See NOTICE.md and the Git history for provenance and modification details.
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { GatherType } from '../enums/GatherType.js';

export enum Action {
	FIGHT = 'fight',
	FOLLOW = 'follow',
	UNFOLLOW = 'unfollow',
	CHANGE_LEADER = 'change_leader',
	DISBAND = 'disband',
	SHOP = 'shop',
	ITINERANTSHOP = 'itinerant_shop',
	LEVEL_UP = 'levelup',
	NPC = 'npc',
	RESURRECT = 'resurrect',
	MISSION = 'mission',
	DIG = 'dig',
	CONCENTRATE = 'concentrate',
	STOP_CONCEN = 'stop_concen',
	ENTER_PORTAL = 'enter_portal',
	MARKET = 'market',
	FISH = 'fish',
	CUEILLE = 'cueille',
	ENERGY = 'energy',
	HUNT = 'hunt',
	SEEK = 'seek',
	ANNIV = 'anniv',
	PARTY = 'party',
	DAILY = 'daily',
	XMAS = 'xmas',
	TICTAC = 'tictac',
	IRMA = 'irma',
	IRMAS = 'irmas',
	ACTION = 'action',
	CONGEL = 'congel',
	STOP_CONGEL = 'stop_congel',
	REST = 'rest',
	STOP_REST = 'stop_rest',
	REINCARNATION = 'reincarnation',
	FB_TOURNAMENT = 'fb_tournament',
	CEF = 'CEF',
	TOWER_ATTACK = 'tower_attack',
	TOWER_DEFEND = 'tower_defend',
	STOP_DEFEND_TOWER = 'stop_defend_tower',
	DEFENDING_DEVOURER = 'defending_devourer',
	BUILD_DOJO = 'build_dojo',
	DUNGEON_ENTER = 'dungeon_enter',
	DUNGEON = 'dungeon',
	CLAN_ACTION = 'clan_action',
	DEMON_SHOP = 'demon_shop'
}

export interface ActionFiche {
	name: Action | GatherType;
	imgName: string;
	confirm?: boolean;
	confirmMessageKey?: string;
	prop?: number | string;
	label?: string;
	special?: boolean;
	forDinoz?: number;
	/**
	 * Phase depuis laquelle reprendre un dialogue.
	 * Utilisé notamment pour les continuations
	 * post-combat.
	 */
	dialogPhaseId?: string;
	clanAction?: {
		clanId: number;
		actionKey: string;
		progress: number;
		total: number;
		percentage: number;
		completed: boolean;
	};
}

export const actionList: Readonly<Record<Action, ActionFiche>> = {
	[Action.FIGHT]: {
		name: Action.FIGHT,
		imgName: 'act_fight'
	},
	[Action.FOLLOW]: {
		name: Action.FOLLOW,
		imgName: 'act_follow'
	},
	[Action.UNFOLLOW]: {
		name: Action.UNFOLLOW,
		imgName: 'act_follow_stop'
	},
	[Action.CHANGE_LEADER]: {
		name: Action.CHANGE_LEADER,
		imgName: 'act_leader'
	},
	[Action.DISBAND]: {
		name: Action.DISBAND,
		imgName: 'act_follow_stop',
		confirm: true
	},
	[Action.SHOP]: {
		name: Action.SHOP,
		imgName: 'act_shop'
	},
	[Action.ITINERANTSHOP]: {
		name: Action.ITINERANTSHOP,
		imgName: 'act_shop'
	},
	[Action.LEVEL_UP]: {
		name: Action.LEVEL_UP,
		imgName: 'act_levelup'
	},
	[Action.NPC]: {
		name: Action.NPC,
		imgName: 'act_talk'
	},
	[Action.RESURRECT]: {
		name: Action.RESURRECT,
		imgName: 'act_resurrect'
	},
	[Action.MISSION]: {
		name: Action.MISSION,
		imgName: 'act_mission'
	},
	[Action.DIG]: {
		name: Action.DIG,
		imgName: 'act_dig',
		confirm: true
	},
	[Action.CONCENTRATE]: {
		name: Action.CONCENTRATE,
		imgName: 'act_default'
	},
	[Action.STOP_CONCEN]: {
		name: Action.STOP_CONCEN,
		imgName: 'act_default',
		confirm: true,
		confirmMessageKey: 'action.confirm.stop_concen'
	},
	[Action.ENTER_PORTAL]: {
		name: Action.ENTER_PORTAL,
		imgName: 'act_default',
		confirm: true,
		confirmMessageKey: 'action.confirm.enter_portal'
	},
	[Action.MARKET]: {
		name: Action.MARKET,
		imgName: 'act_market'
	},
	[Action.FISH]: {
		name: Action.FISH,
		imgName: 'act_fish'
	},
	[Action.CUEILLE]: {
		name: Action.CUEILLE,
		imgName: 'act_cueille'
	},
	[Action.ENERGY]: {
		name: Action.ENERGY,
		imgName: 'act_energy'
	},
	[Action.HUNT]: {
		name: Action.HUNT,
		imgName: 'act_hunt'
	},
	[Action.SEEK]: {
		name: Action.SEEK,
		imgName: 'act_seek'
	},
	[Action.ANNIV]: {
		name: Action.ANNIV,
		imgName: 'act_gather'
	},
	[Action.PARTY]: {
		name: Action.PARTY,
		imgName: 'act_gather'
	},
	[Action.DAILY]: {
		name: Action.DAILY,
		imgName: 'act_gather'
	},
	[Action.XMAS]: {
		name: Action.XMAS,
		imgName: 'act_gather'
	},
	[Action.TICTAC]: {
		name: Action.TICTAC,
		imgName: 'act_gather'
	},
	[Action.IRMA]: {
		name: Action.IRMA,
		imgName: 'act_irma'
	},
	[Action.IRMAS]: {
		name: Action.IRMAS,
		imgName: 'act_irmas'
	},
	[Action.ACTION]: {
		name: Action.ACTION,
		imgName: 'act_action'
	},
	[Action.CONGEL]: {
		name: Action.CONGEL,
		imgName: 'act_congel',
		confirm: true
	},
	[Action.STOP_CONGEL]: {
		name: Action.STOP_CONGEL,
		imgName: 'act_stop_congel',
		confirm: true
	},
	[Action.REST]: {
		name: Action.REST,
		imgName: 'act_rest'
	},
	[Action.STOP_REST]: {
		name: Action.STOP_REST,
		imgName: 'act_stop_rest'
	},
	[Action.REINCARNATION]: {
		name: Action.REINCARNATION,
		imgName: 'act_resurrect'
	},
	[Action.FB_TOURNAMENT]: {
		name: Action.FB_TOURNAMENT,
		imgName: 'act_tournament'
	},
	[Action.CEF]: {
		name: Action.CEF,
		imgName: 'act_train'
	},
	[Action.TOWER_ATTACK]: {
		name: Action.TOWER_ATTACK,
		imgName: 'act_defi',
		confirm: true,
		confirmMessageKey: 'action.confirm.tower_attack'
	},
	[Action.TOWER_DEFEND]: {
		name: Action.TOWER_DEFEND,
		imgName: 'act_castle'
	},
	[Action.STOP_DEFEND_TOWER]: {
		name: Action.STOP_DEFEND_TOWER,
		imgName: 'act_castle_sdefend',
		confirm: true,
		confirmMessageKey: 'action.confirm.stop_defend_tower'
	},
	[Action.DEFENDING_DEVOURER]: {
		name: Action.DEFENDING_DEVOURER,
		imgName: 'act_castle_defend'
	},
	[Action.BUILD_DOJO]: {
		name: Action.BUILD_DOJO,
		imgName: 'act_dojo'
	},
	[Action.DUNGEON_ENTER]: {
		name: Action.DUNGEON_ENTER,
		imgName: 'act_train',
		confirm: true,
		confirmMessageKey: 'action.description.dungeon_enter'
	},
	[Action.DUNGEON]: {
		name: Action.DUNGEON,
		imgName: 'act_train'
	},
	[Action.CLAN_ACTION]: {
		name: Action.CLAN_ACTION,
		imgName: 'act_construct',
		confirm: true,
		confirmMessageKey: 'action.clanAction.confirm'
	},
	[Action.DEMON_SHOP]: {
		name: Action.DEMON_SHOP,
		imgName: 'act_demon_shop'
	}
};
