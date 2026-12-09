import { DinozFiche } from '../dinoz/dinozFiche.js';
import { GameRulesAcceptance } from '../game/gameRules.js';
import { UserRole } from './userRole.js';

export interface UserData {
	id: string;
	name: string;
	role: UserRole;
	gold: number;
	treasureTicket: number;
	demonTicket: number;
	dinoz: DinozFiche[];
	maxDinoz: number;
	rewards: number[];
	discoveredSkills: number[];
	clanId: number | null;
	dojoId: string | null;
	gameRules: GameRulesAcceptance;
	lastLogin?: Date | string;
	userEventTrackings?: { total: number; daily: number }[];
	keepSeedReincarnationCount: number;
	classicReincarnationCount: number;
	maxKeepSeedReincarnations: number;
}
