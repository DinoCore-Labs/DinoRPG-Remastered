import { MissionGroupKey } from '../missions/missionKey.js';
import { MonsterFiche } from '../monster/monsterFiche.js';

export type DialogSpecial =
	| { type: 'none' }
	| { type: 'fight'; monsters: string[]; friends: string[]; background?: string }
	| { type: 'fightGroup'; monsters: string[]; friends: string[]; background?: string }
	| { type: 'missions'; group: MissionGroupKey }
	| { type: 'useItem'; itemId: number; count: number }
	| { type: 'useIngredient'; ingredientId: number; count: number }
	| { type: 'useGold'; amount: number }
	| { type: 'startFight'; fightId: MonsterFiche[] }
	| { type: 'buyUrmaEggs'; count: 1 | 10 }
	| { type: 'stPatrickGift' }
	| { type: 'popup' }
	| { type: 'status'; status: string };
