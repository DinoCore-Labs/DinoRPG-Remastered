import { GameRulesAcceptance } from '../game/gameRules.js';
import { type UserRole } from '../user/userRole.js';

export interface UserStore {
	id: string | null;
	name: string | null;
	role: UserRole | null;
	gold: number;
	treasureTicket: number;
	demonTicket: number;
	priest: boolean;
	shopKeeper: boolean;
	sortOption: string;
	maxDinoz: number;
	rewards: number[];
	discoveredSkills: number[];
	clanId: number | null;
	dojoId: string | null;
	gameRules: GameRulesAcceptance | null;
	keepSeedReincarnationCount: number;
	classicReincarnationCount: number;
	maxKeepSeedReincarnations: number;
}
