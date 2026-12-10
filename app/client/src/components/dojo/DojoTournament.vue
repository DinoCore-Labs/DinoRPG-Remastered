<!--
  This file contains code derived from or adapted from:
  Eternaltwin DinoRPG
  Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/staging/ed-ui/src/components/dojo/DojoTournament.vue
  
  Copyright in the original contributions remains with the respective
  authors and contributors.
  
  Modified by DinoRPG Remastered contributors on 2026-08-31.
  See NOTICE.md and the Git history for provenance and modification details.
  
  SPDX-License-Identifier: AGPL-3.0-or-later
-->

<template>
	<TitleHeader :title="$t('pageTitle.dojo')" :header="$t(`dojo.tournaments`)" />
	<div class="tournament-list" v-if="!displayFinal">
		<ul v-for="(row, rowIndex) in groupRows" :key="rowIndex" class="group-row">
			<li v-for="group in row" :key="group" class="group" :class="{ 'my-group': group === myPoolNumber }">
				<RouterLink :to="`/dojo/tournament/${tournamentId}/${group}`">
					{{ $t('dojo.group', { group: ALPHABET[group] }) }}
				</RouterLink>
			</li>
		</ul>
	</div>
	<div class="container">
		<div class="wrapper tournament" v-if="!displayFinal">
			<div class="header">
				<RouterLink v-if="canSeeFinal" :to="`/dojo/tournament/${tournamentId}/16`">
					<DZButton>{{ $t('dojo.seeFinal') }}</DZButton>
				</RouterLink>
				<DZButton @click="viewAll()">{{ $t('dojo.markAsRead') }}</DZButton>
			</div>
			<div class="rounds">
				<template
					v-for="(team, count) in pool"
					:key="`${count}-${team?.fight ?? 'none'}-${team?.isSoon ? 'soon' : team?.show ? 'dinoz' : 'watch'}`"
				>
					<div v-if="!team"></div>
					<div v-else-if="team.isSoon" class="dinoz soon">
						<span class="name">{{ $t('dojo.soon') }}</span>
					</div>
					<Tippy
						v-else-if="!team.show"
						tag="div"
						theme="normal"
						class="dinoz watch"
						@click="goToPage('ShareFight', { archive: team.fight })"
					>
						<span class="name">{{ $t('dojo.watch') }}</span>

						<template #content>
							<h1>
								{{
									(team.leftPlayerName ?? team.player?.name ?? '???') +
									' Vs ' +
									(team.rightPlayerName ?? team.opponent?.name ?? '???')
								}}
							</h1>
							<p>
								{{
									$t('dojo.seeFight', {
										playerA: team.leftPlayerName ?? team.player?.name ?? '???',
										playerB: team.rightPlayerName ?? team.opponent?.name ?? '???'
									})
								}}
							</p>
						</template>
					</Tippy>
					<Tippy
						tag="div"
						theme="normal"
						class="dinoz"
						v-else
						:class="{ me: team.player && team.player.id === userStore.id, lost: !team.won && team.watched }"
						@click="goToPage('ShareFight', { archive: team.fight })"
					>
						<DinozMini
							v-if="team.dinoz"
							:display="team.dinoz.display"
							:width="50"
							:height="50"
							:flip="displayFinal && isFlipped(count)"
							class="dinoz-display"
						/>
						<span class="name" v-if="team.player || team.dinoz">{{ team.player?.name ?? '???' }}</span>

						<template #content>
							<h1>{{ team?.player?.name + ' Vs ' + team?.opponent?.name }}</h1>
							<p>{{ $t('dojo.seeFight', { playerA: team?.player?.name, playerB: team?.opponent?.name }) }}</p>
						</template>
					</Tippy>
				</template>
			</div>
		</div>
		<div class="wrapper final" v-if="displayFinal">
			<div class="header">
				<RouterLink :to="`/dojo/tournament/${tournamentId}/0`">
					<DZButton>{{ $t('common.back') }}</DZButton>
				</RouterLink>
				<DZButton @click="viewAllFinals()">{{ $t('dojo.markAsRead') }}</DZButton>
			</div>
			<div class="rounds">
				<template
					v-for="(team, index) in final"
					:key="`${index}-${team?.fight ?? 'none'}-${team?.isSoon ? 'soon' : team?.show ? 'dinoz' : 'watch'}`"
				>
					<div v-if="!team"></div>
					<div v-else-if="team.isSoon" class="dinoz soon">
						<span class="name">{{ $t('dojo.soon') }}</span>
					</div>
					<Tippy
						v-else-if="!team.show"
						tag="div"
						theme="normal"
						class="dinoz watch"
						@click="goToPage('ShareFight', { archive: team.fight })"
					>
						<span class="name">{{ $t('dojo.watch') }}</span>
						<template #content>
							<h1>
								{{
									(team.leftPlayerName ?? team.player?.name ?? '???') +
									' Vs ' +
									(team.rightPlayerName ?? team.opponent?.name ?? '???')
								}}
							</h1>
							<p>
								{{
									$t('dojo.seeFight', {
										playerA: team.leftPlayerName ?? team.player?.name ?? '???',
										playerB: team.rightPlayerName ?? team.opponent?.name ?? '???'
									})
								}}
							</p>
						</template>
					</Tippy>
					<Tippy
						v-else
						tag="div"
						theme="normal"
						class="dinoz"
						:class="{ me: team.player && team.player.id === userStore.id, lost: !team.won && team.watched }"
						@click="goToPage('ShareFight', { archive: team.fight })"
					>
						<DinozMini
							v-if="team.dinoz"
							:display="team.dinoz.display"
							:width="50"
							:height="50"
							:flip="isFinalFlipped(index)"
							class="dinoz-display"
						/>
						<span class="name" v-if="team.player || team.dinoz">{{ team.player?.name ?? '???' }}</span>

						<template #content>
							<h1>{{ team?.player?.name + ' Vs ' + team?.opponent?.name }}</h1>
							<p>{{ $t('dojo.seeFight', { playerA: team?.player?.name, playerB: team?.opponent?.name }) }}</p>
						</template>
					</Tippy>
				</template>
			</div>
		</div>
	</div>

	<DZDisclaimer help :content="$t('dojo.tournamentInfo')" />
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import TitleHeader from '../utils/TitleHeader.vue';
import { dojoStore } from '../../store/dojoStore.js';
import { userStore } from '../../store/userStore.js';
import DZButton from '../utils/DZButton.vue';
import DZDisclaimer from '../utils/DZDisclaimer.vue';
import DinozMini from '../dinoz/DinozMini.vue';
import { DojoService } from '../../services/dojo.service.ts';
import {
	type DisplayedLeader,
	type PublicTournament,
	TournamentPhase,
	type TournamentTeam
} from '@dinorpg/core/models/dojo/tournament.js';
import { errorHandler } from '../../utils/errorHandler.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

