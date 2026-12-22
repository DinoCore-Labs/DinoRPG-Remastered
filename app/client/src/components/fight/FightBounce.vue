<!--
  This file contains code derived from or adapted from:
  Eternaltwin DinoRPG
  Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/3a73bbc6d751e4916cc5fd2e5f23bc2cfd42fc6d/ed-ui/src/components/fight/FightBounce.vue
  
  Copyright in the original contributions remains with the respective
  authors and contributors.
  
  Modified by DinoRPG Remastered contributors from 2026-02-09 through 2026-05-18.
  See NOTICE.md and the Git history for provenance and modification details.
  
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<Transition name="bounce">
		<div class="wrapper">
			<div class="debrief">
				<p
					:class="{ 'fight-history': true, 'drpg-scrollbar': true, visible: displayFightHistory }"
					v-html="fightHistory"
				/>
				<div class="debrief-stats">
					<img
						v-if="fight.result"
						:src="getImgURL('design/fight', `large_fight_win`)"
						alt="win"
						v-tippy="{
							content: formatContent($t(`fight.win`)),
							theme: 'small'
						}"
					/>
					<img
						v-else
						:src="getImgURL('design/fight', `large_fight_lose`)"
						alt="lose"
						v-tippy="{
							content: formatContent($t(`fight.lose`)),
							theme: 'small'
						}"
					/>
					<div class="result">
						<span class="text">{{ $t(`fight.life`) }}</span>
						<img :src="getImgURL('icons', `small_pv`)" />
						<span class="data">{{ fight.totalHpLost }}</span>
					</div>
					<div class="result">
						<span class="text">{{ $t(`fight.experience`) }}</span>
						<img :src="getImgURL('icons', `small_xp`)" />
						<span class="data">
							{{ fight.xpEarned }}
							<img
								v-if="fight.levelUp"
								:src="getImgURL('icons', `small_lup`)"
								alt="lup"
								v-tippy="{
									content: formatContent($t(`fight.lvlup`)),
									theme: 'small'
								}"
							/>
						</span>
					</div>
					<div class="result">
						<span class="text">{{ $t(`fight.gold`) }}</span>
						<img :src="getImgURL('icons', `small_gold`)" />
						<span class="data">
							{{ fight.goldEarned }}
						</span>
					</div>
					<div class="resultItem">
						<img v-if="!resultItemImgSrc" :src="getImgURL('design/fight', 'large_empty')" alt="empty" />
						<!-- Objet classique -->
						<div
							v-else-if="wonItemImgSrc"
							class="result"
							style="display: flex; justify-content: center; align-items: center; gap: 2px"
						>
							<span
								v-if="fight.itemWonQuantity && fight.itemWonQuantity > 1"
								class="data"
								style="font-size: 16px; margin: 0; padding: 0"
							>
								{{ fight.itemWonQuantity }} x
							</span>
							<Tippy
								theme="small"
								tag="img"
								:src="wonItemImgSrc"
								:alt="wonItem!.name"
								style="width: 25px; height: 25px; margin: 0"
							>
								<template #content>
									<p v-html="formatContent($t(`fight.event.${wonItem!.name}`))" />
								</template>
							</Tippy>
						</div>
						<!-- Objet virtuel Monster Hunt -->
						<div
							v-else-if="monsterHuntLoot && monsterHuntLootImgSrc"
							class="result"
							style="display: flex; justify-content: center; align-items: center; gap: 2px"
						>
							<span v-if="monsterHuntLoot.count > 1" class="data" style="font-size: 16px; margin: 0; padding: 0">
								{{ monsterHuntLoot.count }} x
							</span>
							<Tippy
								theme="small"
								tag="img"
								:src="monsterHuntLootImgSrc"
								:alt="$t(monsterHuntLoot.nameKey)"
								style="width: 30px; height: 30px; margin: 0"
							>
								<template #content>
									<strong>
										{{ $t(monsterHuntLoot.nameKey) }}
									</strong>
									<br />
									{{
										$t('fight.monsterHunt.points', {
											points: monsterHuntLoot.points * monsterHuntLoot.count
										})
									}}
								</template>
							</Tippy>
						</div>
					</div>
				</div>
			</div>
			<DZButton class="fight-continue-btn" :disabled="loadingContinue" @click="returnToDinoz()">{{
				$t(`button.continue`)
			}}</DZButton>
			<DZButton v-if="canShowAnimation" @click="showAnimation()">
				{{ $t('fight.showAnimation') }}
			</DZButton>
			<DZButton @click="toggleFightHistory()">{{
				$t(`fight.history.${displayFightHistory ? 'hide' : 'display'}`)
			}}</DZButton>
		</div>
	</Transition>
