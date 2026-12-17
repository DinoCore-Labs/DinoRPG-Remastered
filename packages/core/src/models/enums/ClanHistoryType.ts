/**
 * This file contains code derived from or adapted from:
 * Eternaltwin DinoRPG
 * Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/3a73bbc6d751e4916cc5fd2e5f23bc2cfd42fc6d/core/src/models/enums/ClanHistoryType.mts
 *
 * Copyright in the original contributions remains with the respective
 * authors and contributors.
 *
 * Modified by DinoRPG Remastered contributors from 2026-06-13 through 2026-12-17.
 * See NOTICE.md and the Git history for provenance and modification details.
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
export enum ClanHistoryType {
	CLAN_CREATED = 'CLAN_CREATED',
	PLAYER_JOIN = 'PLAYER_JOIN',
	PLAYER_LEAVE = 'PLAYER_LEAVE',
	PLAYER_EXCLUSION = 'PLAYER_EXCLUSION',
	NEW_LEADER = 'NEW_LEADER',
	NEW_NAME = 'NEW_NAME',
	TREASURE_DISTRIBUTION = 'TREASURE_DISTRIBUTION',
	TREASURE_REQUEST_REFUSED = 'TREASURE_REQUEST_REFUSED'
}