type BracketSlot = DisplayedLeader & {
	leftPlayerName?: string;
	rightPlayerName?: string;
	isSoon?: boolean;
};

export default defineComponent({
	name: 'DojoTournament',
	components: {
		TitleHeader,
		DZButton,
		DZDisclaimer,
		DinozMini
	},
	data() {
		const groupParam = this.$route.params.group;
		const activeGroup = groupParam !== undefined ? Number(groupParam) : 16;
		return {
			dojoStore: dojoStore(),
			userStore: userStore(),
			GROUP_COUNT: 16 as number,
			ALPHABET,
			dinozInFights: [] as BracketSlot[],
			tournament: [] as PublicTournament[],
			final: [] as (BracketSlot | undefined)[],
			pool: [] as (BracketSlot | undefined)[],
			activeGroup,
			displayFinal: activeGroup === 16,
			tournamentId: (this.$route.params.id as string) || undefined
		};
	},
	computed: {
		canSeeFinal(): boolean {
			const current = this.dojoStore.getState;
			if (!current) return false;
			if (current.id !== this.tournamentId) return true;
			return current.phase === TournamentPhase.FINALS || current.phase === TournamentPhase.ENDED;
		},
		myPoolNumber(): number | null {
			const team = this.dojoStore.TournamentTeam;
			if (!team || team.poolNumber === null || team.poolNumber === undefined) {
				return null;
			}
			const teamTournamentId = team.tournamentId ?? this.dojoStore.getState?.id;
			if (teamTournamentId && this.tournamentId && teamTournamentId !== this.tournamentId) {
				return null;
			}
			return team.poolNumber;
		},
		groupRows(): number[][] {
			const total = 16;
			const topCount = Math.floor((total - 1) / 2); // 7 -> la ligne du haut est la plus petite
			const groups = Array.from({ length: total }, (_, i) => i);
			return [groups.slice(0, topCount), groups.slice(topCount)];
		}
	},
	methods: {
		hasRevealedPlayer(slot: BracketSlot | undefined): boolean {
			return Boolean(slot && slot.show && !slot.isSoon && (slot.dinoz !== null || slot.player !== null));
		},
		createSoonSlot(): BracketSlot {
			return {
				dinoz: null,
				fight: '',
				won: false,
				round: 0,
				pool: 0,
				matchNumber: 0,
				watched: false,
				show: false,
				isSoon: true,
				slot: 'left',
				player: null,
				opponent: null
			};
		},
		buildDisplayedLeaders(fights: PublicTournament[]): BracketSlot[] {
			return fights.reduce((acc, fight) => {
				const leftPlayerName = fight.tournamentTeamLeft?.user?.name ?? '???';
				const rightPlayerName = fight.tournamentTeamRight?.user?.name ?? '???';

				const d1: BracketSlot = {
					dinoz: fight.tournamentTeamLeft?.dinoz ?? null,
					player: fight.tournamentTeamLeft?.user ?? null,
					opponent: fight.tournamentTeamRight?.user ?? null,
					leftPlayerName,
					rightPlayerName,
					fight: fight.id,
					won: fight.result,
					round: fight.metadata.round,
					pool: fight.metadata.poolNumber,
					matchNumber: fight.metadata.matchNumber,
					watched: fight.watched,
					show: true,
					slot: 'left'
				};
				const d2: BracketSlot = {
					dinoz: fight.tournamentTeamRight?.dinoz ?? null,
					player: fight.tournamentTeamRight?.user ?? null,
					opponent: fight.tournamentTeamLeft?.user ?? null,
					leftPlayerName,
					rightPlayerName,
					fight: fight.id,
					won: !fight.result,
					round: fight.metadata.round,
					pool: fight.metadata.poolNumber,
					matchNumber: fight.metadata.matchNumber,
					watched: fight.watched,
					show: true,
					slot: 'right'
				};

				acc.push(d1, d2);
				return acc;
			}, [] as BracketSlot[]);
		},
		goToPage(pageName: string, params?: Record<string, string>) {
			if (!params) return;
			this.$router.push({
				name: pageName,
				params
			});
		},
		getPoolIndex(round: number, matchNumber: number, slot: 'left' | 'right'): number {
			const isLeft = slot === 'left' ? 0 : 1;
			if (round === 0) {
				return (matchNumber - 1) * 2 + isLeft;
			}
			if (round === 1) {
				return 4 + (matchNumber - 3) * 2 + isLeft;
			}
			if (round === 2) {
				return 8 + isLeft;
			}
			return -1;
		},
		async showFinal() {
			if (typeof this.tournamentId !== 'string') return;

			const FINALS_STEP_OFFSET = 10;
			this.displayFinal = true;
			try {
				this.tournament = await DojoService.getTournamentFights(this.tournamentId, TournamentPhase.FINALS, 0);

				this.dinozInFights = this.buildDisplayedLeaders(this.tournament);
				this.tournament.sort((a, b) => a.metadata.matchNumber - b.metadata.matchNumber);
				this.tournament.sort((a, b) => a.metadata.round - b.metadata.round);

				this.dinozInFights.sort((d1, d2) => d1.matchNumber - d2.matchNumber);
				this.dinozInFights.sort((d1, d2) => d1.round - d2.round);

				this.dinozInFights.forEach(d => {
					if (d.round >= FINALS_STEP_OFFSET) {
						d.round = d.round - FINALS_STEP_OFFSET;
					}
				});

				this.GROUP_COUNT = 0;
				this.final = Array.from({ length: 63 });

				this.dinozInFights.forEach(d => {
					let idx = -1;
					if (d.round === 0) {
						idx = d.matchNumber * 2 + (d.slot === 'left' ? 0 : 1);
					} else if (d.round === 1) {
						idx = 32 + d.matchNumber * 2 + (d.slot === 'left' ? 0 : 1);
					} else if (d.round === 2) {
						idx = 48 + d.matchNumber * 2 + (d.slot === 'left' ? 0 : 1);
					} else if (d.round === 3) {
						idx = 56 + d.matchNumber * 2 + (d.slot === 'left' ? 0 : 1);
					} else if (d.round === 4) {
						idx = 60 + (d.slot === 'left' ? 0 : 1);
					}
					if (idx >= 0 && idx < 63) {
						this.final[idx] = { ...d, show: true };
					} else {
						console.warn('Dino finale non mappé (round/matchNumber inattendu) :', d);
					}
				});

				const roundOffsets = [
					{ round: 0, count: 16, nextBase: 32, prevBase: 0 },
					{ round: 1, count: 8, nextBase: 48, prevBase: 32 },
					{ round: 2, count: 4, nextBase: 56, prevBase: 48 },
					{ round: 3, count: 2, nextBase: 60, prevBase: 56 },
					{ round: 4, count: 1, nextBase: 62, prevBase: 60 }
				];

				for (const { round, count, nextBase, prevBase } of roundOffsets) {
					for (let m = 0; m < count; m++) {
						const winner = this.dinozInFights.find(d => d.round === round && d.matchNumber === m && d.won);
						const targetIdx = nextBase + m;
						if (winner) {
							if (!this.final[targetIdx]) {
								this.final[targetIdx] = { ...winner, show: winner.watched };
							}
						} else if (!this.final[targetIdx]) {
							const slotA = this.final[prevBase + 2 * m];
							const slotB = this.final[prevBase + 2 * m + 1];
							if (this.hasRevealedPlayer(slotA) || this.hasRevealedPlayer(slotB)) {
								this.final[targetIdx] = this.createSoonSlot();
							}
						}
					}
				}
			} catch (e) {
				errorHandler.handle(e, this.$toast);
			}
		},
		formatDinoz(
			match: PublicTournament,
			team: TournamentTeam | null,
			opponent: TournamentTeam | null
		): DisplayedLeader {
			return {
				dinoz: team?.dinoz ?? null,
				player: team?.user ?? null,
				opponent: opponent?.user ?? null,
				fight: match.id,
				won: true,
				round: match.metadata.round,
				pool: match.metadata.poolNumber,
				matchNumber: match.metadata.matchNumber,
				watched: match.watched,
				show: true,
				slot: 'left'
			};
		},
		isFlipped(index: number) {
			return index % 2 === 1;
		},
		isFinalFlipped(index: number): boolean {
			if (index >= 8 && index <= 15) return true;
			if (index >= 24 && index <= 31) return true;
			if (index >= 36 && index <= 39) return true;
			if (index >= 44 && index <= 47) return true;
			if (index >= 50 && index <= 51) return true;
			if (index >= 54 && index <= 55) return true;
			if (index === 57 || index === 59 || index === 60) return true;

			return false;
		},
		async loadPage() {
			if (typeof this.tournamentId !== 'string') return;

			this.GROUP_COUNT = 16;
			try {
				this.tournament = await DojoService.getTournamentFights(
					this.tournamentId,
					TournamentPhase.POOLS,
					this.activeGroup
				);
				this.pool = Array.from({ length: 12 });
				this.dinozInFights = this.buildDisplayedLeaders(this.tournament);
				this.dinozInFights.sort((d1, d2) => d1.matchNumber - d2.matchNumber);
				this.dinozInFights.sort((d1, d2) => d1.round - d2.round);

				this.dinozInFights.forEach(d => {
					const idx = this.getPoolIndex(d.round, d.matchNumber, d.slot);
					if (idx >= 0) {
						this.pool[idx] = { ...d, show: true };
					}
				});

				// Place qualified winners in dedicated slots at the far right and advance winners/losers
				const match1Winner = this.dinozInFights.find(d => d.round === 0 && d.matchNumber === 1 && d.won);
				if (match1Winner && !this.pool[4]) {
					this.pool[4] = { ...match1Winner, show: match1Winner.watched };
				}
				const match1Loser = this.dinozInFights.find(d => d.round === 0 && d.matchNumber === 1 && !d.won);
				if (match1Loser && (match1Loser.dinoz || match1Loser.player) && !this.pool[6]) {
					this.pool[6] = { ...match1Loser, show: match1Loser.watched, won: true };
				}

				const match2Winner = this.dinozInFights.find(d => d.round === 0 && d.matchNumber === 2 && d.won);
				if (match2Winner && !this.pool[5]) {
					this.pool[5] = { ...match2Winner, show: match2Winner.watched };
				}
				const match2Loser = this.dinozInFights.find(d => d.round === 0 && d.matchNumber === 2 && !d.won);
				if (match2Loser && (match2Loser.dinoz || match2Loser.player) && !this.pool[7]) {
					this.pool[7] = { ...match2Loser, show: match2Loser.watched, won: true };
				}

				// Match 3 winner (2-0) -> index 10
				const match3Winner = this.dinozInFights.find(d => d.round === 1 && d.matchNumber === 3 && d.won);
				if (match3Winner) {
					this.pool[10] = { ...match3Winner, show: match3Winner.watched };
				} else if (this.hasRevealedPlayer(this.pool[4]) || this.hasRevealedPlayer(this.pool[5])) {
					this.pool[10] = this.createSoonSlot();
				}
				const match3Loser = this.dinozInFights.find(d => d.round === 1 && d.matchNumber === 3 && !d.won);
				if (match3Loser && (match3Loser.dinoz || match3Loser.player) && !this.pool[8]) {
					this.pool[8] = { ...match3Loser, show: match3Loser.watched, won: true };
				} else if (!this.pool[8] && this.hasRevealedPlayer(this.pool[4]) && this.hasRevealedPlayer(this.pool[5])) {
					this.pool[8] = this.createSoonSlot();
				}

				const match4Winner = this.dinozInFights.find(d => d.round === 1 && d.matchNumber === 4 && d.won);
				if (match4Winner && !this.pool[9]) {
					this.pool[9] = { ...match4Winner, show: match4Winner.watched };
				} else if (!this.pool[9] && (this.hasRevealedPlayer(this.pool[6]) || this.hasRevealedPlayer(this.pool[7]))) {
					this.pool[9] = this.createSoonSlot();
				}

				// Match 5 winner (2-1) -> index 11
				const match5Winner = this.dinozInFights.find(d => d.round === 2 && d.matchNumber === 5 && d.won);
				if (match5Winner) {
					this.pool[11] = { ...match5Winner, show: match5Winner.watched };
				} else if (this.hasRevealedPlayer(this.pool[8]) || this.hasRevealedPlayer(this.pool[9])) {
					this.pool[11] = this.createSoonSlot();
				}

				this.displayFinal = false;
			} catch (e) {
				errorHandler.handle(e, this.$toast);
			}
		},
		async viewAll() {
			if (typeof this.tournamentId !== 'string') return;

			try {
				await DojoService.viewAllFightFromPool(this.tournamentId, TournamentPhase.POOLS, this.activeGroup);
				this.loadPage();
			} catch (e) {
				errorHandler.handle(e, this.$toast);
			}
		},
		async viewAllFinals() {
			if (typeof this.tournamentId !== 'string') return;

			try {
				await DojoService.viewAllFightFromFinals(this.tournamentId);
				this.showFinal();
			} catch (e) {
				errorHandler.handle(e, this.$toast);
			}
		}
	},
	async mounted() {
		this.tournamentId = this.$route.params.id as string;
		const groupParam = this.$route.params.group;

		this.activeGroup = groupParam !== undefined ? Number(groupParam) : 0;

		if (this.activeGroup === 16) {
			await this.showFinal();
		} else {
			await this.loadPage();
		}
	},
	watch: {
		'$route.params.id': {
			handler(newId) {
				if (newId && newId !== this.tournamentId) {
					this.tournamentId = String(newId);
					if (this.activeGroup === 16) {
						this.showFinal();
					} else {
						this.loadPage();
					}
				}
			}
		},
		'$route.params.group': {
			handler(newGroup) {
				if (newGroup !== undefined) {
					const parsedGroup = Number(newGroup);
					if (parsedGroup !== this.activeGroup) {
						this.activeGroup = parsedGroup;
					}
				}
			}
		},
		activeGroup: {
			handler(newValue, oldValue) {
				if (newValue !== oldValue) {
					if (!this.tournamentId && this.$route.params.id) {
						this.tournamentId = String(this.$route.params.id);
					}
					if (this.activeGroup === 16) {
						this.showFinal();
					} else if (!isNaN(this.activeGroup)) {
						this.loadPage();
					}
				}
			}
		}
	}
});
</script>

