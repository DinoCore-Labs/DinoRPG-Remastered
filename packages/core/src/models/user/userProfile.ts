import { Clan } from '../clan/clan.js';
import { Language } from '../config/language.js';
import { DinozPublicFiche } from '../dinoz/dinozFiche.js';
import { Reward } from '../rewards/rewardList.js';
import { Gender } from './userGender.js';
import { UserStats } from './userStats.js';

/** Maximum size of an uploaded profile image (5 MiB). */
export const AVATAR_MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export interface UserProfile {
	id: string;
	name: string;
	createdAt: Date;
	clan: Pick<Clan, 'id' | 'name'>;
	avatar: string | null; // Base64 depuis le backend
	avatarType: string | null; // ex: "image/webp"
	description: string | null;
	customText: string | null;
	language: Language | null;
	gender: Gender | null;
	age: number | null;
	dinoz: DinozPublicFiche[];
	rewards: Reward[];
	stats: UserStats[];
	completion: number;
	keepSeedReincarnationCount?: number;
	classicReincarnationCount?: number;
	maxKeepSeedReincarnations?: number;
}

export interface UserProfileUpdate {
	description?: string | null;
	language?: Language | null;
	gender?: Gender | null;
	age?: number | null;
}
