import type { GameRulesAcceptance } from '@dinorpg/core/models/game/gameRules.js';
import { Reward } from '@dinorpg/core/models/rewards/rewardList.js';
import type { UserStore } from '@dinorpg/core/models/store/userStore.js';
import type { UserData } from '@dinorpg/core/models/user/userData.js';
import type { UserRole } from '@dinorpg/core/models/user/userRole.js';
import { defineStore } from 'pinia';

export const userStore = defineStore('userStore', {
	state: (): UserStore => ({
		id: null,
		name: null,
		role: null as UserRole | null,
		gold: 0,
		treasureTicket: 0,
		demonTicket: 0,
		priest: false,
		shopKeeper: false,
		sortOption: 'default',
		maxDinoz: 0,
		rewards: [],
		discoveredSkills: [],
		clanId: null,
		dojoId: null,
		gameRules: null,
		keepSeedReincarnationCount: 0,
		classicReincarnationCount: 0,
		maxKeepSeedReincarnations: 5
	}),
	getters: {
		isLogged: state => !!state.id,
		getUserName: state => state.name,
		isAdmin: state => state.role === 'ADMIN' || state.role === 'SUPER_ADMIN',
		isModerator: state => state.role === 'MODERATOR' || state.role === 'ADMIN' || state.role === 'SUPER_ADMIN',
		isPriest: (state: UserStore) => state.priest,
		isShopkeeper: (state: UserStore) => state.shopKeeper,
		getSortOption: (state: UserStore) => state.sortOption,
		getRewards: (state: UserStore) => state.rewards,
		getClanId: state => state.clanId,
		hasReward: (state: UserStore) => {
			return (rewardId: number) => state.rewards.includes(rewardId);
		},
		canUseMessaging(): boolean {
			return this.hasReward(Reward.MSG);
		},
		canManageDinozOrder(): boolean {
			return this.hasReward(Reward.PDA);
		},
		canEditProfileDescription(): boolean {
			return this.hasReward(Reward.PLUME);
		},
		hasDiscoveredSkill: state => (skillId: number) => state.discoveredSkills.includes(skillId),
		canAccessSkillsPage: state => state.rewards.includes(Reward.PAC),
		mustAcceptGameRules: state => state.gameRules?.required === true,
		remainingKeepSeedReincarnations: (state: UserStore) =>
			Math.max(0, state.maxKeepSeedReincarnations - state.keepSeedReincarnationCount),
		hasReachedKeepSeedLimit: (state: UserStore) => state.keepSeedReincarnationCount >= state.maxKeepSeedReincarnations
	},
	actions: {
		setUser(data: UserData) {
			this.id = data.id;
			this.name = data.name;
			this.role = data.role;
			this.gold = data.gold;
			this.treasureTicket = data.treasureTicket;
			this.demonTicket = data.demonTicket ?? 0;
			this.maxDinoz = data.maxDinoz;
			this.rewards = data.rewards ?? [];
			this.discoveredSkills = data.discoveredSkills ?? [];
			this.clanId = data.clanId ?? null;
			this.dojoId = data.dojoId ?? null;
			this.gameRules = data.gameRules;
			this.keepSeedReincarnationCount = data.keepSeedReincarnationCount ?? 0;
			this.classicReincarnationCount = data.classicReincarnationCount ?? 0;
			this.maxKeepSeedReincarnations = data.maxKeepSeedReincarnations ?? 5;
		},
		setGold(gold: number) {
			this.gold = gold;
		},
		setTicket(treasureTicket: number) {
			this.treasureTicket = treasureTicket;
		},
		setDemonTicket(demonTicket: number) {
			this.demonTicket = demonTicket;
		},
		setPriest(priest: boolean): void {
			this.priest = priest;
		},
		setShopkeeper(shopKeeper: boolean): void {
			this.shopKeeper = shopKeeper;
		},
		setSortOption(sortOption: string): void {
			this.sortOption = sortOption;
		},
		setRewards(rewards: number[]) {
			this.rewards = [...new Set(rewards)];
		},
		setClanId(clanId: number | null) {
			this.clanId = clanId;
		},
		setDojoId(dojoId: string | null) {
			this.dojoId = dojoId;
		},
		addReward(rewardId: number) {
			if (!this.rewards.includes(rewardId)) {
				this.rewards.push(rewardId);
			}
		},
		addDiscoveredSkills(skillIds: number[]) {
			this.discoveredSkills = [...new Set([...this.discoveredSkills, ...skillIds])];
		},
		unlockReward(rewardId: Reward) {
			if (!this.rewards.includes(rewardId)) {
				this.rewards.push(rewardId);
			}
		},
		setGameRules(gameRules: GameRulesAcceptance) {
			this.gameRules = gameRules;
		},
		incrementKeepSeedReincarnationCount() {
			this.keepSeedReincarnationCount++;
		},
		incrementClassicReincarnationCount() {
			this.classicReincarnationCount++;
		},
		clearUser() {
			this.id = null;
			this.name = null;
			this.role = null;
			this.gold = 0;
			this.treasureTicket = 0;
			this.demonTicket = 0;
			this.priest = false;
			this.shopKeeper = false;
			this.sortOption = 'default';
			this.maxDinoz = 0;
			this.rewards = [];
			this.discoveredSkills = [];
			this.clanId = null;
			this.dojoId = null;
			this.gameRules = null;
			this.keepSeedReincarnationCount = 0;
			this.classicReincarnationCount = 0;
			this.maxKeepSeedReincarnations = 5;
		}
	},
	persist: {
		storage: window.localStorage
	}
});