<style lang="scss" scoped>
.tournament-list {
	display: flex;
	flex-direction: column;
	align-items: center;
	margin: 6px 0 0;
	padding: 0;

	.group-row {
		display: flex;
		justify-content: center;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.group {
		margin: 0;
		padding: 0;

		a {
			display: block;
			padding: 1px 5px;
			background-color: #bc683c;
			border-right: 1px solid black;
			border-left: 1px solid #d39a65;
			border-top: 1px solid #d39a65;
			border-bottom: 1px solid black;
			color: #fce3bc;
			font-size: 10px;
			text-transform: uppercase;
			text-decoration: none;
			text-shadow: 1px 1px 0 #9a4029;
			cursor: pointer;

			&:hover {
				background-color: #d69e68;
				color: white;
			}
		}

		&.my-group a {
			font-weight: bold;
			color: green;
		}
	}
}

@media (max-width: 505px) {
	.container {
		overflow-x: auto;
		margin: 10px;
	}
}

.wrapper {
	width: 495px;
	height: 531px;
	margin: 10px auto;

	background-repeat: no-repeat;

	.header {
		height: 45px;
		padding-top: 6px;
		box-sizing: border-box;
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 8px;
	}
}
.wrapper.final {
	width: 700px;
	height: 1032px;
}

.wrapper.tournament {
	width: 620px;
	height: 666px;
}

.tournament {
	background-image: url('../../assets/design/dojo/dojo_tournament_bg_poule.webp');
	background-repeat: repeat-y;
	background-size: 100% 100%;

	.rounds {
		position: relative;
		height: 470px;

		.dinoz {
			position: absolute;
			width: 50px;
			height: 50px;
			display: flex;
			justify-content: center;
			align-items: center;
			flex-direction: column-reverse;
			background-image: url('../../assets/design/dojo/dojo_dino_available.webp');
			background-size: cover;
			cursor: pointer;
			z-index: 10;
			border-radius: 4px;

			&.soon {
				cursor: default;
			}

			&.lost {
				filter: grayscale(100%);
			}

			&.me {
				background-image: url('../../assets/design/dojo/dojo_dino_selected.webp');
				background-size: cover;
			}

			.name {
				text-shadow: #000000 0px 0px 5px;
				color: white;
				font-size: 10px;
				white-space: nowrap;
				overflow: hidden;
				text-overflow: ellipsis;
				max-width: 100%;
				padding-bottom: 2px;
				padding-top: 3px;
			}

			/* =========================================================
               WINNER BRACKET 
               ========================================================= */

			// Round 0 - Match 1
			&:nth-child(1) {
				top: 20px;
				left: 80px;
			}
			&:nth-child(2) {
				top: 75px;
				left: 80px;
			}

			// Round 0 - Match 2
			&:nth-child(3) {
				top: 145px;
				left: 80px;
			}
			&:nth-child(4) {
				top: 200px;
				left: 80px;
			}

			// Round 1 - Match 3
			&:nth-child(5) {
				top: 47.5px;
				left: 240px;
			}
			&:nth-child(6) {
				top: 172.5px;
				left: 240px;
			}

			// Qualified N°1
			&:nth-child(11) {
				top: 110px;
				left: 420px;
			}

			/* =========================================================
               LOSER BRACKET 
               ========================================================= */

			// Round 1 - Match 4
			&:nth-child(7) {
				top: 325px;
				left: 130px;
			}
			&:nth-child(8) {
				top: 380px;
				left: 130px;
			}

			// Round 2 - Match 5
			&:nth-child(9) {
				top: 297.5px;
				left: 290px;
			}
			&:nth-child(10) {
				top: 352.5px;
				left: 290px;
			}

			// Qualified N°2
			&:nth-child(12) {
				top: 325px;
				left: 420px;
			}
		}
	}
}

.final {
	background-image: url('../../assets/design/dojo/dojo_tournament_final.webp');
	background-repeat: repeat-y;
	background-size: 100% 100%;

	.rounds {
		position: relative;
		height: 980px;
		width: 620px;

		.dinoz {
			position: absolute;
			width: 50px;
			height: 50px;
			display: flex;
			justify-content: center;
			align-items: center;
			flex-direction: column-reverse;
			background-image: url('../../assets/design/dojo/dojo_dino_available.webp');
			background-size: cover;
			cursor: pointer;
			z-index: 10;
			border-radius: 4px;

			&.soon {
				cursor: default;
			}

			&.lost {
				filter: grayscale(100%);
			}

			&.me {
				background-image: url('../../assets/design/dojo/dojo_dino_selected.webp');
				background-size: cover;
			}

			.name {
				text-shadow: #000000 0px 0px 5px;
				color: white;
				font-size: 10px;
				white-space: nowrap;
				overflow: hidden;
				text-overflow: ellipsis;
				max-width: 100%;
				padding-bottom: 2px;
				padding-top: 3px;
			}

			/* Round 0 */
			&:nth-child(1) {
				top: 488px;
				left: 10px;
			}
			&:nth-child(2) {
				top: 543px;
				left: 10px;
			}

			&:nth-child(3) {
				top: 605px;
				left: 10px;
			}
			&:nth-child(4) {
				top: 660px;
				left: 10px;
			}

			&:nth-child(5) {
				top: 722px;
				left: 10px;
			}
			&:nth-child(6) {
				top: 777px;
				left: 10px;
			}

			&:nth-child(7) {
				top: 839px;
				left: 10px;
			}
			&:nth-child(8) {
				top: 894px;
				left: 10px;
			}

			&:nth-child(9) {
				top: 488px;
				left: 640px;
			}
			&:nth-child(10) {
				top: 543px;
				left: 640px;
			}

			&:nth-child(11) {
				top: 605px;
				left: 640px;
			}
			&:nth-child(12) {
				top: 660px;
				left: 640px;
			}

			&:nth-child(13) {
				top: 722px;
				left: 640px;
			}
			&:nth-child(14) {
				top: 777px;
				left: 640px;
			}

			&:nth-child(15) {
				top: 839px;
				left: 640px;
			}
			&:nth-child(16) {
				top: 894px;
				left: 640px;
			}

			&:nth-child(17) {
				top: 20px;
				left: 10px;
			}
			&:nth-child(18) {
				top: 75px;
				left: 10px;
			}

			&:nth-child(19) {
				top: 137px;
				left: 10px;
			}
			&:nth-child(20) {
				top: 192px;
				left: 10px;
			}

			&:nth-child(21) {
				top: 254px;
				left: 10px;
			}
			&:nth-child(22) {
				top: 309px;
				left: 10px;
			}

			&:nth-child(23) {
				top: 371px;
				left: 10px;
			}
			&:nth-child(24) {
				top: 426px;
				left: 10px;
			}
			&:nth-child(25) {
				top: 20px;
				left: 640px;
			}
			&:nth-child(26) {
				top: 75px;
				left: 640px;
			}

			&:nth-child(27) {
				top: 137px;
				left: 640px;
			}
			&:nth-child(28) {
				top: 192px;
				left: 640px;
			}

			&:nth-child(29) {
				top: 254px;
				left: 640px;
			}
			&:nth-child(30) {
				top: 309px;
				left: 640px;
			}

			&:nth-child(31) {
				top: 371px;
				left: 640px;
			}
			&:nth-child(32) {
				top: 426px;
				left: 640px;
			}

			/* Round 1 */
			&:nth-child(33) {
				top: 515px;
				left: 100px;
			}
			&:nth-child(34) {
				top: 632px;
				left: 100px;
			}
			&:nth-child(35) {
				top: 749px;
				left: 100px;
			}
			&:nth-child(36) {
				top: 866px;
				left: 100px;
			}
			&:nth-child(37) {
				top: 515px;
				left: 550px;
			}
			&:nth-child(38) {
				top: 632px;
				left: 550px;
			}
			&:nth-child(39) {
				top: 749px;
				left: 550px;
			}
			&:nth-child(40) {
				top: 866px;
				left: 550px;
			}

			&:nth-child(41) {
				top: 47px;
				left: 100px;
			}
			&:nth-child(42) {
				top: 164px;
				left: 100px;
			}
			&:nth-child(43) {
				top: 281px;
				left: 100px;
			}
			&:nth-child(44) {
				top: 398px;
				left: 100px;
			}
			&:nth-child(45) {
				top: 47px;
				left: 550px;
			}
			&:nth-child(46) {
				top: 164px;
				left: 550px;
			}
			&:nth-child(47) {
				top: 281px;
				left: 550px;
			}
			&:nth-child(48) {
				top: 398px;
				left: 550px;
			}
			/* Round 2 - 1/4 */
			&:nth-child(49) {
				top: 573px;
				left: 190px;
			}
			&:nth-child(50) {
				top: 807px;
				left: 190px;
			}
			&:nth-child(51) {
				top: 573px;
				left: 460px;
			}
			&:nth-child(52) {
				top: 807px;
				left: 460px;
			}
			&:nth-child(53) {
				top: 105px;
				left: 190px;
			}
			&:nth-child(54) {
				top: 339px;
				left: 190px;
			}
			&:nth-child(55) {
				top: 105px;
				left: 460px;
			}
			&:nth-child(56) {
				top: 339px;
				left: 460px;
			}

			/* Round 3 - 1/2 */
			&:nth-child(57) {
				top: 690px;
				left: 250px;
			}
			&:nth-child(58) {
				top: 690px;
				left: 400px;
			}
			&:nth-child(59) {
				top: 222px;
				left: 250px;
			}
			&:nth-child(60) {
				top: 222px;
				left: 400px;
			}

			/* Round 4 - Final */
			&:nth-child(61) {
				top: 573px;
				left: 325px;
			}
			&:nth-child(62) {
				top: 339px;
				left: 325px;
			}

			/* Final Winner */
			&:nth-child(63) {
				top: 456px;
				left: 325px;
			}
		}
	}
}
</style>