</template>

<script lang="ts">
import axios from 'axios';
import { defineComponent, type PropType } from 'vue';
import DZButton from '../utils/DZButton.vue';
import type { FightResult } from '@dinorpg/core/models/fight/fightResult.js';
import { itemList } from '@dinorpg/core/models/items/itemList.js';
import translateFightStep from '../../fight/translateFightStep.js';
import { dinozStore } from '../../store/dinozStore.js';
import { MtDungeonService } from '../../services/mtDungeon.service.js';
import { getItemFiche } from '@dinorpg/core/models/items/getItemFiche.js';
import type { ItemFiche } from '@dinorpg/core/models/items/itemFiche.js';

export default defineComponent({
	name: 'FightBounce',
	computed: {
		itemList() {
			return itemList;
		},
		wonItem(): ItemFiche | null {
			return getItemFiche(this.fight.itemWon) ?? null;
		},
		wonItemImgKey(): string | null {
			return this.wonItem ? `item_${this.wonItem.name}` : null;
		},
		wonItemImgSrc(): string | null {
			return this.wonItemImgKey ? this.getImgURL('item', this.wonItemImgKey) : null;
		},
		monsterHuntLoot() {
			return this.fight.monsterHuntLoot?.[0] ?? null;
		},
		monsterHuntLootImgSrc(): string | null {
			if (!this.monsterHuntLoot?.icon) {
				return null;
			}
			return this.getImgURL('monsterHunt', this.monsterHuntLoot.icon);
		},
		resultItemImgSrc(): string | null {
			return this.wonItemImgSrc ?? this.monsterHuntLootImgSrc;
		}
	},
	components: { DZButton },
	emits: ['showAnimation'],
	props: {
		fight: { type: Object as PropType<FightResult>, required: true },
		dinozId: { type: Number, required: true },
		canShowAnimation: { type: Boolean, default: false }
	},
	data() {
		return {
			dinozStore: dinozStore(),
			displayFightHistory: false,
			fightHistory: undefined as string | undefined,
			loadingContinue: false
		};
	},
	mounted(): void {
		window.addEventListener('keydown', this.handleKeyDown);
	},
	beforeUnmount(): void {
		window.removeEventListener('keydown', this.handleKeyDown);
	},
	methods: {
		handleKeyDown(event: KeyboardEvent): void {
			if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || this.loadingContinue) return;
			if (event.key !== 'Enter' && event.key !== ' ') return;
			const target = event.target;
			if (
				target instanceof HTMLElement &&
				(['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
			) {
				return;
			}
			if (
				target instanceof HTMLElement &&
				this.$el instanceof HTMLElement &&
				this.$el.contains(target) &&
				(target.tagName === 'BUTTON' || target.tagName === 'A') &&
				!target.classList.contains('fight-continue-btn')
			) {
				return;
			}
			event.preventDefault();
			void this.returnToDinoz();
		},
		showAnimation(): void {
			this.$emit('showAnimation');
		},
		async returnToDinoz(): Promise<void> {
			if (this.loadingContinue) return;
			this.loadingContinue = true;
			try {
				// Only an explicitly tagged dungeon fight can return to DungeonPage.
				const dungeonReturn = this.fight.dungeonReturn;
				if (dungeonReturn) {
					try {
						const active = await MtDungeonService.getSession(dungeonReturn.leaderDinozId);
						const expectedDungeon = dungeonReturn.mapId.replace(/_[0-9]+$/, '');
						if (!active.mapId.startsWith(expectedDungeon + '_')) {
							throw new Error('La session active ne correspond pas au donjon du combat.');
						}
						await this.$router.replace({ name: 'DungeonPage', params: { id: String(dungeonReturn.leaderDinozId) } });
						return;
					} catch (error) {
						if (!axios.isAxiosError(error) || error.response?.status !== 404) throw error;
						// The server ended the dungeon run (e.g. leader KO or entire team defeated).
						await this.$router.replace({ name: 'DinozPage', params: { id: String(dungeonReturn.leaderDinozId) } });
						return;
					}
				}
				// Preserve the dialogue continuation after ordinary fights.
				if (this.fight.result && this.fight.dialogReturn) {
					await this.$router.replace({
						name: 'DialogPage',
						params: {
							id: this.dinozId.toString(),
							dialogId: this.fight.dialogReturn.dialogId
						},
						query: {
							phaseId: this.fight.dialogReturn.phaseId,
							...(this.$route.query.returnTo ? { returnTo: String(this.$route.query.returnTo) } : {})
						}
					});
					return;
				}
				const returnDinozId = (this.$route.query.returnTo as string | undefined) ?? this.dinozId.toString();
				await this.$router.replace({
					name: 'DinozPage',
					params: { id: returnDinozId }
				});
			} catch (error) {
				console.error('Erreur de retour après combat', error);
				this.$toast.open({
					message: 'Impossible de revenir après le combat. Réessaie.',
					type: 'error'
				});
			} finally {
				this.loadingContinue = false;
			}
		},
		toggleFightHistory(): void {
			if (this.displayFightHistory) {
				this.displayFightHistory = false;
				return;
			}
			if (!this.fightHistory) {
				this.fightHistory = this.fight.history
					.flatMap(step => translateFightStep(step, this.$t))
					.filter(Boolean)
					.join('<br />');
			}
			this.displayFightHistory = true;
		}
	}
});
</script>

<style scoped lang="scss">
.debrief {
	flex-basis: 100%;
	color: #ffee92;
	background:
		url('../../assets/background/debriefing/top-left.webp') top left no-repeat,
		url('../../assets/background/debriefing/top-right.webp') top right no-repeat,
		url('../../assets/background/debriefing/bottom-left.webp') bottom left no-repeat,
		url('../../assets/background/debriefing/bottom-right.webp') bottom right no-repeat,
		url('../../assets/background/debriefing/middle-left.webp') left center repeat-y,
		url('../../assets/background/debriefing/middle-right.webp') right center repeat-y,
		url('../../assets/background/debriefing/top-middle.webp') top center repeat-x,
		url('../../assets/background/debriefing/bottom-middle.webp') bottom center repeat-x;
	background-color: #d5a167;
	.fight-history {
		text-align: left;
		overflow: auto;
		height: 0;
		margin: 0;
		padding: 0;
		transition:
			height 0.5s ease-in-out,
			padding 0.5s ease-in-out;
		color: #8e3e26;
		font-size: 12px;
		:deep(strong) {
			color: inherit;
		}
		:deep(img) {
			width: 15px;
			vertical-align: bottom;
		}
		&.visible {
			height: 150px;
			padding: 4px 8px;
			overflow: auto;
			border-bottom: #cc8a51 1px solid;
		}
	}
	.debrief-stats {
		padding: 12px 0;
		display: flex;
		flex-wrap: wrap;
		align-self: center;
		width: 100%;
		justify-content: space-around;
		align-items: center;
		gap: 10px;
		img {
			flex-shrink: 0;
			align-self: center;
		}
		.result {
			background-color: #cc8a51;
			width: 87px;
			height: 40px;
			border-radius: 8px;
			display: grid;
			grid-template-columns: 30% 1fr;
			grid-template-rows: 35% 1fr;
			grid-template-areas: 'top top' 'left center';
			.text {
				grid-area: top;
				align-self: center;
				justify-self: center;
				white-space: nowrap;
				font-weight: 1000;
				font-variant: all-petite-caps;
				font-size: smaller;
				color: #ffda97;
			}
			.data {
				grid-area: center;
				align-self: center;
				text-align: left;
				font-size: 13.5pt;
				color: #fff;
			}
			img {
				grid-area: left;
				align-self: center;
				justify-self: center;
				padding-left: 1px;
			}
		}
	}
}
.filler {
	height: 180px;
	width: 550px;
}
.wrapper {
	display: flex;
	justify-content: space-around;
	gap: 10px;
	flex-wrap: wrap;
	margin-top: -4px;
	max-width: 488px;
	animation: bounce2 1s;
}
@keyframes bounce2 {
	0% {
		transform: translateY(-30px);
		opacity: 0;
	}
	20% {
		transform: translateY(0);
		opacity: 1;
	}
	40% {
		transform: translateY(-15px);
		opacity: 0.8;
	}
	60% {
		transform: translateY(0);
		opacity: 1;
	}
	80% {
		transform: translateY(-5px);
	}
	100% {
		transform: translateY(0px);
	}
}
</style>
