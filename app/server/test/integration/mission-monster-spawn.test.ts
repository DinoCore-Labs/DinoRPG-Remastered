import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import { Monster } from '@dinorpg/core/models/monster/monsterList.js';
import { beforeEach, describe, expect, it } from 'vitest';

import { generateMonsterList } from '../../src/Fight/Service/fight.service.js';
import { cleanDatabase } from '../helpers/database.js';

beforeEach(() => cleanDatabase());

type MissionState = NonNullable<Parameters<typeof generateMonsterList>[0][number]['missions']>[number];

function createMission(missionKey: string, overrides: Partial<MissionState> = {}): MissionState {
	return {
		id: 1,
		missionKey,
		progression: 0,
		tracking: 0,
		isCompleted: false,
		...overrides
	};
}

async function generateEncounter(placeId: PlaceEnum, missions: MissionState[] = []) {
	return generateMonsterList(
		[
			{
				id: 1,
				level: 21,
				placeId,
				missions
			}
		],
		placeId
	);
}

async function containsCoqdur(placeId: PlaceEnum, missions: MissionState[] = []): Promise<boolean> {
	const monsters = await generateEncounter(placeId, missions);

	return monsters.some(monster => monster.id === Monster.COQDUR);
}

describe('Mission monster spawn restrictions', () => {
	describe('Natural Coqdur spawn restrictions', () => {
		it.each([
			PlaceEnum.DINOPLAZA,
			PlaceEnum.CLINIQUE,
			PlaceEnum.CHEMIN_GLAUQUE,
			PlaceEnum.FOSSELAVE,
			PlaceEnum.MARAIS_COLLANT,
			PlaceEnum.CROISEE_DES_NOMADES
		])('does not spawn Coqdurs without a mission at place %s', async place => {
			expect(await containsCoqdur(place)).toBe(false);
		});
	});

	describe('Papy Joe - kilcoq', () => {
		it('forces a Coqdur encounter in Dinoland', async () => {
			const mission = createMission('kilcoq');

			expect(await containsCoqdur(PlaceEnum.DINOVILLE, [mission])).toBe(true);
		});

		it.each([
			PlaceEnum.DINOPLAZA,
			PlaceEnum.CLINIQUE,
			PlaceEnum.CHEMIN_GLAUQUE,
			PlaceEnum.FOSSELAVE,
			PlaceEnum.MARAIS_COLLANT,
			PlaceEnum.CROISEE_DES_NOMADES
		])('does not override the natural spawn zone at place %s', async place => {
			const mission = createMission('kilcoq');

			expect(await containsCoqdur(place, [mission])).toBe(false);
		});
	});

	describe('Anna Tomie - kill2', () => {
		it.each([PlaceEnum.DINOPLAZA, PlaceEnum.CLINIQUE, PlaceEnum.VILLA, PlaceEnum.CINEMA_PARADINO])(
			'forces a Coqdur encounter in Dinowest at place %s',
			async place => {
				const mission = createMission('kill2');

				expect(await containsCoqdur(place, [mission])).toBe(true);
			}
		);

		it.each([PlaceEnum.CHEMIN_GLAUQUE, PlaceEnum.FOSSELAVE, PlaceEnum.MARAIS_COLLANT, PlaceEnum.CROISEE_DES_NOMADES])(
			'does not spawn Coqdurs outside the mission zone at place %s',
			async place => {
				const mission = createMission('kill2');

				expect(await containsCoqdur(place, [mission])).toBe(false);
			}
		);

		it('does not force Coqdurs after reaching the kill count', async () => {
			const mission = createMission('kill2', {
				tracking: 10
			});

			expect(await containsCoqdur(PlaceEnum.DINOPLAZA, [mission])).toBe(false);
		});

		it('does not force Coqdurs while waiting for validation', async () => {
			const mission = createMission('kill2', {
				progression: 1,
				tracking: 10
			});

			expect(await containsCoqdur(PlaceEnum.DINOPLAZA, [mission])).toBe(false);
		});

		it('does not force Coqdurs after mission completion', async () => {
			const mission = createMission('kill2', {
				progression: 2,
				isCompleted: true
			});

			expect(await containsCoqdur(PlaceEnum.DINOPLAZA, [mission])).toBe(false);
		});

		it('supports a mission carried by a group member', async () => {
			const monsters = await generateMonsterList(
				[
					{
						id: 1,
						level: 21,
						placeId: PlaceEnum.DINOPLAZA,
						missions: []
					},
					{
						id: 2,
						level: 21,
						placeId: PlaceEnum.DINOPLAZA,
						missions: [createMission('kill2')]
					}
				],
				PlaceEnum.DINOPLAZA,
				1
			);

			expect(monsters.some(monster => monster.id === Monster.COQDUR)).toBe(true);
		});
	});
});
